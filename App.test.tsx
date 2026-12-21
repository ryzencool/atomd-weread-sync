import { expect, open, test } from "nsh/test";
import { fakeAtomd } from "atomd/test";
import zh from "./i18n/zh-CN.json";
import { chapterUrl, codeId, highlightUrl, md5, readerUrl } from "./src/link";
import { Library, type Detail, type Kept } from "./src/library";
import { ago, byYear, duration, entries, notes, pick, short, topTen } from "./src/shelf";
import { lines } from "./src/lines";
import { bars, current, heat, readStats, shift, type Stats } from "./src/stats";
import { ID_KEY, blockId, fileName, render, type Book, type Labels } from "./src/render";
import { FORMAT, pull, type Io, type Record } from "./src/sync";
import { WereadStop, answer, notebooks, thoughts, type Call, type Highlight, type Notebook, type ShelfBook, type Thought } from "./src/weread";

const labels: Labels = { intro: "简介", reviews: "书评", chapterThought: "章节想法", open: "↗", untitled: "未命名章节" };

function nb(id: string, over: Partial<Notebook> = {}): Notebook {
  return { bookId: id, title: `书 ${id}`, author: "作者", cover: "", highlights: 1, thoughts: 0, bookmarks: 0, progress: 10, sort: 1700000000, ...over };
}

const mark = (id: string, chapterUid: number, range: string, text: string): Highlight => ({ id, chapterUid, range, text, created: 1700000000 });
const thought = (id: string, over: Partial<Thought>): Thought => ({
  id, type: 1, chapterUid: 0, chapterTitle: "", chapterIdx: 0, content: "", quote: "", range: "", created: 1700000000, ...over,
});

// ------------------------------------------------------------ links

test("md5 and WeRead's coded book ids match weread.qq.com's", () => {
  expect(md5("abc")).toBe("900150983cd24fb0d6963f7d28e17f72");
  expect(md5("")).toBe("d41d8cd98f00b204e9800998ecf8427e");
  expect(codeId("695233")).toBe("ce032b305a9bc1ce0b0dd2a");
  expect(codeId("3300189789123456789")).toBe("9ab32630813abb0a2g0836614a4eg019022");
  expect(codeId("CB_3qK1Ab")).toBe("e8942701243425f33714b3141624c6");
  expect(readerUrl("695233")).toBe("https://weread.qq.com/web/reader/ce032b305a9bc1ce0b0dd2a");
});

// ------------------------------------------------------------ the gateway

test("a gateway answer: its body, or why it stops", () => {
  expect(answer("/x", { errcode: 0, books: [] })).toEqual({ errcode: 0, books: [] });
  expect(answer("/x", { books: [] })).toEqual({ books: [] });
  const stop = (json: unknown) => {
    try {
      answer("/x", json);
    } catch (e) {
      return e instanceof WereadStop ? e.kind : "error";
    }
    return "ok";
  };
  expect(stop({ upgrade_info: { latest_version: "1.0.8" } })).toBe("upgrade");
  expect(stop({ errcode: -2012, errmsg: "登录超时" })).toBe("auth");
  expect(stop({ errcode: -2013, errmsg: "鉴权失败" })).toBe("auth");
  expect(stop({ errcode: -1, errmsg: "请求过于频繁" })).toBe("throttled");
  expect(stop({ errcode: -1, errmsg: "book not found" })).toBe("error");
});

test("notebooks and thoughts page until WeRead says there are no more", async () => {
  const asked: unknown[] = [];
  const call: Call = async (api, params = {}) => {
    asked.push({ api, ...params });
    if (api === "/user/notebooks")
      return params.lastSort === undefined
        ? { hasMore: 1, books: [{ bookId: "1", book: { title: "一", author: "甲" }, noteCount: 3, reviewCount: 1, sort: 50 }] }
        : { hasMore: 0, books: [{ bookId: "2", book: { title: "二" }, noteCount: 1, sort: 40 }] };
    return params.synckey === 0
      ? { hasMore: 1, synckey: 9, reviews: [{ reviewId: "r1", review: { reviewId: "r1", type: 1, content: "想", abstract: "原文", range: "1-2", chapterUid: 5 } }] }
      : { hasMore: 0, reviews: [{ review: { reviewId: "r2", type: 6, content: "书评" } }] };
  };
  const books = await notebooks(call);
  expect(books.map((b) => [b.bookId, b.title, b.highlights, b.thoughts])).toEqual([["1", "一", 3, 1], ["2", "二", 1, 0]]);
  expect(asked[1]).toEqual({ api: "/user/notebooks", count: 300, lastSort: 50 });
  const list = await thoughts(call, "1");
  expect(list.map((x) => [x.id, x.type, x.quote])).toEqual([["r1", 1, "原文"], ["r2", 6, ""]]);
  expect(asked[3]).toEqual({ api: "/review/list/mine", bookid: "1", synckey: 9, count: 100 });
});

