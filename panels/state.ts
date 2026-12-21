// What the panel knows: the shelf as the plugin last sent it, the page
// open, the book open, and how the shelf was left on this device. The
// plugin (App.tsx) fetches from WeRead; the panel asks it.
import { platform, signal } from "nsh";
import { connect, keepState, onPluginMessage, panelParams, t } from "atomd";
import type { Prefs } from "../App";
import type { Entry } from "../src/shelf";
import { ago, duration } from "../src/shelf";
import { chapterUrl, highlightUrl, readerUrl } from "../src/link";

export const bg = connect<typeof import("../App").api>();

export type Page = "today" | "shelf" | "stats" | "wall";
export const PAGES: Page[] = ["today", "shelf", "stats", "wall"];
export type ShelfData = { entries: Entry[] | null; at: number; busy: boolean; error: string | null };

type Kept = { page?: Page; book?: string };
const kept = (panelParams.state ?? {}) as Kept;

export const page = signal<Page>(PAGES.includes(kept.page as Page) ? kept.page! : "shelf");
export const book = signal<string | null>(kept.book ?? null);
export const shelf = signal<ShelfData>({ entries: null, at: 0, busy: false, error: null });
export const syncing = signal(false);
export const DEFAULT_PREFS: Prefs = { mode: "cover", status: "all", order: "read", folder: "" };
export const prefs = signal<Prefs>(DEFAULT_PREFS);

const keep = () => keepState(book() ? { page: page(), book: book() } : { page: page() });

export function turn(p: Page) {
  page.set(p);
  book.set(null);
  keep();
}
export function openBook(id: string | null) {
  book.set(id);
  keep();
}
export function setPrefs(p: Partial<Prefs>) {
  prefs.set({ ...prefs(), ...p });
  void bg.savePrefs(prefs()).catch(() => {});
}

export async function loadShelf() {
  try {
    shelf.set(await bg.shelf());
  } catch (e) {
    shelf.set({ ...shelf(), error: String((e as Error)?.message ?? e) });
  }
}

export async function syncNow(only?: string) {
  if (syncing()) return;
  syncing.set(true);
  try {
    await bg.sync(only);
  } catch {
    // The plugin says what went wrong in a notice.
  } finally {
    syncing.set(false);
  }
}

export function start() {
  onPluginMessage((m) => {
    if (m && typeof m === "object" && (m as { $changed?: boolean }).$changed) void loadShelf();
  });
  void loadShelf();
  void bg.prefs().then((p) => p && prefs.set({ ...DEFAULT_PREFS, ...p })).catch(() => {});
}

export const entry = (id: string) => shelf().entries?.find((e) => e.bookId === id) ?? null;

// ------------------------------------------------------------ words

export const now = () => Math.floor(Date.now() / 1000);
export const agoText = (s: number) =>
  ago(s, now(), {
    today: t("ago.today"), yesterday: t("ago.yesterday"),
    days: (count) => t("ago.days", { count }), months: (count) => t("ago.months", { count }), years: (count) => t("ago.years", { count }),
  });
export const timeText = (seconds: number) =>
  duration(seconds, (count) => t("time.hours", { count }), (count) => t("time.minutes", { count }));
/** `3.5` hours or `40` minutes, the unit apart: for big numbers. */
export function timeParts(seconds: number): { value: string; unit: string } {
  if (seconds >= 3600) return { value: String(Math.round((seconds / 3600) * 10) / 10), unit: t("unit.hours") };
  return { value: String(Math.round(seconds / 60)), unit: t("unit.minutes") };
}
export const dayStart = (s: number) => {
  const d = new Date(s * 1000);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 1000;
};

// ------------------------------------------------------------ links

const mobile = !platform.desktop;
/** The app at the place on a phone, the web reader's chapter on a desktop. */
export const placeUrl = (bookId: string, chapterUid: number, range: string) =>
  mobile && range ? highlightUrl(bookId, chapterUid, range) : chapterUid ? chapterUrl(bookId, chapterUid) : readerUrl(bookId);
export const readUrl = (bookId: string) => (mobile ? `weread://reading?bId=${encodeURIComponent(bookId)}` : readerUrl(bookId));
export const go = (url: string) => void bg.openUrl(url).catch(() => {});
