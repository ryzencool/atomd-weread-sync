// Reading statistics: WeRead's `/readdata/detail` for a week, a month, a
// year or all time, and what the pages draw from it. Pure past the call.
import type { Call } from "./weread";

export type Period = "weekly" | "monthly" | "annually" | "overall";

export type Stats = {
  period: Period;
  /** Where the period starts (Unix seconds; 0 for all time). */
  base: number;
  /** Seconds read in the period. */
  total: number;
  days: number;
  /** Seconds read by its parts (days, months or years), by their start. */
  parts: { [start: string]: number };
  /** Seconds read each day of a year, by the day's start. */
  daily: { [start: string]: number };
  read: number;
  finished: number;
  notes: number;
  longest: { bookId: string; title: string; author: string; cover: string; seconds: number }[];
  categories: { title: string; seconds: number; books: number }[];
  /** Seconds read in each hour of the day, 0-23. */
  hours: number[];
  /** WeRead's own words: 偏好夜晚阅读, 偏好阅读历史. */
  words: string[];
  medals: { title: string; text: string }[];
};

const num = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const times = (v: unknown) => Object.fromEntries(Object.entries(obj(v)).map(([k, x]) => [k, num(x)]));

export async function readStats(call: Call, period: Period, base?: number): Promise<Stats> {
  const r = await call("/readdata/detail", { mode: period, ...(base ? { baseTime: base } : {}) });
  // 读过 56本 · 读完 4本 · 阅读 247天 · 笔记 36条
  const stat = (name: string) => num(str(arr(r.readStat).map(obj).find((s) => s.stat === name)?.counts).replace(/\D+/g, ""));
  const share = obj(r.shareInfo);
  return {
    period,
    base: num(r.baseTime),
    total: num(r.totalReadTime),
    days: num(r.readDays),
    parts: times(r.readTimes),
    daily: times(r.dailyReadTimes),
    read: stat("读过") || num(share.hadReadingCount),
    finished: stat("读完") || num(share.finishReadingCount),
    notes: stat("笔记") || num(share.notesCount),
    longest: arr(r.readLongest).map(obj).map((x) => {
      const b = obj(x.book);
      return { bookId: str(b.bookId), title: str(b.title), author: str(b.author), cover: str(b.cover), seconds: num(x.readTime) };
    }).filter((x) => x.bookId),
    categories: arr(r.preferCategory).map(obj).map((c) => ({ title: str(c.categoryTitle), seconds: num(c.readingTime), books: num(c.readingCount) })).filter((c) => c.title),
    hours: arr(r.preferTime).map(num).slice(0, 24),
    words: [str(r.preferTimeWord), str(r.preferCategoryWord)].filter(Boolean),
    medals: arr(r.medals).map(obj).map((m) => ({ title: str(m.title) || str(m.name), text: str(m.displayText) || str(m.hint) })).filter((m) => m.title),
  };
}

const DAY = 86400;

/** The start of the period before or after `base` (local time). */
export function shift(period: Period, base: number, by: number): number {
  const d = new Date(base * 1000);
  if (period === "weekly") return base + by * 7 * DAY;
  if (period === "monthly") return new Date(d.getFullYear(), d.getMonth() + by, 1).getTime() / 1000;
  if (period === "annually") return new Date(d.getFullYear() + by, 0, 1).getTime() / 1000;
  return 0;
}

/** The period's parts in order, each with its label and seconds: a
 * week's days, a month's days, a year's months, all time's years. */
export function bars(s: Stats, label: { weekday: (i: number) => string; day: (d: number) => string; month: (m: number) => string; year: (y: number) => string }) {
  const at = (start: number) => s.parts[String(start)] ?? 0;
  if (s.period === "weekly") return Array.from({ length: 7 }, (_, i) => ({ label: label.weekday(i), seconds: at(s.base + i * DAY) }));
  if (s.period === "monthly") {
    const d = new Date(s.base * 1000);
    const n = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    // A day's start is local midnight: step by dates, not by 86400 s.
    return Array.from({ length: n }, (_, i) => ({ label: label.day(i + 1), seconds: at(new Date(d.getFullYear(), d.getMonth(), i + 1).getTime() / 1000) }));
  }
  const keys = Object.keys(s.parts).map(Number).sort((a, b) => a - b);
  if (s.period === "annually") return keys.map((k) => ({ label: label.month(new Date(k * 1000).getMonth() + 1), seconds: at(k) }));
  return keys.map((k) => ({ label: label.year(new Date(k * 1000).getFullYear()), seconds: at(k) }));
}

/** A year's days as weeks of 7 (Monday first) for a heatmap: each day's
 * shade, 0 (none) to 4, and its words. Days outside the year are -1. */
export function heat(s: Stats, words: (start: number, seconds: number) => string): { key: string; shades: number[]; tips: string[] }[] {
  const year = new Date(s.base * 1000).getFullYear();
  const first = new Date(year, 0, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = (new Date(year + 1, 0, 1).getTime() - first.getTime()) / 1000 / DAY;
  const max = Math.max(1, ...Object.values(s.daily));
  const shade = (sec: number) => (sec <= 0 ? 0 : Math.min(4, 1 + Math.floor((sec / max) * 4)));
  const weeks: { key: string; shades: number[]; tips: string[] }[] = [];
  for (let i = -lead; i < Math.round(days); i += 7) {
    const shades: number[] = [];
    const tips: string[] = [];
    for (let j = 0; j < 7; j++) {
      const n = i + j;
      if (n < 0 || n >= Math.round(days)) {
        shades.push(-1);
        tips.push("");
        continue;
      }
      const start = new Date(year, 0, 1 + n).getTime() / 1000;
      const sec = s.daily[String(start)] ?? 0;
      shades.push(shade(sec));
      tips.push(words(start, sec));
    }
    weeks.push({ key: `w${i}`, shades, tips });
  }
  return weeks;
}

/** The start of the period holding `at` (local time; 0 for all time). */
export function current(period: Period, at: number): number {
  const d = new Date(at * 1000);
  if (period === "weekly") return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime() / 1000;
  if (period === "monthly") return new Date(d.getFullYear(), d.getMonth(), 1).getTime() / 1000;
  if (period === "annually") return new Date(d.getFullYear(), 0, 1).getTime() / 1000;
  return 0;
}