test("a cursor that does not move stops paging", async () => {
  const call: Call = async () => ({ hasMore: 1, books: [{ bookId: "1", sort: 5 }] });
  let error = "";
  await notebooks(call).catch((e) => (error = String(e)));
  expect(error).toContain("cursor");
});

// ------------------------------------------------------------ the book file

test("a book: chapters in order, highlights in place, thoughts under their text", () => {
  const book: Book = {
    notebook: nb("695233", { title: "三体", author: "刘慈欣", progress: 15 }),
    info: { title: "三体", author: "刘慈欣", cover: "https://c/1.jpg", intro: "第一行\n第二行", category: "科幻", publisher: "重庆出版社", publishTime: "2022-04-01", isbn: "" },
    chapters: [{ uid: 20, idx: 2, title: "第二章" }, { uid: 10, idx: 1, title: "第一章" }],
    highlights: [
      mark("695233_20_5-9", 20, "200-300", "后面的划线"),
      mark("695233_20_1-4", 20, "100-150", "# 不是标题"),
      mark("695233_10_1-2", 10, "1-2", "第一章的划线"),
    ],
    thoughts: [
      thought("r_1", { chapterUid: 20, range: "100-150", content: "我的想法" }),
      thought("r_2", { chapterUid: 10, range: "50-60", quote: "没划线的原文", content: "孤立的想法" }),
      thought("r_3", { type: 4, chapterUid: 10, chapterIdx: 1, content: "这一章不错" }),
      thought("r_4", { type: 6, content: "整本书很好" }),
    ],
  };
  const text = render(book, labels);
  expect(text.startsWith(`---\n${ID_KEY}: "695233"\ntitle: "三体"\n`)).toBe(true);
  expect(text).toContain("progress: 15\nhighlights: 3\nthoughts: 4\n");
  expect(text).toContain("> [!abstract] 简介\n> 第一行 第二行");
  const order = ["## 第一章", "这一章不错", "第一章的划线", "没划线的原文", "孤立的想法", "## 第二章", "\\# 不是标题", "我的想法", "后面的划线", "## 书评", "整本书很好"];
  const at = order.map((s) => text.indexOf(s));
  expect(at.every((i) => i >= 0)).toBe(true);
  expect([...at].sort((a, b) => a - b)).toEqual(at);
  expect(text).toContain("> \\# 不是标题 [↗](<weread://bestbookmark?bookId=695233&chapterUid=20&rangeStart=100&rangeEnd=150>) ^wr-695233-20-1-4\n\n💭 我的想法");
  expect(blockId("15707910_7r61CO8jM")).toBe("wr-15707910-7r61CO8jM");
});

test("file names hold no path or link characters", () => {
  expect(fileName("a/b: c? [d]#^")).toBe("a b c d");
  expect(fileName("...")).toBe("untitled");
  expect(fileName("长".repeat(100)).length).toBe(80);
});

// ------------------------------------------------------------ syncing

