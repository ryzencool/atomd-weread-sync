// What the shelf view reads: WeRead's shelf, notebooks and progress, kept
// in the vault so the view opens at once and offline, then brought up to
// date in the background. Progress is fetched only for books read since
// it was last fetched, two at a time.
import { signal } from "nsh";
import { entries, type Entry } from "./shelf";
import { readStats, type Period, type Stats } from "./stats";
import {
  WereadStop, bookInfo, highlights, notebooks, progress, shelf, thoughts,
  type BookInfo, type Call, type Chapter, type Highlight, type Notebook, type Progress, type Shelf, type Thought,
} from "./weread";

/** What is kept (vault storage, `library`). */
export type Kept = {
  at: number;
  shelf: Shelf;
  notebooks: Notebook[];
  /** By book: its progress, and the `read` it was fetched at. */
  progress: { [bookId: string]: Progress & { r: number } };
};

export type Deps = {
  /** The gateway, or null without a key. */
  api(): Promise<Call | null>;
  /** Book files here, by book id (null: not indexed yet). */
  files(): Promise<Map<string, string> | null>;
  load(): Promise<Kept | null>;
  save(kept: Kept): Promise<void>;
  now(): number;
};

/** A note of a book: a highlight, or a thought (on a highlight, a chapter or the book). */
export type Note = {
  id: string;
  bookId: string;
  kind: "mark" | "thought";
  text: string;
  /** The highlighted text a thought is on. */
  quote: string;
  chapterUid: number;
  chapter: string;
  range: string;
  created: number;
};

export type Detail = {
  info: BookInfo;
  highlights: Highlight[];
  chapters: Chapter[];
  thoughts: Thought[];
  progress: Progress;
};

/** The cached shelf is fresh this long (ms); older, opening refreshes it. */
const FRESH = 10 * 60 * 1000;

export class Library {
  readonly entries = signal<Entry[] | null>(null);
  readonly at = signal(0);
  readonly busy = signal(false);
  /** Why the last refresh failed: a WereadStop's kind, or the message. */
  readonly error = signal<string | null>(null);
  private kept: Kept | null = null;
  private files = new Map<string, string>();
  private details = new Map<string, { at: number; detail: Detail }>();
  private started = false;
  private stats = new Map<string, { at: number; stats: Stats }>();

  constructor(private readonly deps: Deps) {}

  /** Shows what is kept, then refreshes it when old. */
  async open() {
    if (!this.started) {
      this.started = true;
      this.kept = await this.deps.load();
      this.files = (await this.deps.files()) ?? this.files;
      this.show();
    }
    if (!this.kept || this.deps.now() - this.kept.at > FRESH) await this.refresh();
  }

  async refresh() {
    if (this.busy()) return;
    const api = await this.deps.api();
    if (!api) return this.error.set("auth");
    this.busy.set(true);
    this.error.set(null);
    try {
      const [s, n] = await Promise.all([shelf(api), notebooks(api)]);
      this.kept = { at: this.deps.now(), shelf: s, notebooks: n, progress: this.kept?.progress ?? {} };
      this.files = (await this.deps.files()) ?? this.files;
      this.show();
      await this.deps.save(this.kept);
      await this.fetchProgress(api);
    } catch (e) {
      this.error.set(e instanceof WereadStop ? e.kind : e instanceof Error ? e.message : String(e));
    } finally {
      this.busy.set(false);
    }
  }

  /** After a sync: its notebooks, and where the books are now. */
  async synced(list: Notebook[]) {
    if (!this.kept) return;
    this.kept = { ...this.kept, notebooks: list };
    this.files = (await this.deps.files()) ?? this.files;
    this.show();
    await this.deps.save(this.kept);
  }

  /** A book's details and notes, fetched again after a minute. */
  async detail(bookId: string, force = false): Promise<Detail> {
    const had = this.details.get(bookId);
    if (had && !force && this.deps.now() - had.at < 60_000) return had.detail;
    const api = await this.deps.api();
    if (!api) throw new WereadStop("auth");
    const [info, marks, list, p] = await Promise.all([bookInfo(api, bookId), highlights(api, bookId), thoughts(api, bookId), progress(api, bookId)]);
    const detail: Detail = { info, highlights: marks.highlights, chapters: marks.chapters, thoughts: list, progress: p };
    this.details.set(bookId, { at: this.deps.now(), detail });
    if (this.kept) {
      const read = this.kept.shelf.books.find((b) => b.bookId === bookId)?.read ?? 0;
      this.kept.progress[bookId] = { ...p, r: read };
      this.show();
      void this.deps.save(this.kept);
    }
    return detail;
  }

