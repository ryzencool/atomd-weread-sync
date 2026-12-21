// WeRead's agent gateway: every call is one POST with the API key from
// weread.qq.com/r/weread-skills, the call's name and its parameters flat
// in the body.

export const GATEWAY = "https://i.weread.qq.com/api/agent/gateway";
/** The weread-skills version these calls were checked against. The
 * gateway answers `upgrade_info` when it wants a newer one. */
export const SKILL_VERSION = "1.0.7";
const TIMEOUT_MS = 30_000;
const PAGE = 300;

/** Stops the whole sync: the key is refused, calls are throttled, or the
 * gateway wants a newer plugin. Anything else fails one book only. */
export type StopKind = "auth" | "throttled" | "upgrade";
export class WereadStop extends Error {
  readonly kind: StopKind;
  constructor(kind: StopKind, message?: string) {
    super(message || kind);
    this.kind = kind;
  }
}

export type Notebook = {
  bookId: string;
  title: string;
  author: string;
  cover: string;
  /** Highlights, thoughts and bookmarks. */
  highlights: number;
  thoughts: number;
  bookmarks: number;
  /** 0-100. */
  progress: number;
  /** When its notes last changed (Unix seconds). */
  sort: number;
};

export type BookInfo = {
  title: string;
  author: string;
  cover: string;
  intro: string;
  category: string;
  publisher: string;
  publishTime: string;
  isbn: string;
};

export type Chapter = { uid: number; idx: number; title: string };

export type Highlight = { id: string; chapterUid: number; text: string; range: string; created: number };

/** 1: on a highlight, 4: on a chapter, 6: on the whole book. */
export type Thought = {
  id: string;
  type: number;
  chapterUid: number;
  chapterTitle: string;
  chapterIdx: number;
  content: string;
  /** The text it is about (type 1). */
  quote: string;
  range: string;
  created: number;
};

export type Call = (api: string, params?: Record<string, unknown>) => Promise<Record<string, unknown>>;

const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const num = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** A gateway call with `key`. */
export function gateway(key: string): Call {
  const auth = key.trim().replace(/^Bearer\s+/i, "");
  return async (api, params = {}) => {
    if (!auth) throw new WereadStop("auth");
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${api}: timed out`)), TIMEOUT_MS);
    });
    const res = await Promise.race([
      fetch(GATEWAY, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth}` },
        body: JSON.stringify({ ...params, api_name: api, skill_version: SKILL_VERSION }),
      }),
      timeout,
    ]).finally(() => clearTimeout(timer));
    if (res.status === 401 || res.status === 403) throw new WereadStop("auth");
    if (res.status === 429) throw new WereadStop("throttled");
    if (!res.ok) throw new Error(`${api}: HTTP ${res.status}`);
    return answer(api, await res.json());
  };
}

/** The body of a gateway answer, or why it failed. */
export function answer(api: string, json: unknown): Record<string, unknown> {
  const body = obj(json);
  if (body.upgrade_info) {
    const version = str(obj(body.upgrade_info).latest_version);
    throw new WereadStop("upgrade", /^\d+\.\d+\.\d+$/.test(version) ? version : "");
  }
  const code = num(body.errcode);
  if (code !== 0) {
    const msg = str(body.errmsg) || `errcode ${code}`;
    // -2010/-2012/-2013: no such user, session gone, key refused (as 401s too).
    if ([-2010, -2012, -2013].includes(code) || /api.?key|token|登录|授权|鉴权|unauthor/i.test(msg)) throw new WereadStop("auth", msg);
    if (/频繁|limit/i.test(msg)) throw new WereadStop("throttled", msg);
    throw new Error(`${api}: ${msg}`);
  }
  return body;
}

/** Every book with notes, most recently noted first. */
export async function notebooks(call: Call): Promise<Notebook[]> {
  const out = new Map<string, Notebook>();
  const seen = new Set<number>();
  for (let lastSort: number | undefined; ; ) {
    const page = await call("/user/notebooks", { count: PAGE, ...(lastSort === undefined ? {} : { lastSort }) });
    if (!Array.isArray(page.books)) throw new Error("/user/notebooks: no books");
    for (const raw of page.books) {
      const item = obj(raw);
      const book = obj(item.book);
      const bookId = str(item.bookId) || str(book.bookId);
      if (!bookId) continue;
      out.set(bookId, {
        bookId,
        title: str(book.title) || bookId,
        author: str(book.author),
        cover: str(book.cover),
        highlights: num(item.noteCount),
        thoughts: num(item.reviewCount),
        bookmarks: num(item.bookmarkCount),
        progress: num(item.readingProgress),
        sort: num(item.sort),
      });
    }
    if (num(page.hasMore) !== 1) return [...out.values()];
    const next = num(obj(page.books.at(-1)).sort);
    // A cursor that does not move would page forever.
    if (!page.books.length || !next || seen.has(next)) throw new Error("/user/notebooks: the page cursor did not move");
    seen.add(next);
    lastSort = next;
  }
}