function world(files: { [path: string]: string } = {}) {
  const vault = new Map(Object.entries(files));
  const hash = (text: string) => `h${text.length}:${[...text].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7)}`;
  let books: Notebook[] = [];
  const marks = new Map<string, Highlight[]>();
  const fetched: string[] = [];
  let stopAt: string | null = null;
  const io: Io = {
    notebooks: async () => books,
    async info(id) {
      if (id === stopAt) throw new WereadStop("throttled");
      return { title: books.find((b) => b.bookId === id)!.title, author: "作者", cover: "", intro: "", category: "", publisher: "", publishTime: "", isbn: "" };
    },
    async highlights(id) {
      fetched.push(id);
      return { highlights: marks.get(id) ?? [mark(`${id}_1`, 1, "1-2", `划线 ${id}`)], chapters: [{ uid: 1, idx: 1, title: "一" }] };
    },
    thoughts: async () => [],
    async findBooks() {
      const out = new Map<string, string>();
      for (const [path, text] of vault) {
        const m = text.match(new RegExp(`^${ID_KEY}: "(.+)"$`, "m"));
        if (m) out.set(m[1], path);
      }
      return out;
    },
    read: async (path) => (vault.has(path) ? { text: vault.get(path)!, hash: hash(vault.get(path)!) } : null),
    exists: async (path) => vault.has(path),
    async create(path, text) {
      if (vault.has(path)) throw new Error("exists");
      vault.set(path, text);
      return hash(text);
    },
    async write(path, text, ifHash) {
      if (hash(vault.get(path) ?? "") !== ifHash) throw new Error("ERR_CONFLICT");
      vault.set(path, text);
      return hash(text);
    },
    async setProgress(path, progress) {
      vault.set(path, vault.get(path)!.replace(/^progress: \d+$/m, `progress: ${progress}`));
      return hash(vault.get(path)!);
    },
    progress() {},
  };
  const records = new Map<string, Record>();
  const run = async (o: { full?: boolean; overwrite?: string[] } = {}) => {
    fetched.length = 0;
    const r = await pull(io, { dir: "微信读书", labels, full: !!o.full, overwrite: new Set(o.overwrite ?? []) }, records);
    for (const [k, v] of r.records) records.set(k, v);
    return r;
  };
  return {
    vault, records, fetched, run,
    setBooks: (b: Notebook[]) => (books = b),
    setMarks: (id: string, m: Highlight[]) => marks.set(id, m),
    stopAt: (id: string | null) => (stopAt = id),
  };
}

test("a first sync writes every book; the next fetches only the ones whose notes changed", async () => {
  const w = world();
  w.setBooks([nb("1", { title: "同名" }), nb("2", { title: "同名", author: "别人" })]);
  const first = await w.run();
  expect(first.counts.created).toBe(2);
  expect([...w.vault.keys()].sort()).toEqual(["微信读书/同名 (别人).md", "微信读书/同名.md"]);
  expect(w.records.get("1")?.v).toBe(FORMAT);

  const again = await w.run();
  expect(w.fetched).toEqual([]);
  expect(again.counts.unchanged).toBe(2);

  w.setBooks([nb("1", { title: "同名", highlights: 2, sort: 1700000100 }), nb("2", { title: "同名", author: "别人" })]);
  w.setMarks("1", [mark("1_1", 1, "1-2", "旧的"), mark("1_2", 1, "3-4", "新的划线")]);
  const third = await w.run();
  expect(w.fetched).toEqual(["1"]);
  expect(third.counts.updated).toBe(1);
  expect(w.vault.get("微信读书/同名.md")).toContain("新的划线");
});

test("reading on moves the progress without fetching the book", async () => {
  const w = world();
  w.setBooks([nb("1")]);
  await w.run();
  w.setBooks([nb("1", { progress: 60 })]);
  await w.run();
  expect(w.fetched).toEqual([]);
  expect(w.vault.get("微信读书/书 1.md")).toContain("progress: 60");
  // Still ours: the next change is written.
  w.setBooks([nb("1", { progress: 60, highlights: 2, sort: 1700000200 })]);
  w.setMarks("1", [mark("1_9", 1, "5-6", "又一条")]);
  expect((await w.run()).counts.updated).toBe(1);
});

test("a file edited here is left alone until its book is rewritten", async () => {
  const w = world();
  w.setBooks([nb("1")]);
  await w.run();
  const path = "微信读书/书 1.md";
  w.vault.set(path, w.vault.get(path)! + "\n我自己写的\n");
  w.setBooks([nb("1", { highlights: 2, sort: 1700000300 })]);
  w.setMarks("1", [mark("1_5", 1, "9-10", "新划线")]);
  const r = await w.run();
  expect(r.counts.kept).toBe(1);
  expect(w.vault.get(path)).toContain("我自己写的");
  expect(w.records.get("1")?.c).toBe(true);

  const again = await w.run({ overwrite: ["1"] });
  expect(again.counts.updated).toBe(1);
  expect(w.vault.get(path)).toContain("新划线");
  expect(w.vault.get(path)).not.toContain("我自己写的");
  expect(w.records.get("1")?.c).toBe(undefined);
});

