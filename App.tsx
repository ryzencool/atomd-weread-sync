// WeRead sync: a Markdown file per book with notes in WeRead, its
// highlights and thoughts chapter by chapter, and a shelf to browse the
// books. One way only: nothing is sent back, and a file edited here is
// not written over.
import { effect, signal, untracked } from "nsh";
import {
  Alert, Button, Column, Row, Text, call, serve, t, vault, settings, toast, commands, editor,
  workspace, statusBar,
} from "atomd";
// Ships manifest.json, the icon and the translations in the package.
import "./atomd/assets";
import { ID_KEY, type Labels } from "./src/render";
import { pull, type Io, type Record, type Result } from "./src/sync";
import { Library, type Kept } from "./src/library";
import type { Period } from "./src/stats";
import { WereadStop, bookInfo, gateway, highlights, notebooks, thoughts } from "./src/weread";

type Options = { apiKey: string; dir: string; autoSync: boolean };

/** Where WeRead hands out the key. */
export const KEY_PAGE = "https://weread.qq.com/r/weread-skills";

// ------------------------------------------------------------ what it keeps

const vaultScope = { scope: "vault" as const };
type Last = { at: string; summary: string; kept: number };

async function readRecords(): Promise<Map<string, Record>> {
  const out = new Map<string, Record>();
  for (let after: string | undefined; ; ) {
    const { entries, next } = await call("atomd.storage.list", { prefix: "b/", values: true, limit: 1000, ...(after ? { after } : {}), ...vaultScope });
    for (const e of entries) out.set(e.key.slice(2), e.value as Record);
    if (!next) return out;
    after = next;
  }
}

async function saveRecords(records: Map<string, Record>) {
  const ops = [...records].map(([id, value]) => ({ op: "set" as const, key: `b/${id}`, value }));
  for (let i = 0; i < ops.length; i += 500) await call("atomd.storage.batch", { ops: ops.slice(i, i + 500), ...vaultScope });
}

const readLast = async () => (await call("atomd.storage.get", { key: "last", ...vaultScope })) as Last | null;

// ------------------------------------------------------------ the vault and WeRead, for the engine

/** The vault's book files, by book id; null while atomd indexes it. */
async function findBooks(): Promise<Map<string, string> | null> {
  const out = new Map<string, string>();
  for (let cursor: string | null = null; ; ) {
    const page = await vault.queryFiles({
      where: { field: `frontmatter.${ID_KEY}`, op: "exists" },
      select: ["path", `frontmatter.${ID_KEY}`],
      limit: 1000,
      cursor,
    });
    if (!page.ready) return null;
    for (const row of page.rows) {
      const id = (row as { frontmatter?: { [k: string]: unknown } }).frontmatter?.[ID_KEY];
      if (id != null && String(id).trim() && !out.has(String(id).trim())) out.set(String(id).trim(), row.path);
    }
    if (!page.next) return out;
    cursor = page.next;
  }
}

function io(key: string): Io {
  const api = gateway(key);
  return {
    notebooks: () => notebooks(api),
    info: (id) => bookInfo(api, id),
    highlights: (id) => highlights(api, id),
    thoughts: (id) => thoughts(api, id),
    findBooks,
    async read(path) {
      try {
        const file = await vault.read(path);
        return { text: file.text ?? "", hash: file.hash };
      } catch {
        return null;
      }
    },
    exists: async (path) => (await call("atomd.vault.stat", { path })) != null,
    create: async (path, text) => (await vault.create(path, { text })).hash,
    write: async (path, text, ifHash) => (await vault.write(path, { text }, ifHash)).hash,
    async setProgress(path, progress) {
      await call("atomd.vault.setFrontmatter", { path, set: { progress } });
      return (await vault.read(path)).hash;
    },
    progress: (done, total) => showStatus(t("status.syncing", { done, total })),
  };
}

const labels = (): Labels => ({
  intro: t("book.intro"),
  reviews: t("book.reviews"),
  chapterThought: t("book.chapterThought"),
  open: t("book.open"),
  untitled: t("book.untitled"),
});

// ------------------------------------------------------------ syncing

let running = false;
const last = signal<Last | null>(null);
const showStatus = (text: string | null) => statusBar.set(text, { tooltip: t("plugin.name"), icon: "book-open" });

function summary(r: Result): string {
  const c = r.counts;
  const parts = [t("summary.created", { count: c.created }), t("summary.updated", { count: c.updated })];
  if (c.kept) parts.push(t("summary.kept", { count: c.kept }));
  if (c.failed) parts.push(t("summary.failed", { count: c.failed }));
  return t("summary.done", { books: r.books, details: parts.join(" · ") });
}

function stopText(e: unknown): string {
  if (e instanceof WereadStop) {
    if (e.kind === "auth") return t("notice.badKey");
    if (e.kind === "throttled") return t("notice.throttled");
    return t("notice.upgrade");
  }
  return t("notice.failed", { error: e instanceof Error ? e.message : String(e) });
}