  /** Reading statistics of a period, kept ten minutes. */
  async readStats(period: Period, base?: number, force = false): Promise<Stats> {
    const key = `${period}:${base ?? 0}`;
    const had = this.stats.get(key);
    if (had && !force && this.deps.now() - had.at < FRESH) return had.stats;
    const api = await this.deps.api();
    if (!api) throw new WereadStop("auth");
    const stats = await readStats(api, period, base);
    this.stats.set(key, { at: this.deps.now(), stats });
    return stats;
  }

  /** The notes made since `since` (Unix seconds), newest first: only the
   * books noted since then are fetched. */
  async notesSince(since: number): Promise<Note[]> {
    const books = (this.kept?.notebooks ?? []).filter((n) => n.sort >= since);
    const out: Note[] = [];
    for (const n of books) {
      const d = await this.detail(n.bookId);
      out.push(...notesOf(n.bookId, d).filter((x) => x.created >= since));
    }
    return out.sort((a, b) => b.created - a.created);
  }

  /** One highlight from before `before`, of a book picked at random. */
  async reunion(before: number, random = Math.random): Promise<Note | null> {
    const books = (this.kept?.notebooks ?? []).filter((n) => n.highlights > 0);
    for (let tries = 0; tries < 3 && books.length; tries++) {
      const [n] = books.splice(Math.floor(random() * books.length), 1);
      const marks = notesOf(n.bookId, await this.detail(n.bookId)).filter((x) => x.kind === "mark" && x.created < before);
      // A sentence, not a word or two, when the book has one.
      const long = marks.filter((x) => [...x.text].length >= 12);
      const from = long.length ? long : marks;
      if (from.length) return from[Math.floor(random() * from.length)];
    }
    return null;
  }

  entry(bookId: string): Entry | null {
    return this.entries()?.find((e) => e.bookId === bookId) ?? null;
  }

  private show() {
    if (!this.kept) return;
    const p = new Map(Object.entries(this.kept.progress));
    this.entries.set(entries(this.kept.shelf, this.kept.notebooks, p, this.files));
    this.at.set(this.kept.at);
  }

  /** Progress of the books read since it was fetched (noted books have theirs). */
  private async fetchProgress(api: Call) {
    const kept = this.kept!;
    const noted = new Set(kept.notebooks.map((n) => n.bookId));
    // Noted books have their progress in the notebooks; finished ones need
    // their finish time for the wall.
    const todo = kept.shelf.books.filter((b) => ((b.read > 0 && !noted.has(b.bookId)) || b.finished) && kept.progress[b.bookId]?.r !== b.read);
    let changed = 0;
    const worker = async () => {
      for (let b = todo.shift(); b; b = todo.shift()) {
        try {
          kept.progress[b.bookId] = { ...(await progress(api, b.bookId)), r: b.read };
        } catch (e) {
          if (e instanceof WereadStop) throw e;
          continue;
        }
        // Draw as they come, a few at a time.
        if (++changed % 6 === 0) this.show();
      }
    };
    try {
      await Promise.all([worker(), worker()]);
    } finally {
      if (changed) {
        this.show();
        await this.deps.save(kept);
      }
    }
  }
}

/** A book's highlights and thoughts as notes. */
export function notesOf(bookId: string, d: Detail): Note[] {
  const chapters = new Map(d.chapters.map((c) => [c.uid, c.title]));
  for (const t of d.thoughts) if (t.chapterTitle && !chapters.has(t.chapterUid)) chapters.set(t.chapterUid, t.chapterTitle);
  return [
    ...d.highlights.map((h): Note => ({
      id: h.id, bookId, kind: "mark", text: h.text, quote: "", chapterUid: h.chapterUid, chapter: chapters.get(h.chapterUid) ?? "", range: h.range, created: h.created,
    })),
    ...d.thoughts.filter((t) => t.content).map((t): Note => ({
      id: t.id, bookId, kind: "thought", text: t.content, quote: t.quote, chapterUid: t.chapterUid, chapter: chapters.get(t.chapterUid) ?? "", range: t.range, created: t.created,
    })),
  ];
}
