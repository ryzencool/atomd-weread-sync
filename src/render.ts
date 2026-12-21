// One book's Markdown file: its details in the front matter, then its
// highlights chapter by chapter, each thought under the text it is about,
// and the book's reviews last. Pure, so tests read what a sync writes.
import { highlightUrl, readerUrl } from "./link";
import type { BookInfo, Chapter, Highlight, Notebook, Thought } from "./weread";

/** The front matter key that names a file's book. */
export const ID_KEY = "wereadBookId";

export type Labels = { intro: string; reviews: string; chapterThought: string; open: string; untitled: string };

export type Book = { notebook: Notebook; info: BookInfo | null; highlights: Highlight[]; chapters: Chapter[]; thoughts: Thought[] };

const yaml = (v: string | number) => (typeof v === "number" ? String(v) : JSON.stringify(v));

/** A block id from WeRead's id: `^wr-…`, so notes can link to one highlight. */
export const blockId = (id: string) => `wr-${id.replace(/[^A-Za-z0-9-]+/g, "-")}`;

/** Text that stays text: a line starting like a heading, list or quote is escaped. */
const plain = (line: string) => line.replace(/^(\s*)([#>*+-]|\d+[.)])(\s|$)/, "$1\\$2$3");

const quote = (text: string) =>
  text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => `> ${plain(l)}`).join("\n");

const paragraphs = (text: string) =>
  text.split(/\r?\n/).map((l) => plain(l.trimEnd())).join("\n").replace(/\n{3,}/g, "\n\n").trim();

const start = (range: string) => Number(range.split("-")[0]) || 0;

/** A local date, `2024-04-01`. */
export function day(seconds: number): string {
  const d = new Date(seconds * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function frontmatter(book: Book): string {
  const { notebook: n, info } = book;
  const fields: [string, string | number][] = [
    [ID_KEY, n.bookId],
    ["title", info?.title || n.title],
    ["author", info?.author || n.author],
    ["cover", info?.cover || n.cover],
    ["category", info?.category ?? ""],
    ["publisher", info?.publisher ?? ""],
    ["published", info?.publishTime ?? ""],
    ["isbn", info?.isbn ?? ""],
    ["progress", n.progress],
    ["highlights", book.highlights.length],
    ["thoughts", book.thoughts.length],
    ["noted", n.sort ? day(n.sort) : ""],
    ["link", readerUrl(n.bookId)],
  ];
  return ["---", ...fields.filter(([, v]) => v !== "").map(([k, v]) => `${k}: ${yaml(v)}`), "---"].join("\n");
}

export function render(book: Book, labels: Labels): string {
  const { notebook: n, info } = book;
  const out: string[] = [frontmatter(book)];
  const intro = info?.intro.replace(/\s+/g, " ").trim();
  if (intro) out.push(`> [!abstract] ${labels.intro}\n> ${plain(intro)}`);

  // Chapters by their place in the book; highlights and thoughts by theirs.
  const chapters = new Map<number, { idx: number; title: string; entries: { at: number; text: string }[]; notes: string[] }>();
  const chapter = (uid: number, idx: number, title: string) => {
    let c = chapters.get(uid);
    if (!c) chapters.set(uid, (c = { idx, title, entries: [], notes: [] }));
    if (!c.title && title) c.title = title;
    if (c.idx === Number.MAX_SAFE_INTEGER && idx) c.idx = idx;
    return c;
  };
  for (const c of book.chapters) chapter(c.uid, c.idx, c.title);

  const onText = new Map<string, Thought[]>();
  const bookReviews: Thought[] = [];
  for (const th of book.thoughts) {
    if (!th.content) continue;
    if (th.type === 6) bookReviews.push(th);
    else if (th.type === 4) chapter(th.chapterUid, th.chapterIdx || Number.MAX_SAFE_INTEGER, th.chapterTitle).notes.push(th.content);
    else {
      const key = `${th.chapterUid}:${th.range}`;
      onText.set(key, [...(onText.get(key) ?? []), th]);
    }
  }

  const thoughtLines = (list: Thought[] | undefined) => (list ?? []).map((th) => `💭 ${paragraphs(th.content)}`);
  for (const h of book.highlights) {
    const key = `${h.chapterUid}:${h.range}`;
    const link = h.range ? ` [${labels.open}](<${highlightUrl(n.bookId, h.chapterUid, h.range)}>)` : "";
    const text = [`${quote(h.text)}${link} ^${blockId(h.id)}`, ...thoughtLines(onText.get(key))].join("\n\n");
    onText.delete(key);
    chapter(h.chapterUid, Number.MAX_SAFE_INTEGER, "").entries.push({ at: start(h.range), text });
  }
  // Thoughts on text that is no longer highlighted keep their text.
  for (const list of onText.values()) {
    const th = list[0];
    const text = [`${quote(th.quote || "…")} ^${blockId(th.id)}`, ...thoughtLines(list)].join("\n\n");
    chapter(th.chapterUid, th.chapterIdx || Number.MAX_SAFE_INTEGER, th.chapterTitle).entries.push({ at: start(th.range), text });
  }

  for (const c of [...chapters.values()].sort((a, b) => a.idx - b.idx)) {
    if (!c.entries.length && !c.notes.length) continue;
    out.push(`## ${plain(c.title || labels.untitled)}`);
    for (const note of c.notes) out.push(`> [!note] ${labels.chapterThought}\n${quote(note)}`);
    for (const e of c.entries.sort((a, b) => a.at - b.at)) out.push(e.text);
  }

  if (bookReviews.length) {
    out.push(`## ${labels.reviews}`);
    for (const r of bookReviews.sort((a, b) => a.created - b.created)) out.push(`${paragraphs(r.content)}\n\n— ${day(r.created)} ^${blockId(r.id)}`);
  }
  return out.join("\n\n") + "\n";
}

/** A file name from a book's title: no characters a path or link can't hold. */
export function fileName(title: string): string {
  const name = title.replace(/[\\/:*?"<>|#^[\]\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+/, "");
  return [...name].slice(0, 80).join("").trim() || "untitled";
}