/** Pulls WeRead's notes. `overwrite`: books written over even when edited here. */
async function sync(opts: { full?: boolean; overwrite?: string[]; only?: string[]; quiet?: boolean } = {}) {
  if (running) return opts.quiet || toast.show(t("notice.running"));
  const o = await settings.get<Options>();
  if (!o.apiKey?.trim()) return opts.quiet || toast.show(t("notice.noKey"));
  running = true;
  showStatus(t("status.starting"));
  try {
    const records = await readRecords();
    const r = await pull(io(o.apiKey), { dir: o.dir, labels: labels(), full: !!opts.full, overwrite: new Set(opts.overwrite ?? []), ...(opts.only ? { only: new Set(opts.only) } : {}) }, records);
    await saveRecords(r.records);
    await library.synced(r.notebooks);
    for (const e of r.errors.slice(0, 20)) console.warn(`weread-sync: ${e}`);
    const all = new Map([...records, ...r.records]);
    const text = r.stopped ? `${stopText(r.stopped)} ${summary(r)}` : summary(r);
    const kept = [...all.values()].filter((x) => x.c).length;
    const next: Last = { at: new Date().toISOString(), summary: text, kept };
    await call("atomd.storage.set", { key: "last", value: next, ...vaultScope });
    last.set(next);
    const changed = r.counts.created + r.counts.updated + r.counts.failed > 0;
    if (!opts.quiet || changed || r.stopped) toast.show(text);
  } catch (e) {
    const text = stopText(e);
    last.set({ at: new Date().toISOString(), summary: text, kept: last()?.kept ?? 0 });
    toast.show(text);
  } finally {
    running = false;
    showStatus(null);
  }
}

/** Writes WeRead's version over the book file `path` (else the open one). */
async function rewrite(path: string | null) {
  const p = path ?? (await editor.read())?.path ?? null;
  const id = p ? (await call("atomd.vault.readMetadata", { path: p }))?.frontmatter?.[ID_KEY] : null;
  if (id == null || !String(id).trim()) return toast.show(t("notice.notBook"));
  await sync({ overwrite: [String(id).trim()] });
}

commands.onInvoked((id, context) => {
  switch (id) {
    case "weread-sync.shelf": return void call("atomd.view.open", { view: "shelf" });
    case "weread-sync.sync": return void sync();
    case "weread-sync.full": return void sync({ full: true });
    case "weread-sync.rewrite": return void rewrite(context.path);
  }
});

// ------------------------------------------------------------ automatic sync

const EVERY_MS = 60 * 60 * 1000;
let timer: ReturnType<typeof setInterval> | undefined;

async function schedule(first = false) {
  const { autoSync } = await settings.get<Options>();
  if (timer !== undefined) clearInterval(timer);
  timer = autoSync ? setInterval(() => void sync({ quiet: true }), EVERY_MS) : undefined;
  if (autoSync && first) void sync({ quiet: true });
}
void schedule(true);
settings.onChanged((key) => {
  if (key === "autoSync") void schedule();
});

// ------------------------------------------------------------ the settings page

function when(iso: string) {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

settings.render(() => (
  <Column gap={10}>
    <Text size="sm" tone="faint" text={t("page.keyHelp")} />
    <Row gap={8}>
      <Button label={t("page.getKey")} icon="globe" onPress={() => void call("atomd.app.openUrl", { url: KEY_PAGE })} />
    </Row>
    <Text tone="muted" text={last() ? t("page.lastRun", { time: when(last()!.at) }) : t("page.never")} />
    {last() && <Text size="sm" text={last()!.summary} />}
    {(last()?.kept ?? 0) > 0 && <Alert type="warning" message={t("page.kept", { count: last()!.kept })} />}
    <Row gap={8}>
      <Button label={t("command.sync")} variant="primary" icon="refresh" onPress={() => void sync()} />
      <Button label={t("command.full")} onPress={() => void sync({ full: true })} />
    </Row>
  </Column>
));

settings.onOpened(async () => last.set(await readLast()));

// ------------------------------------------------------------ the shelf

const library = new Library({
  async api() {
    const { apiKey } = await settings.get<Options>();
    return apiKey?.trim() ? gateway(apiKey) : null;
  },
  files: findBooks,
  load: async () => (await call("atomd.storage.get", { key: "library", ...vaultScope })) as Kept | null,
  save: (kept) => call("atomd.storage.set", { key: "library", value: kept, ...vaultScope }).then(() => undefined),
  now: () => Date.now(),
});

/** How the shelf was left on this device: its look, filter and order. */
export type Prefs = { mode: "cover" | "card" | "shelf"; status: "all" | "reading" | "finished" | "noted"; order: "read" | "noted" | "title" | "progress"; folder: string };

/** What went wrong, in words, for the panel. */
const why = (e: unknown) =>
  new Error(e instanceof WereadStop ? t(e.kind === "auth" ? "notice.badKey" : e.kind === "throttled" ? "notice.throttled" : "notice.upgrade")
    : e instanceof Error ? e.message : String(e));
const said = <A, R>(fn: (a: A) => Promise<R>) => async (a: A) => {
  try {
    return await fn(a);
  } catch (e) {
    throw why(e);
  }
};

/** The shelf's panel (panels/WeRead.tsx) asks for these. */
export const api = serve({
  shelf: async () => {
    void library.open();
    return { entries: library.entries(), at: library.at(), busy: library.busy(), error: library.error() };
  },
  refresh: () => library.refresh(),
  detail: said(({ id, force }: { id: string; force?: boolean }) => library.detail(id, force)),
  stats: said(({ period, base, force }: { period: Period; base?: number; force?: boolean }) => library.readStats(period, base, force)),
  notesSince: said((since: number) => library.notesSince(since)),
  reunion: said((before: number) => library.reunion(before)),
  sync: async (only?: string) => void (await sync(only ? { only: [only] } : {})),
  prefs: async () => (await call("atomd.storage.get", { key: "prefs" })) as Partial<Prefs> | null,
  savePrefs: async (prefs: Prefs) => void (await call("atomd.storage.set", { key: "prefs", value: prefs })),
  openFile: async (path: string) => void (await workspace.openFile(path)),
  openUrl: async (url: string) => void (await call("atomd.app.openUrl", { url })),
});

// The panels read the shelf again when it changes.
effect(() => {
  library.entries();
  library.busy();
  library.error();
  untracked(() => api.changed());
});

settings.onChanged((key) => {
  if (key === "apiKey") void library.refresh();
});
