/** @jsxImportSource nsh */
// 今日: how long today's reading was, the books being read, one old
// highlight met again, and today's notes.
import { signal, View } from "nsh";
import { t } from "atomd";
import { radius } from "atomd/panel";
import type { Note } from "../src/library";
import { short } from "../src/shelf";
import type { Stats } from "../src/stats";
import { Icon } from "./Icon";
import { Bar, Cover, Figure, Nothing, Quiet, Txt, color } from "./parts";
import { agoText, bg, dayStart, entry, go, now, openBook, placeUrl, shelf, timeParts } from "./state";

type Loaded = { week: Stats; month: Stats; notes: Note[] };
const data = signal<Loaded | null>(null);
const error = signal<string | null>(null);
const met = signal<Note | null | undefined>(undefined);
let started = false;

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

export async function loadToday(force = false) {
  if (started && !force) return;
  started = true;
  error.set(null);
  try {
    const today = dayStart(now());
    const [week, month, notes] = await Promise.all([
      bg.stats({ period: "weekly", force }), bg.stats({ period: "monthly", force }), bg.notesSince(today),
    ]);
    data.set({ week, month, notes });
  } catch (e) {
    error.set(String((e as Error)?.message ?? e));
  }
  if (met() === undefined || force) void another();
}

async function another() {
  try {
    met.set(await bg.reunion(dayStart(now())));
  } catch {
    met.set(null);
  }
}

function Hello() {
  const d = new Date();
  const part = d.getHours() < 11 ? "morning" : d.getHours() < 18 ? "day" : "night";
  return (
    <View class="gap-1">
      <Txt text={t("today.date", { month: d.getMonth() + 1, day: d.getDate(), weekday: t(`weekday.${WEEKDAYS[d.getDay()]}`) })} size={26} weight={700} />
      <Txt text={t(`today.hello.${part}`)} tone="muted" />
    </View>
  );
}

function Figures() {
  return (
    <>
      {(() => {
        const x = data();
        if (error()) return <Nothing title={t("shelf.failed")} text={error()!} />;
        if (!x) return <View class="flex-row gap-3">{[0, 1, 2].map(() => <View class="flex-1 bg-muted" style={{ height: 78, borderRadius: radius(12) }} />)}</View>;
        const key = String(dayStart(now()));
        const today = timeParts(x.week.parts[key] ?? x.month.parts[key] ?? 0);
        const week = timeParts(x.week.total);
        return (
          <View class="flex-row gap-3">
            <Figure value={today.value} unit={today.unit} label={t("today.today")} />
            <Figure value={week.value} unit={week.unit} label={t("today.week")} />
            <Figure value={String(x.month.days)} unit={t("unit.days")} label={t("today.monthDays")} />
          </View>
        );
      })()}
    </>
  );
}

function Reading() {
  const list = () => (shelf().entries ?? []).filter((e) => !e.finished && e.read > 0).sort((a, b) => b.read - a.read).slice(0, 4);
  return (
    <>
      {list().length ? (
        <View class="gap-3">
          <Txt text={t("today.continue")} size={15} weight={600} />
          <View class="flex-row gap-3 flex-wrap">
            {list().map((e) => (
              <View
                role="button"
                class="flex-1 flex-row gap-3 p-3 border border-border bg-card hover:bg-accent"
                style={{ borderRadius: radius(12), minWidth: 200 }}
                onPress={() => openBook(e.bookId)}
              >
                <Cover src={e.cover} title={e.title} width={52} height={74} round={4} shadow="sm" />
                <View class="flex-1 gap-1">
                  <Txt text={short(e.title, 14)} size={13} weight={600} lines={2} leading={1.35} />
                  <Txt text={t("shelf.readAgo", { when: agoText(e.read) })} size={11} tone="faint" />
                  <View class="flex-1" />
                  <View class="flex-row items-center gap-2">
                    <Bar value={e.progress > 0 ? e.progress / 100 : 0} />
                    <Txt text={e.progress >= 0 ? `${e.progress}%` : ""} size={11} tone="muted" />
                  </View>
                </View>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </>
  );
}

function Reunion() {
  return (
    <>
      {(() => {
        const n = met();
        if (!n) return null;
        const e = entry(n.bookId);
        return (
          <View class="gap-4 p-6 border border-border bg-card" style={{ borderRadius: radius(16) }}>
            <View class="flex-row items-center justify-between">
              <Txt text={t("today.reunion")} size={12} tone="muted" />
              <Txt text={agoText(n.created)} size={11} tone="faint" />
            </View>
            <Txt text={n.text} size={18} leading={1.85} serif />
            <View class="flex-row items-center gap-3">
              {e?.cover ? <Cover src={e.cover} title={e.title} width={28} height={40} round={2} shadow="sm" /> : null}
              <View class="flex-1 gap-0.5">
                <Txt text={`《${short(e?.title ?? "", 24)}》`} size={12} />
                {n.chapter ? <Txt text={n.chapter} size={11} tone="faint" /> : null}
              </View>
              <Quiet icon="open" tip={t("book.openInWeread")} onPress={() => go(placeUrl(n.bookId, n.chapterUid, n.range))} />
              <Quiet icon="shuffle" label={t("today.another")} onPress={() => void another()} />
              <Quiet icon="shelf" label={t("today.seeBook")} onPress={() => openBook(n.bookId)} />
            </View>
          </View>
        );
      })()}
    </>
  );
}

function TodayNotes() {
  return (
    <>
      {(() => {
        const x = data();
        if (!x) return null;
        return (
          <View class="gap-1">
            <Txt text={t("today.notes", { count: x.notes.length })} size={15} weight={600} />
            {x.notes.length === 0 ? (
              <View class="py-2"><Txt text={t("today.noNotes")} size={12} tone="faint" /></View>
            ) : (
              x.notes.map((n) => (
                <View class="gap-2 py-3.5 border-b border-border">
                  {n.kind === "thought" && n.quote ? <Txt text={n.quote} size={12} tone="faint" leading={1.7} /> : null}
                  <Txt text={n.text} size={15} leading={1.8} />
                  <View class="flex-row items-center justify-between">
                    <View role="button" class="flex-row items-center gap-1.5" onPress={() => openBook(n.bookId)}>
                      <Icon name="shelf" size={12} color={color("primary-text")} />
                      <Txt text={short(entry(n.bookId)?.title ?? "", 20)} size={11} tone="accent" />
                      <Txt text={[new Date(n.created * 1000).toTimeString().slice(0, 5), n.chapter].filter(Boolean).join(" · ")} size={11} tone="faint" />
                    </View>
                    <Quiet icon="open" tip={t("book.openInWeread")} onPress={() => go(placeUrl(n.bookId, n.chapterUid, n.range))} />
                  </View>
                </View>
              ))
            )}
          </View>
        );
      })()}
    </>
  );
}

export function TodayPage() {
  return (
    <View class="gap-7" style={{ maxWidth: 860 }}>
      <Hello />
      <Figures />
      <Reading />
      <Reunion />
      <TodayNotes />
    </View>
  );
}
