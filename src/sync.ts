// One sync from WeRead into the vault: a file per book with notes. A book
// is fetched again only when its notes changed; a file edited here is
// left alone. Everything it touches goes through `Io`, so the same
// engine runs in atomd and in the tests.
import { fileName, render, type Book, type Labels } from "./render";
import { WereadStop, type BookInfo, type Chapter, type Highlight, type Notebook, type Thought } from "./weread";

/** Bumped when `render` writes books differently: every book is written again. */
export const FORMAT = 1;

/** What the plugin keeps of a book it wrote (vault storage, `b/<bookId>`). */
export type Record = {
  /** Where it wrote the file. */
  p: string;
  /** The file's hash after that write: another hash means an edit here. */
  h: string;
  /** The book's notes when written (`signature`). */
  s: string;
  /** `FORMAT` it was written in. */
  v: number;
  /** The reading progress it shows. */
  r: number;
  /** WeRead has newer notes, kept out by an edit here. */
  c?: true;
};

export type Io = {
  notebooks(): Promise<Notebook[]>;
  info(bookId: string): Promise<BookInfo>;
  highlights(bookId: string): Promise<{ highlights: Highlight[]; chapters: Chapter[] }>;
  thoughts(bookId: string): Promise<Thought[]>;
  /** The vault's book files, by book id; null while atomd's index is being built. */
  findBooks(): Promise<Map<string, string> | null>;
  read(path: string): Promise<{ text: string; hash: string } | null>;
  exists(path: string): Promise<boolean>;
  /** Makes the file and its folders; its hash. */
  create(path: string, text: string): Promise<string>;
  /** Replaces it unless it changed from `ifHash` (rejects); its hash. */
  write(path: string, text: string, ifHash: string): Promise<string>;
  /** Sets the reading progress in its front matter; its hash. */
  setProgress(path: string, progress: number): Promise<string>;
  progress(done: number, total: number): void;
};

export type Options = {
  dir: string;
  labels: Labels;
  /** Fetch every book again, changed or not. */
  full: boolean;
  /** Books whose file is written over even when edited here. */
  overwrite: Set<string>;
  /** Only these books (none: every one). */
  only?: Set<string>;
};

export type Counts = { created: number; updated: number; unchanged: number; kept: number; failed: number };

export type Result = {
  counts: Counts;
  /** Records to keep. */
  records: Map<string, Record>;
  books: number;
  /** WeRead's notebooks, as this sync read them. */
  notebooks: Notebook[];
  errors: string[];
  /** Why it stopped before the last book. */
  stopped: WereadStop | null;
};

/** What WeRead says changed about a book's notes. */
export const signature = (n: Notebook) => `${n.highlights}/${n.thoughts}/${n.bookmarks}/${n.sort}`;

const join = (dir: string, name: string) => {
  const d = dir.trim().replace(/^\/+|\/+$/g, "");
  return d ? `${d}/${name}` : name;
};

/** A free path for a new book: its title, then with its author, then its id. */
async function freePath(io: Io, dir: string, n: Notebook, taken: Set<string>): Promise<string> {
  const names = [fileName(n.title), fileName(`${n.title} (${n.author})`), fileName(`${n.title} (${n.bookId})`)];
  for (const name of names) {
    const path = join(dir, `${name}.md`);
    if (!taken.has(path.toLowerCase()) && !(await io.exists(path))) return path;
  }
  return join(dir, `${n.bookId}.md`);
}

export async function pull(io: Io, o: Options, records: Map<string, Record>): Promise<Result> {
  const counts: Counts = { created: 0, updated: 0, unchanged: 0, kept: 0, failed: 0 };
  const changed = new Map<string, Record>();
  const errors: string[] = [];
  const all = await io.notebooks();
  // Bookmarks alone are places, not notes: such a book gets no file.
  const list = all.filter((n) => n.highlights + n.thoughts > 0 && (!o.only || o.only.has(n.bookId)));
  const found = await io.findBooks();
  const taken = new Set([...(found?.values() ?? []), ...[...records.values()].map((r) => r.p)].map((p) => p.toLowerCase()));
  let stopped: WereadStop | null = null;

  for (let i = 0; i < list.length; i++) {
    const n = list[i];
    io.progress(i, list.length);
    const rec = records.get(n.bookId);
    // A file moved here is found by its id; else it is where it was written.
    const path = found ? found.get(n.bookId) ?? null : rec?.p ?? null;
    const sig = signature(n);
    try {
      if (rec && path && !o.full && !o.overwrite.has(n.bookId) && rec.s === sig && rec.v === FORMAT) {
        let next = path === rec.p ? rec : { ...rec, p: path };
        if (rec.r !== n.progress) next = await updateProgress(io, next, n.progress);
        if (next !== rec) changed.set(n.bookId, next);
        counts.unchanged++;
        continue;
      }

      const [info, marks, thoughts] = await Promise.all([io.info(n.bookId), io.highlights(n.bookId), io.thoughts(n.bookId)]);
      const book: Book = { notebook: n, info, highlights: marks.highlights, chapters: marks.chapters, thoughts };
      const text = render(book, o.labels);
      const file = path ? await io.read(path) : null;
      let target = path;
      let hash: string;
      if (file) {
        const ours = rec?.h === file.hash || file.text === text || o.overwrite.has(n.bookId);
        if (!ours) {
          changed.set(n.bookId, { ...(rec ?? { h: "", s: "", v: 0, r: n.progress }), p: path!, c: true });
          counts.kept++;
          continue;
        }
        if (file.text === text) {
          hash = file.hash;
          counts.unchanged++;
        } else {
          hash = await io.write(path!, text, file.hash);
          counts.updated++;
        }
      } else {
        target = await freePath(io, o.dir, n, taken);
        taken.add(target.toLowerCase());
        hash = await io.create(target, text);
        counts.created++;
      }
      changed.set(n.bookId, { p: target!, h: hash, s: sig, v: FORMAT, r: n.progress });
    } catch (e) {
      if (e instanceof WereadStop) {
        stopped = e;
        break;
      }
      counts.failed++;
      errors.push(`${n.title}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  io.progress(list.length, list.length);
  return { counts, records: changed, books: list.length, notebooks: all, errors, stopped };
}

/** The new reading progress in the front matter; an edited file stays edited. */
async function updateProgress(io: Io, rec: Record, progress: number): Promise<Record> {
  const before = await io.read(rec.p);
  if (!before) return rec;
  const hash = await io.setProgress(rec.p, progress);
  return { ...rec, r: progress, h: before.hash === rec.h ? hash : rec.h };
}