test("a book moved elsewhere is found by its id and written there", async () => {
  const w = world();
  w.setBooks([nb("1")]);
  await w.run();
  w.vault.set("读过/书 1.md", w.vault.get("微信读书/书 1.md")!);
  w.vault.delete("微信读书/书 1.md");
  w.setBooks([nb("1", { highlights: 2, sort: 1700000400 })]);
  w.setMarks("1", [mark("1_7", 1, "1-2", "挪过之后")]);
  await w.run();
  expect([...w.vault.keys()]).toEqual(["读过/书 1.md"]);
  expect(w.vault.get("读过/书 1.md")).toContain("挪过之后");
  expect(w.records.get("1")?.p).toBe("读过/书 1.md");
});

test("a file of the book made elsewhere is taken when it says the same", async () => {
  const w = world();
  w.setBooks([nb("1")]);
  await w.run();
  w.records.clear();
  const r = await w.run();
  expect(r.counts.unchanged).toBe(1);
  expect(r.counts.kept).toBe(0);
});

test("throttling stops the sync and keeps what it did", async () => {
  const w = world();
  w.setBooks([nb("1"), nb("2"), nb("3")]);
  w.stopAt("2");
  const r = await w.run();
  expect(r.stopped?.kind).toBe("throttled");
  expect(r.counts.created).toBe(1);
  expect([...w.records.keys()]).toEqual(["1"]);
  w.stopAt(null);
  expect((await w.run()).counts.created).toBe(2);
});

// ------------------------------------------------------------ in atomd

test("without a key, the page says how to get one and Sync asks for it", async () => {
  const atomd = fakeAtomd({ "笔记.md": "# 笔记" }, { i18n: { "zh-CN": zh }, locale: "zh-CN", settings: { apiKey: "", dir: "微信读书", autoSync: false } });
  using app = await open("./App.tsx", { host: atomd.host });
  await app.host.send("atomd.settings.opened", {});
  const page = atomd.screen(app, { view: "settings" });
  await page.waitFor("还没同步过");
  expect(page.has("获取 API Key")).toBe(true);
  await page.press("同步微信读书");
  expect(atomd.notices.at(-1)?.message).toBe("先在设置里填微信读书的 API Key");
  await atomd.command(app, "weread-sync.rewrite", { path: "笔记.md" });
  await app.wait(20);
  expect(atomd.notices.at(-1)?.message).toBe("这不是微信读书同步来的书");
});

// ------------------------------------------------------------ the shelf

const shelfBook = (id: string, over: Partial<ShelfBook> = {}): ShelfBook => ({
  bookId: id, title: `书 ${id}`, author: "作者", cover: "", category: "计算机-编程设计", read: 0, finished: false, secret: false, ...over,
});

test("the shelf joins WeRead's shelf, its notebooks, progress and the books here", () => {
  const list = entries(
    { books: [shelfBook("a", { read: 300 }), shelfBook("b", { read: 100, finished: true })], folders: [{ name: "编程", bookIds: ["a"] }] },
    [nb("a", { highlights: 3, thoughts: 1, progress: 40 }), nb("c", { title: "不在书架上", highlights: 2 })],
    new Map([["b", { progress: 100, seconds: 3600, finished: 1 }]]),
    new Map([["a", "微信读书/书 a.md"]]),
  );
  expect(list.map((e) => [e.bookId, e.category, notes(e), e.progress, e.finished, e.path, e.folders])).toEqual([
    ["a", "计算机", 4, 40, false, "微信读书/书 a.md", ["编程"]],
    ["b", "计算机", 0, 100, true, null, []],
    ["c", "", 2, 10, false, null, []],
  ]);
  const q = { text: "", status: "all" as const, order: "read" as const, folder: "" };
  expect(pick(list, q).map((e) => e.bookId)).toEqual(["a", "b", "c"]);
  expect(pick(list, { ...q, status: "finished" }).map((e) => e.bookId)).toEqual(["b"]);
  expect(pick(list, { ...q, status: "reading" }).map((e) => e.bookId)).toEqual(["a"]);
  expect(pick(list, { ...q, status: "noted", order: "noted" }).map((e) => e.bookId)).toEqual(["a", "c"]);
  expect(pick(list, { ...q, text: "不在 书架" }).map((e) => e.bookId)).toEqual(["c"]);
  expect(pick(list, { ...q, folder: "编程" }).map((e) => e.bookId)).toEqual(["a"]);
});

