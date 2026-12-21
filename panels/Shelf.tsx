/** @jsxImportSource nsh */
// The shelf: the books as covers, cards or standing on shelves, searched,
// filtered and sorted; and a book's page, its highlights, thoughts and
// reviews.
import { signal, View } from "nsh";
import { t } from "atomd";
import { Input } from "atomd/panel";
import { radius } from "atomd/panel";
import type { Prefs } from "../App";
import type { Detail } from "../src/library";
import { lines, type Line } from "../src/lines";
import { notes, pick, short, type Entry, type Order, type Status } from "../src/shelf";
import { Icon } from "./Icon";
import { Badge, Bar, Cover, Nothing, Quiet, Seg, Txt, color } from "./parts";
import {
  agoText, bg, book, entry, go, openBook, page, placeUrl, prefs, readUrl, setPrefs, shelf, syncNow, syncing, timeText,
} from "./state";

const query = signal("");

// ------------------------------------------------------------ the shelf

function Head() {
  const all = () => shelf().entries ?? [];
  return (
    <View class="flex-row items-center justify-between gap-3">
      <View class="flex-row items-baseline gap-1.5">
        <Txt text={all().length} size={20} weight={700} />
        <Txt text={t("shelf.books")} tone="muted" />
        <Txt text="·" tone="faint" />
        <Txt text={all().reduce((n, e) => n + notes(e), 0)} size={20} weight={700} />
        <Txt text={t("shelf.notesUnit")} tone="muted" />
        {shelf().at > 0 ? <Txt text={`· ${t("shelf.updated", { when: agoText(Math.floor(shelf().at / 1000)) })}`} size={12} tone="faint" /> : null}
      </View>
      <Seg
        options={(["cover", "card", "shelf"] as const).map((value) => ({ value, label: t(`shelf.mode.${value}`) }))}
        value={() => prefs().mode}
        onChange={(mode) => setPrefs({ mode })}
      />
    </View>
  );
}

function Controls() {
  const folders = () => [...new Set((shelf().entries ?? []).flatMap((e) => e.folders))];
  return (
    <View class="gap-3">
      <View class="flex-row items-center gap-2">
        <View class="flex-1">
          <Input value={query()} placeholder={t("shelf.search")} onChange={(v) => query.set(v)} />
        </View>
      </View>
      <View class="flex-row items-center gap-3 flex-wrap">
        <Seg
          options={(["all", "reading", "finished", "noted"] as Status[]).map((value) => ({ value, label: t(`shelf.status.${value}`) }))}
          value={() => prefs().status}
          onChange={(status) => setPrefs({ status })}
        />
        {folders().length ? (
          <Seg
            options={[{ value: "", label: t("shelf.allFolders") }, ...folders().map((value) => ({ value, label: value }))]}
            value={() => prefs().folder}
            onChange={(folder) => setPrefs({ folder })}
          />
        ) : null}
        <View class="flex-1" />
        <Seg
          options={(["read", "noted", "title", "progress"] as Order[]).map((value) => ({ value, label: t(`shelf.order.${value}`) }))}
          value={() => prefs().order}
          onChange={(order) => setPrefs({ order })}
        />
      </View>
    </View>
  );
}

const percent = (e: Entry) => (e.finished ? t("shelf.finished") : e.progress >= 0 ? `${e.progress}%` : "");

function CoverItem(props: { e: Entry }) {
  const e = props.e;
  return (
    <View role="button" class="gap-1.5" style={{ width: 112 }} onPress={() => openBook(e.bookId)}>
      <View style={{ width: 112, height: 160 }}>
        <Cover src={e.cover} title={e.title} width={112} height={160} round={6} shadow="md" />
        {notes(e) ? <Badge text={String(notes(e))} /> : null}
      </View>
      <Bar value={e.progress > 0 ? e.progress / 100 : 0} width={112} />
      <Txt text={short(e.title, 11)} size={13} weight={500} lines={2} leading={1.3} />
      <Txt text={short(e.author, 10)} size={11} tone="faint" lines={1} />
    </View>
  );
}

