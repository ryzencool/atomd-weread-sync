// A book's notes as its page lists them: highlights by chapter with the
// thoughts on them, thoughts newest first, reviews. Pure.
import type { Detail } from "./library";
import { readerUrl } from "./link";

export const stamp = (s: number) => {
  const d = new Date(s * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

export type Line = { key: string; kind: "chapter" | "mark" | "review"; text: string; quote: string; thought: string; meta: string; link: string };

/** Highlights by chapter, each with the thoughts on it; thoughts alone; reviews. */
export function lines(bookId: string, d: Detail, l: { untitled: string; place: (bookId: string, chapterUid: number, range: string) => string }): { marks: Line[]; thoughts: Line[]; reviews: Line[] } {
  const titles = new Map(d.chapters.map((c) => [c.uid, c]));
  for (const th of d.thoughts) if (!titles.has(th.chapterUid) && th.chapterTitle) titles.set(th.chapterUid, { uid: th.chapterUid, idx: th.chapterIdx, title: th.chapterTitle });
  const on = new Map<string, string[]>();
  for (const th of d.thoughts) if (th.type === 1 && th.content) on.set(`${th.chapterUid}:${th.range}`, [...(on.get(`${th.chapterUid}:${th.range}`) ?? []), th.content]);
  const at = (r: string) => Number(r.split("-")[0]) || 0;
  const order = (uid: number) => titles.get(uid)?.idx ?? Number.MAX_SAFE_INTEGER;

  const marks: Line[] = [];
  const sorted = [...d.highlights].sort((a, b) => order(a.chapterUid) - order(b.chapterUid) || at(a.range) - at(b.range));
  let chapter = NaN;
  for (const h of sorted) {
    if (h.chapterUid !== chapter) {
      chapter = h.chapterUid;
      marks.push({ key: `c${chapter}`, kind: "chapter", text: titles.get(chapter)?.title || l.untitled, quote: "", thought: "", meta: "", link: "" });
    }
    marks.push({
      key: h.id, kind: "mark", text: h.text, quote: "", thought: (on.get(`${h.chapterUid}:${h.range}`) ?? []).join("\n\n"),
      meta: stamp(h.created), link: l.place(bookId, h.chapterUid, h.range),
    });
  }

  const thoughts: Line[] = d.thoughts
    .filter((th) => (th.type === 1 || th.type === 4) && th.content)
    .sort((a, b) => b.created - a.created)
    .map((th) => ({
      key: th.id, kind: "mark", text: th.content, quote: th.quote || (th.type === 4 ? titles.get(th.chapterUid)?.title ?? "" : ""), thought: "",
      meta: [stamp(th.created), titles.get(th.chapterUid)?.title].filter(Boolean).join(" · "), link: l.place(bookId, th.chapterUid, th.range),
    }));

  const reviews: Line[] = d.thoughts
    .filter((th) => th.type === 6 && th.content)
    .sort((a, b) => b.created - a.created)
    .map((th) => ({ key: th.id, kind: "review", text: th.content, quote: "", thought: "", meta: stamp(th.created), link: readerUrl(bookId) }));
  return { marks, thoughts, reviews };
}