test("titles are cut for captions, times read as people say them", () => {
  expect(short("掌控习惯：如何养成好习惯（《原子习惯》中文版）", 8)).toBe("掌控习惯：如何…");
  expect(short("三体", 8)).toBe("三体");
  const l = { today: "今天", yesterday: "昨天", days: (n: number) => `${n} 天前`, months: (n: number) => `${n} 个月前`, years: (n: number) => `${n} 年前` };
  expect([0, 1, 3, 40, 400].map((d) => ago(1_000_000_000 - d * 86400 - 10, 1_000_000_000, l))).toEqual(["今天", "昨天", "3 天前", "1 个月前", "1 年前"]);
  expect(duration(16200, (n) => `${n} 小时`, (n) => `${n} 分钟`)).toBe("4 小时 30 分钟");
});

test("a book's page: highlights by chapter with their thoughts, thoughts newest first, reviews", () => {
  const l = lines("1", {
    info: { title: "书", author: "", cover: "", intro: "", category: "", publisher: "", publishTime: "", isbn: "" },
    chapters: [{ uid: 2, idx: 2, title: "第二章" }, { uid: 1, idx: 1, title: "第一章" }],
    highlights: [mark("h2", 2, "5-6", "二"), mark("h1", 1, "9-10", "一b"), mark("h0", 1, "1-2", "一a")],
    thoughts: [
      thought("t1", { chapterUid: 1, range: "1-2", content: "想法", quote: "一a", created: 5 }),
      thought("t2", { type: 4, chapterUid: 2, content: "章评", created: 9 }),
      thought("t3", { type: 6, content: "书评", created: 7 }),
    ],
    progress: { progress: 10, seconds: 60, finished: 0 },
  }, { untitled: "未命名章节", place: (id, uid, range) => (range ? highlightUrl(id, uid, range) : chapterUrl(id, uid)) });
  expect(l.marks.map((x) => [x.kind, x.text, x.thought])).toEqual([
    ["chapter", "第一章", ""], ["mark", "一a", "想法"], ["mark", "一b", ""], ["chapter", "第二章", ""], ["mark", "二", ""],
  ]);
  expect(l.thoughts.map((x) => [x.text, x.quote])).toEqual([["章评", "第二章"], ["想法", "一a"]]);
  expect(l.reviews.map((x) => x.text)).toEqual(["书评"]);
  expect(l.marks[1].link).toBe(highlightUrl("1", 1, "1-2"));
});

// ------------------------------------------------------------ stats, today, wall

const at = (y: number, m: number, d: number) => new Date(y, m - 1, d).getTime() / 1000;
const stats = (over: Partial<Stats>): Stats => ({
  period: "weekly", base: 0, total: 0, days: 0, parts: {}, daily: {}, read: 0, finished: 0, notes: 0,
  longest: [], categories: [], hours: [], words: [], medals: [], ...over,
});

test("reading stats: WeRead's answer read, periods stepped, days and months in order", async () => {
  const call: Call = async (api, params) => {
    expect(api).toBe("/readdata/detail");
    expect(params).toEqual({ mode: "overall" });
    return {
      baseTime: 0, totalReadTime: 7200, readDays: 3,
      readStat: [{ stat: "读过", counts: "56本" }, { stat: "读完", counts: "4本" }, { stat: "笔记", counts: "36条" }],
      readLongest: [{ book: { bookId: "1", title: "三体", author: "刘慈欣", cover: "c" }, readTime: 3600 }],
      preferCategory: [{ categoryTitle: "文学", readingTime: 600, readingCount: 2 }],
      preferTime: Array.from({ length: 24 }, (_, i) => i), preferTimeWord: "偏好夜晚阅读",
    };
  };
  const s = await readStats(call, "overall");
  expect([s.total, s.days, s.read, s.finished, s.notes]).toEqual([7200, 3, 56, 4, 36]);
  expect(s.longest[0]).toEqual({ bookId: "1", title: "三体", author: "刘慈欣", cover: "c", seconds: 3600 });
  expect(s.categories).toEqual([{ title: "文学", seconds: 600, books: 2 }]);
  expect(s.hours.length).toBe(24);
  expect(s.words).toEqual(["偏好夜晚阅读"]);

  const monday = at(2026, 12, 21);
  expect(current("weekly", at(2026, 12, 24) + 3600)).toBe(monday);
  expect(current("monthly", monday)).toBe(at(2026, 12, 1));
  expect(shift("weekly", monday, -1)).toBe(at(2026, 12, 14));
  expect(shift("monthly", at(2026, 12, 1), 1)).toBe(at(2027, 1, 1));
  expect(shift("annually", at(2026, 1, 1), -1)).toBe(at(2025, 1, 1));

  const label = { weekday: (i: number) => `w${i}`, day: (d: number) => `d${d}`, month: (m: number) => `m${m}`, year: (y: number) => `y${y}` };
  const week = bars(stats({ base: monday, parts: { [String(at(2026, 12, 23))]: 600 } }), label);
  expect(week.map((b) => b.seconds)).toEqual([0, 0, 600, 0, 0, 0, 0]);
  expect(week[0].label).toBe("w0");
  const month = bars(stats({ period: "monthly", base: at(2026, 2, 1), parts: { [String(at(2026, 2, 28))]: 60 } }), label);
  expect(month.length).toBe(28);
  expect(month[27]).toEqual({ label: "d28", seconds: 60 });
  const year = bars(stats({ period: "annually", parts: { [String(at(2026, 3, 1))]: 9, [String(at(2026, 1, 1))]: 5 } }), label);
  expect(year.map((b) => b.label)).toEqual(["m1", "m3"]);
});

