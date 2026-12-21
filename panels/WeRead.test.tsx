import { expect, open, test } from "nsh/test";

import zh from "../i18n/zh-CN.json";

const book = (id: string, over: object = {}) => ({
  bookId: id, title: `书${id}`, author: "作者", cover: "", category: "文学", read: 1_700_000_000, finished: false,
  highlights: 0, thoughts: 0, noted: 0, progress: 30, seconds: 0, finishedAt: 0, path: null, folders: [], ...over,
});
const SHELF = {
  entries: [
    book("a", { title: "三体", highlights: 5 }),
    book("b", { title: "活着", finished: true, progress: 100, seconds: 7200, finishedAt: 1_766_000_000 }),
  ],
  at: Date.now(), busy: false, error: null,
};
const STATS = {
  period: "weekly", base: 0, total: 3600, days: 2, parts: {}, daily: {}, read: 3, finished: 1, notes: 5,
  longest: [], categories: [], hours: [], words: [], medals: [],
};

/** The plugin's answers, as `serve` gives them. */
function answer(method: string): unknown {
  if (method === "shelf") return SHELF;
  if (method === "stats") return STATS;
  if (method === "notesSince") return [];
  if (method === "reunion") return null;
  if (method === "prefs") return null;
  return null;
}

type App = Awaited<ReturnType<typeof open>>;

/** Plays the plugin: answers each ask the panel posted, until `done` holds. */
async function until(app: App, done: () => boolean) {
  const answered = new Set<string>();
  for (let n = 0; n < 200; n++) {
    for (const p of app.host.posts()) {
      const data = (p.data as { data?: { $ask?: string; method: string } })?.data;
      if (p.name !== "atomd.panel.post" || !data?.$ask || answered.has(data.$ask)) continue;
      answered.add(data.$ask);
      await app.host.send("atomd.panel.message", { data: { $re: data.$ask, result: answer(data.method) } });
    }
    if (done()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`never: on screen ${JSON.stringify(app.texts())}`);
}
const shows = (app: App, text: string) => () => app.texts().some((t) => t.includes(text));

test("the shelf, then the wall and the stats, under a bar of the pages", async () => {
  using app = await open("./WeRead.tsx", {
    host: {
      params: { locale: "zh-CN", i18n: { "zh-CN": zh }, view: "shelf", leaf: "L1", state: {} },
      handlers: { "atomd.panel.post": null, "atomd.view.setState": null },
    },
  });
  await until(app, shows(app, "三体"));
  expect(app.texts()).toContain("活着");
  await app.press("text:书墙");
  await until(app, shows(app, "读完"));
  expect(app.texts()).toContain("1");
  await app.press("text:统计");
  await until(app, shows(app, "阅读时长"));
  await app.press("text:今日");
  await until(app, shows(app, "继续阅读"));
});