function CardItem(props: { e: Entry }) {
  const e = props.e;
  const meta = [e.category, e.read ? t("shelf.readAgo", { when: agoText(e.read) }) : ""].filter(Boolean).join(" · ");
  return (
    <View
      role="button"
      class="flex-row gap-3.5 p-3 border border-border bg-card hover:bg-accent"
      style={{ width: 316, borderRadius: radius(12) }}
      onPress={() => openBook(e.bookId)}
    >
      <Cover src={e.cover} title={e.title} width={66} height={94} round={4} shadow="sm" />
      <View class="flex-1 gap-1">
        <Txt text={short(e.title, 22)} size={14} weight={600} lines={2} leading={1.35} />
        <Txt text={short(e.author, 20)} size={12} tone="muted" lines={1} />
        <Txt text={meta} size={11} tone="faint" lines={1} />
        <View class="flex-1" />
        <View class="flex-row items-center gap-2">
          <Bar value={e.progress > 0 ? e.progress / 100 : 0} height={4} />
          <Txt text={percent(e)} size={11} tone="muted" />
        </View>
        {notes(e) ? <Txt text={t("shelf.notes", { count: notes(e) })} size={11} tone="accent" /> : null}
      </View>
    </View>
  );
}

/** A cover standing on its piece of a shelf; a line of them is one board. */
export function Standing(props: { e: Entry; under?: string }) {
  const e = props.e;
  return (
    <View role="button" style={{ width: 132 }} onPress={() => openBook(e.bookId)}>
      <View class="items-center justify-end" style={{ height: 168 }}>
        <View>
          <Cover src={e.cover} title={e.title} width={98} height={140} round={2} shadow="lg" />
          {notes(e) && !props.under ? <Badge text={String(notes(e))} /> : null}
        </View>
      </View>
      <View class="bg-linear-to-b from-muted to-border shadow-md" style={{ height: 10 }} />
      <View class="items-center gap-0.5 pt-2" style={{ height: props.under ? 46 : 30 }}>
        <Txt text={short(e.title, 9)} size={11} lines={1} />
        {props.under ? <Txt text={props.under} size={11} tone="faint" /> : null}
      </View>
    </View>
  );
}

function Books() {
  const kept = () => {
    const p = prefs();
    return pick(shelf().entries ?? [], { text: query(), status: p.status, order: p.order, folder: p.folder });
  };
  return (
    <>
      {(() => {
        const s = shelf();
        if (!s.entries) {
          if (s.error === "auth") return <Nothing title={t("shelf.noKey")} text={t("shelf.noKeyHelp")} />;
          if (s.error) return <Nothing title={t("shelf.failed")} text={s.error} />;
          return <Nothing title={t("shelf.loading")} />;
        }
        const list = kept();
        if (!list.length) return <Nothing title={t("shelf.none")} text={t("shelf.noneHelp")} />;
        const mode = prefs().mode;
        if (mode === "card") return <View class="flex-row flex-wrap" style={{ gap: 14 }}>{list.map((e) => <CardItem e={e} />)}</View>;
        if (mode === "shelf") return <View class="flex-row flex-wrap">{list.map((e) => <Standing e={e} />)}</View>;
        return <View class="flex-row flex-wrap" style={{ columnGap: 22, rowGap: 24 }}>{list.map((e) => <CoverItem e={e} />)}</View>;
      })()}
    </>
  );
}

export function ShelfPage() {
  return (
    <View class="gap-5">
      <Head />
      <Controls />
      <Books />
    </View>
  );
}

// ------------------------------------------------------------ a book

const detail = signal<{ id: string; data: Detail | null; error: string | null } | null>(null);
const tab = signal<"marks" | "thoughts" | "reviews">("marks");

export async function loadDetail(id: string, force = false) {
  if (!force || detail()?.id !== id) detail.set({ id, data: null, error: null });
  if (!force) tab.set("marks");
  try {
    const data = await bg.detail({ id, force });
    if (book() === id) detail.set({ id, data, error: null });
  } catch (e) {
    if (book() === id) detail.set({ id, data: null, error: String((e as Error)?.message ?? e) });
  }
}

function NoteRow(props: { line: Line }) {
  const l = props.line;
  if (l.kind === "chapter") return <View class="pt-5 pb-1"><Txt text={l.text} size={13} weight={600} tone="muted" /></View>;
  return (
    <View class="gap-2.5 py-4 border-b border-border">
      {l.quote ? <Txt text={l.quote} size={12} tone="faint" leading={1.7} /> : null}
      <Txt text={l.text} size={15} leading={1.85} />
      {l.thought ? (
        <View class="border-l-2 border-primary pl-3">
          <Txt text={l.thought} size={13} tone="muted" leading={1.75} />
        </View>
      ) : null}
      <View class="flex-row items-center justify-between">
        <Txt text={l.meta} size={11} tone="faint" />
        <Quiet icon="open" tip={t("book.openInWeread")} onPress={() => go(l.link)} />
      </View>
    </View>
  );
}