test("a year's heatmap: weeks from Monday, days outside the year blank, shades by time", () => {
  // 2026-01-01 is a Thursday: three blanks lead the first week.
  const s = stats({ period: "annually", base: at(2026, 1, 1), daily: { [String(at(2026, 1, 1))]: 3600, [String(at(2026, 1, 2))]: 600 } });
  const weeks = heat(s, (start, sec) => (sec ? `${new Date(start * 1000).getDate()}:${sec}` : ""));
  expect(weeks[0].shades).toEqual([-1, -1, -1, 4, 1, 0, 0]);
  expect(weeks[0].tips[3]).toBe("1:3600");
  expect(weeks.length).toBe(53);
  expect(weeks.every((w) => w.shades.length === 7)).toBe(true);
  const days = weeks.flatMap((w) => w.shades).filter((x) => x >= 0).length;
  expect(days).toBe(365);
});

test("the wall: finished books by year, unknown ones last, the year's ten read longest", () => {
  const p = new Map([
    ["a", { progress: 100, seconds: 900, finished: at(2025, 5, 1) }],
    ["b", { progress: 100, seconds: 3600, finished: at(2026, 3, 1) }],
    ["c", { progress: 100, seconds: 60, finished: at(2026, 7, 1) }],
  ]);
  const list = entries(
    { books: ["a", "b", "c", "d", "e"].map((id) => shelfBook(id, { finished: id !== "e" })), folders: [] },
    [], p, new Map(),
  );
  const groups = byYear(list);
  expect(groups.map((g) => g.year)).toEqual([2026, 2025, 0]);
  expect(groups[0].books.map((e) => e.bookId)).toEqual(["c", "b"]);
  expect(groups[2].books.map((e) => e.bookId)).toEqual(["d"]);
  expect(topTen(groups[0].books).map((e) => e.bookId)).toEqual(["b", "c"]);
});

test("today's notes fetch only the books noted today; an old highlight comes back", async () => {
  const today = at(2026, 12, 21);
  const kept: Kept = {
    at: 0, shelf: { books: [], folders: [] },
    notebooks: [nb("old", { sort: today - 86400 * 30 }), nb("new", { sort: today + 100 })],
    progress: {},
  };
  const fetched: string[] = [];
  const detail = (id: string): Detail => ({
    info: { bookId: id, title: id, author: "", cover: "", intro: "", category: "", publisher: "", isbn: "", readerLink: "", deepLink: "" } as unknown as Detail["info"],
    highlights: [
      { id: `${id}-1`, chapterUid: 1, range: "1-2", text: `${id} 旧的`, created: today - 86400 * 40 },
      { id: `${id}-2`, chapterUid: 1, range: "3-4", text: `${id} 今天的`, created: today + 50 },
    ],
    chapters: [{ uid: 1, idx: 1, title: "第一章" }],
    thoughts: [],
    progress: { progress: 0, seconds: 0, finished: 0 },
  });
  const lib = new Library({ api: async () => (async () => ({})) as Call, files: async () => new Map(), load: async () => kept, save: async () => {}, now: () => 0 });
  (lib as unknown as { detail: (id: string) => Promise<Detail> }).detail = async (id) => (fetched.push(id), detail(id));
  await lib.open().catch(() => {});
  const list = await lib.notesSince(today);
  expect(fetched).toEqual(["new"]);
  expect(list.map((n) => n.text)).toEqual(["new 今天的"]);
  expect(list[0].chapter).toBe("第一章");
  const met = await lib.reunion(today, () => 0);
  expect(met?.text.endsWith("旧的")).toBe(true);
});

