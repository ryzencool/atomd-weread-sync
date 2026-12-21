// The shelf as the view shows it: WeRead's shelf, each book's notes
// (from the notebooks), its progress, and its file here. Pure, so tests
// read what the view lists.
import type { Folder, Notebook, Progress, ShelfBook } from "./weread";

export type Entry = {
  bookId: string;
  title: string;
  author: string;
  cover: string;
  /** Its first-level category (`计算机`, not `计算机-编程设计`). */
  category: string;
  /** Last read, Unix seconds (0: never). */
  read: number;
  finished: boolean;
  highlights: number;
  thoughts: number;
  /** When its notes last changed (0: none). */
  noted: number;
  /** 0-100, or -1 while not known. */
  progress: number;
  /** Seconds read (0: not known). */
  seconds: number;
  /** When it was finished (Unix seconds; 0: not known). */
  finishedAt: number;
  /** Its book file here, once synced. */
  path: string | null;
  folders: string[];
};

export type Status = "all" | "reading" | "finished" | "noted";
export type Order = "read" | "noted" | "title" | "progress";
export type Query = { text: string; status: Status; order: Order; folder: string };

export const notes = (e: Entry) => e.highlights + e.thoughts;

/** Every book on the shelf, and the noted ones taken off it. */
export function entries(
  shelf: { books: ShelfBook[]; folders: Folder[] },
  notebooks: Notebook[],
  progress: Map<string, Progress>,
  files: Map<string, string>,
): Entry[] {
  const noted = new Map(notebooks.map((n) => [n.bookId, n]));
  const folders = new Map<string, string[]>();
  for (const f of shelf.folders) for (const id of f.bookIds) folders.set(id, [...(folders.get(id) ?? []), f.name]);
  const entry = (b: ShelfBook | null, n: Notebook | undefined, id: string): Entry => {
    const p = progress.get(id);
    return {
      bookId: id,
      title: b?.title || n?.title || id,
      author: b?.author || n?.author || "",
      cover: b?.cover || n?.cover || "",
      category: (b?.category ?? "").split("-")[0],
      read: b?.read ?? 0,
      finished: !!b?.finished || (p?.finished ?? 0) > 0 || (p?.progress ?? n?.progress ?? 0) >= 100,
      highlights: n?.highlights ?? 0,
      thoughts: n?.thoughts ?? 0,
      noted: n?.sort ?? 0,
      progress: p?.progress ?? (n ? n.progress : -1),
      seconds: p?.seconds ?? 0,
      finishedAt: p?.finished ?? 0,
      path: files.get(id) ?? null,
      folders: folders.get(id) ?? [],
    };
  };
  const out = shelf.books.map((b) => entry(b, noted.get(b.bookId), b.bookId));
  const on = new Set(out.map((e) => e.bookId));
  for (const n of notebooks) if (!on.has(n.bookId)) out.push(entry(null, n, n.bookId));
  return out;
}

const fold = (s: string) => s.toLowerCase().replace(/\s+/g, "");

/** The entries the query keeps, in its order. */
export function pick(list: Entry[], q: Query): Entry[] {
  const text = fold(q.text);
  const kept = list.filter((e) =>
    (!text || fold(`${e.title}${e.author}`).includes(text))
    && (q.status === "all"
      || (q.status === "finished" && e.finished)
      || (q.status === "reading" && !e.finished && e.read > 0)
      || (q.status === "noted" && notes(e) > 0))
    && (!q.folder || e.folders.includes(q.folder)));
  const by: Record<Order, (a: Entry, b: Entry) => number> = {
    read: (a, b) => b.read - a.read || b.noted - a.noted,
    noted: (a, b) => b.noted - a.noted || b.read - a.read,
    title: (a, b) => a.title.localeCompare(b.title, "zh-Hans-CN"),
    progress: (a, b) => b.progress - a.progress || b.read - a.read,
  };
  return kept.sort(by[q.order]);
}

/** A title cut to `max` characters, for a cover's caption. */
export function short(text: string, max: number): string {
  const chars = [...text.replace(/[（(].*$/, "").trim() || text];
  return chars.length > max ? chars.slice(0, max - 1).join("") + "…" : chars.join("");
}

/** `3 小时 20 分钟`, from labels for hours and minutes. */
export function duration(seconds: number, h: (n: number) => string, m: (n: number) => string): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.round((seconds % 3600) / 60);
  return hours ? (minutes ? `${h(hours)} ${m(minutes)}` : h(hours)) : m(Math.max(1, minutes));
}

/** How long ago, from labels: today, yesterday, days, months, years. */
export function ago(
  seconds: number,
  now: number,
  l: { today: string; yesterday: string; days: (n: number) => string; months: (n: number) => string; years: (n: number) => string },
): string {
  const days = Math.floor((now - seconds) / 86400);
  if (days < 1) return l.today;
  if (days < 2) return l.yesterday;
  if (days < 31) return l.days(days);
  if (days < 365) return l.months(Math.floor(days / 30));
  return l.years(Math.floor(days / 365));
}

/** Finished books by year, newest year first; year 0 holds those whose finish time is not known. */
export function byYear(list: Entry[]): { year: number; books: Entry[] }[] {
  const groups = new Map<number, Entry[]>();
  for (const e of list) {
    if (!e.finished) continue;
    const y = e.finishedAt ? new Date(e.finishedAt * 1000).getFullYear() : 0;
    groups.set(y, [...(groups.get(y) ?? []), e]);
  }
  return [...groups.entries()]
    .map(([year, books]) => ({ year, books: books.sort((a, b) => b.finishedAt - a.finishedAt || b.read - a.read) }))
    .sort((a, b) => (b.year || -1) - (a.year || -1));
}

/** The ten read longest. */
export const topTen = (books: Entry[]) => [...books].sort((a, b) => b.seconds - a.seconds).slice(0, 10);