export function BookPage(props: { id: string }) {
  const id = props.id;
  if (detail()?.id !== id) void loadDetail(id);
  const e = () => entry(id);
  const data = () => (detail()?.id === id ? detail()!.data : null);
  const ls = () => (data() ? lines(id, data()!, { untitled: t("book.untitled"), place: placeUrl }) : null);
  const counts = () => {
    const l = ls();
    return l ? { marks: l.marks.filter((x) => x.kind === "mark").length, thoughts: l.thoughts.length, reviews: l.reviews.length } : null;
  };
  const title = () => data()?.info.title || e()?.title || "";
  const percent = () => data()?.progress.progress ?? e()?.progress ?? -1;
  const finished = () => (data()?.progress.finished ?? 0) > 0 || !!e()?.finished;
  const facts = () => [
    finished() ? t("shelf.finished") : e()?.read || percent() > 0 ? t("shelf.reading") : "",
    data()?.progress.seconds ? t("book.readFor", { time: timeText(data()!.progress.seconds) }) : "",
    percent() >= 0 ? t("book.progress", { percent: percent() }) : "",
  ].filter(Boolean);
  const intro = () => (data()?.info.intro ?? "").replace(/\s+/g, " ").trim();
  return (
    <View class="gap-6" style={{ maxWidth: 860 }}>
      <View class="flex-row items-center gap-1">
        <View role="button" class="flex-row items-center gap-1 h-8 px-2 hover:bg-accent" style={{ borderRadius: radius(8) }} onPress={() => openBook(null)}>
          <Icon name="left" size={15} color={color("muted-foreground")} />
          <Txt text={t(`nav.${page()}`)} />
        </View>
        <Txt text="/" tone="faint" />
        <Txt text={short(title(), 30)} tone="muted" size={12} />
      </View>
      <View class="flex-row gap-7 items-start">
        <View class="items-center gap-2.5">
          <Cover src={data()?.info.cover || e()?.cover || ""} title={title()} width={148} height={212} round={6} shadow="lg" />
          {counts() ? <Txt text={t("book.counts", { marks: counts()!.marks, thoughts: counts()!.thoughts })} size={11} tone="faint" /> : null}
        </View>
        <View class="flex-1 gap-2.5">
          {data()?.info.category || e()?.category ? <Txt text={data()?.info.category || e()!.category} size={11} tone="faint" /> : null}
          <Txt text={title()} size={26} weight={700} leading={1.25} />
          {data()?.info.author || e()?.author ? <Txt text={data()?.info.author || e()!.author} tone="muted" /> : null}
          {intro() ? <Txt text={short(intro(), 160)} size={12} tone="muted" leading={1.75} /> : null}
          {facts().length ? <View class="flex-row gap-3.5">{facts().map((f) => <Txt text={f} size={12} />)}</View> : null}
          {percent() > 0 ? <Bar value={percent() / 100} width={240} height={5} /> : null}
          <View class="flex-row gap-2 pt-1 flex-wrap">
            <Quiet icon="open" label={t("book.read")} onPress={() => go(readUrl(id))} />
            {e()?.path ? <Quiet icon="file" label={t("book.localNote")} onPress={() => void bg.openFile(e()!.path!)} /> : null}
            {e() && notes(e()!) > 0 ? (
              <Quiet icon="download" label={e()?.path ? t("book.syncNotes") : t("book.syncFirst")} busy={syncing} onPress={() => void syncNow(id).then(() => loadDetail(id, true))} />
            ) : null}
          </View>
        </View>
      </View>
      {(() => {
        const d = detail();
        if (d?.id === id && d.error) return <Nothing title={t("shelf.failed")} text={d.error} />;
        const l = ls();
        const c = counts();
        if (!l || !c) return <Nothing title={t("shelf.loading")} />;
        const list = tab() === "marks" ? l.marks : tab() === "thoughts" ? l.thoughts : l.reviews;
        const none = tab() === "marks" ? "book.noMarks" : tab() === "thoughts" ? "book.noThoughts" : "book.noReviews";
        return (
          <View class="gap-2">
            <Seg
              options={[
                { value: "marks" as const, label: t("book.tab.marks", { count: c.marks }) },
                { value: "thoughts" as const, label: t("book.tab.thoughts", { count: c.thoughts }) },
                { value: "reviews" as const, label: t("book.tab.reviews", { count: c.reviews }) },
              ]}
              value={tab}
              onChange={(v) => tab.set(v)}
            />
            {list.length ? <View>{list.map((x) => <NoteRow line={x} />)}</View> : <Nothing title={t(none)} />}
          </View>
        );
      })()}
    </View>
  );
}

export type { Prefs };