export async function bookInfo(call: Call, bookId: string): Promise<BookInfo> {
  const b = await call("/book/info", { bookId });
  return {
    title: str(b.title),
    author: str(b.author),
    cover: str(b.cover),
    intro: str(b.intro),
    category: str(b.category),
    publisher: str(b.publisher),
    publishTime: str(b.publishTime).slice(0, 10),
    isbn: str(b.isbn),
  };
}

export async function highlights(call: Call, bookId: string): Promise<{ highlights: Highlight[]; chapters: Chapter[] }> {
  const r = await call("/book/bookmarklist", { bookId });
  return {
    highlights: arr(r.updated).flatMap((raw): Highlight[] => {
      const h = obj(raw);
      const text = str(h.markText).trim();
      return str(h.bookmarkId) && text
        ? [{ id: str(h.bookmarkId), chapterUid: num(h.chapterUid), text, range: str(h.range), created: num(h.createTime) }]
        : [];
    }),
    chapters: arr(r.chapters).map((raw) => {
      const c = obj(raw);
      return { uid: num(c.chapterUid), idx: num(c.chapterIdx), title: str(c.title) };
    }),
  };
}

export async function thoughts(call: Call, bookId: string): Promise<Thought[]> {
  const out = new Map<string, Thought>();
  const seen = new Set<number>();
  for (let synckey = 0; ; ) {
    seen.add(synckey);
    const page = await call("/review/list/mine", { bookid: bookId, synckey, count: 100 });
    if (!Array.isArray(page.reviews)) throw new Error("/review/list/mine: no reviews");
    for (const raw of page.reviews) {
      const item = obj(raw);
      const r = { ...item, ...obj(item.review) };
      const id = str(r.reviewId);
      if (!id) continue;
      out.set(id, {
        id,
        type: num(r.type),
        chapterUid: num(r.chapterUid),
        chapterTitle: str(r.chapterName) || str(r.chapterTitle),
        chapterIdx: num(r.chapterIdx),
        content: str(r.content).trim(),
        quote: str(r.abstract).trim(),
        range: str(r.range),
        created: num(r.createTime),
      });
    }
    if (num(page.hasMore) !== 1) return [...out.values()];
    const next = num(page.synckey);
    if (!page.reviews.length || seen.has(next)) throw new Error("/review/list/mine: the page cursor did not move");
    synckey = next;
  }
}

/** A book on the shelf, noted or not. */
export type ShelfBook = {
  bookId: string;
  title: string;
  author: string;
  cover: string;
  category: string;
  /** When it was last read (Unix seconds). */
  read: number;
  finished: boolean;
  /** Private reading. */
  secret: boolean;
};

/** A shelf folder (WeRead's 书单). */
export type Folder = { name: string; bookIds: string[] };

export type Shelf = { books: ShelfBook[]; folders: Folder[] };

export async function shelf(call: Call): Promise<Shelf> {
  const r = await call("/shelf/sync");
  if (!Array.isArray(r.books)) throw new Error("/shelf/sync: no books");
  return {
    books: r.books.flatMap((raw): ShelfBook[] => {
      const b = obj(raw);
      const bookId = str(b.bookId);
      return bookId
        ? [{
            bookId,
            title: str(b.title) || bookId,
            author: str(b.author),
            cover: str(b.cover),
            category: str(b.category),
            read: num(b.readUpdateTime),
            finished: num(b.finishReading) === 1,
            secret: num(b.secret) === 1,
          }]
        : [];
    }),
    folders: arr(r.archive).flatMap((raw): Folder[] => {
      const f = obj(raw);
      const ids = arr(f.bookIds).map(str).filter(Boolean);
      return str(f.name) && ids.length ? [{ name: str(f.name), bookIds: ids }] : [];
    }),
  };
}

/** How far into a book: percent, seconds read, and when it was finished. */
export type Progress = { progress: number; seconds: number; finished: number };

export async function progress(call: Call, bookId: string): Promise<Progress> {
  const b = obj((await call("/book/getprogress", { bookId })).book);
  return { progress: num(b.progress), seconds: num(b.readingTime), finished: num(b.finishTime) };
}
