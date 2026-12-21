/** @jsxImportSource nsh */
// 统计: a week, a month, a year or all time — time read by day, month or
// year; a year's days as a heatmap; and for all time what was read most,
// at what hours, of which kinds, and the medals.
import { signal, View } from "nsh";
import { Bar as PlotBar, Cell, Pie, Plot, PlotAxis } from "nsh/base/plot";
import { t } from "atomd";
import { pill, radius } from "atomd/panel";
import { short } from "../src/shelf";
import { bars, current, heat, shift, type Period, type Stats } from "../src/stats";
import { Cover, Figure, Nothing, Quiet, Section, Seg, Txt, color } from "./parts";
import { bg, now, openBook, timeParts, timeText } from "./state";

const PERIODS: Period[] = ["weekly", "monthly", "annually", "overall"];
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
/** The shades of the kinds of books, the most read darkest. */
const SHADES = ["fill-primary", "fill-primary/80", "fill-primary/60", "fill-primary/45", "fill-primary/32", "fill-primary/22", "fill-primary/15", "fill-primary/10"];
const KEYS = ["bg-primary", "bg-primary/80", "bg-primary/60", "bg-primary/45", "bg-primary/32", "bg-primary/22", "bg-primary/15", "bg-primary/10"];

const period = signal<Period>("weekly");
const base = signal(current("weekly", now()));
const shown = signal<{ key: string; stats: Stats | null; error: string | null } | null>(null);

const keyOf = () => `${period()}:${base()}`;

export async function loadStats(force = false) {
  const key = keyOf();
  if (!force && shown()?.key === key) return;
  if (!force || !shown()?.stats) shown.set({ key, stats: null, error: null });
  try {
    const p = period();
    const at = p === "overall" || base() === current(p, now()) ? undefined : base();
    const stats = await bg.stats({ period: p, base: at, force });
    if (keyOf() === key) shown.set({ key, stats, error: null });
  } catch (e) {
    if (keyOf() === key) shown.set({ key, stats: null, error: String((e as Error)?.message ?? e) });
  }
}

const ymd = (s: number) => {
  const d = new Date(s * 1000);
  return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() };
};

function label(): string {
  const p = period();
  const a = ymd(base());
  if (p === "weekly") {
    const b = ymd(base() + 6 * 86400);
    return t("stats.range.week", { m1: a.m, d1: a.d, m2: b.m, d2: b.d });
  }
  if (p === "monthly") return t("stats.range.month", { y: a.y, m: a.m });
  if (p === "annually") return t("stats.range.year", { y: a.y });
  return t("stats.range.all");
}

function Controls() {
  const pick = (p: Period) => {
    period.set(p);
    base.set(current(p, now()));
    void loadStats();
  };
  const step = (by: number) => {
    base.set(shift(period(), base(), by));
    void loadStats();
  };
  return (
    <View class="flex-row items-center justify-between">
      <Seg options={PERIODS.map((value) => ({ value, label: t(`stats.period.${value}`) }))} value={period} onChange={pick} />
      <View class="flex-row items-center gap-1">
        {period() !== "overall" ? <Quiet icon="left" tip={t("stats.earlier")} onPress={() => step(-1)} /> : null}
        <Txt text={label()} size={15} weight={600} />
        {period() !== "overall" ? (base() < current(period(), now()) ? <Quiet icon="right" tip={t("stats.later")} onPress={() => step(1)} /> : <View style={{ width: 32 }} />) : null}
      </View>
    </View>
  );
}

function Figures(props: { s: Stats }) {
  const s = props.s;
  const total = timeParts(s.total);
  const avg = timeParts(s.days ? s.total / s.days : 0);
  return (
    <View class="flex-row flex-wrap gap-3">
      <Figure value={total.value} unit={total.unit} label={t("stats.total")} />
      <Figure value={String(s.days)} unit={t("unit.days")} label={t("stats.days")} />
      <Figure value={avg.value} unit={avg.unit} label={t("stats.average")} />
      <Figure value={String(s.read)} unit={t("unit.books")} label={t("stats.read")} />
      <Figure value={String(s.finished)} unit={t("unit.books")} label={t("stats.finished")} />
      <Figure value={String(s.notes)} unit={t("unit.notes")} label={t("stats.notes")} />
    </View>
  );
}

const axisText = { fontSize: 11, lineHeight: 14 };

function TimeChart(props: { s: Stats }) {
  const s = props.s;
  const rows = bars(s, {
    weekday: (i) => t(`weekday.${WEEKDAYS[i]}`),
    day: (d) => String(d),
    month: (m) => t("stats.monthShort", { m }),
    year: (y) => String(y),
  }).map((b) => ({ label: b.label, minutes: Math.round(b.seconds / 60) }));
  if (!rows.length) return null;
  const every = rows.length > 16 ? 5 : 1;
  const hovered = signal<number | null>(null);
  return (
    <Section title={t(`stats.chart.${s.period}`)} note={t("stats.inMinutes")}>
      <View class="flex-row items-baseline gap-2" style={{ height: 20 }}>
        {hovered() !== null ? (
          <>
            <Txt text={rows[hovered()!].label} size={12} tone="muted" />
            <Txt text={timeText(rows[hovered()!].minutes * 60)} size={12} weight={600} />
          </>
        ) : null}
      </View>
      <Plot
        data={rows}
        xScale={{ type: "band", paddingInner: 0.3, paddingOuter: 0.15, maxBandWidth: 40 }}
        accessibilityLabel={t(`stats.chart.${s.period}`)}
        appearGeneration={`${s.period}:${s.base}`}
        motion={{ appear: { duration: 500, easing: "easeOut" }, pointer: { stiffness: 320, damping: 32 } }}
        onHoverChange={({ index }) => hovered.set(index)}
        style={{ height: 200, marginBottom: 22, marginRight: 30 }}
      >
        <PlotBar value="minutes" cornerRadii={{ topLeft: 3, topRight: 3 }} inactiveOpacity={0.45} class="fill-primary" />
        <PlotAxis placement="right" ticks={4} labelClass="text-faint-foreground" labelStyle={{ ...axisText, width: 30, paddingLeft: 6 }} />
        <PlotAxis
          tickValues={rows.map((_, i) => i).filter((i) => i % every === 0)}
          format={(i) => rows[i]?.label ?? ""}
          labelClass="text-faint-foreground"
          labelStyle={{ ...axisText, paddingTop: 8 }}
        />
      </Plot>
    </Section>
  );
}

function Heatmap(props: { s: Stats }) {
  const s = props.s;
  if (s.period !== "annually" || !Object.keys(s.daily).length) return null;
  // The year's days in order, Monday first, each in its week's column.
  const year = ymd(s.base).y;
  let n = 0;
  const rows: { week: string; day: string; seconds: number; tip: string }[] = [];
  heat(s, (start, sec) => {
    const d = ymd(start);
    return sec ? t("stats.dayTip", { m: d.m, d: d.d, time: timeText(sec) }) : t("stats.dayNone", { m: d.m, d: d.d });
  }).forEach((w, i) =>
    w.shades.forEach((sh, j) => {
      if (sh < 0) return;
      const start = new Date(year, 0, 1 + n++).getTime() / 1000;
      rows.push({ week: String(i), day: t(`weekday.${WEEKDAYS[j]}`), seconds: s.daily[String(start)] ?? 0, tip: w.tips[j] });
    }));
  const weeks = [...new Set(rows.map((r) => r.week))];
  const hovered = signal<number | null>(null);
  return (
    <Section title={t("stats.heatmap")} note={hovered() !== null ? rows[hovered()!].tip : ""}>
      <Plot
        data={rows}
        xScale={{ type: "band", domain: weeks, paddingInner: 0.18 }}
        yScale={{ type: "band", domain: WEEKDAYS.map((w) => t(`weekday.${w}`)), paddingInner: 0.18 }}
        colorScale={{ type: "sequential", domain: [0, Math.max(1, ...rows.map((r) => r.seconds))], range: [color("muted")(), color("primary")()] }}
        accessibilityLabel={t("stats.heatmap")}
        onHoverChange={({ index }) => hovered.set(index)}
        style={{ height: 7 * 15, marginLeft: 34 }}
      >
        <Cell x="week" y="day" value="seconds" cornerRadii={2} inactiveOpacity={0.55} />
        <PlotAxis placement="left" tickValues={[0, 2, 4]} labelClass="text-faint-foreground" labelStyle={{ ...axisText, width: 34, paddingRight: 6, textAlign: "right" }} />
      </Plot>
    </Section>
  );
}

function Habits(props: { s: Stats }) {
  const s = props.s;
  const kinds = s.categories.slice(0, 8).map((c) => ({ ...c, minutes: Math.round(c.seconds / 60) }));
  const hours = s.hours.some((h) => h > 0) ? s.hours.map((v, h) => ({ hour: String(h), minutes: Math.round(v / 60) })) : [];
  if (!kinds.length && !hours.length) return null;
  const total = kinds.reduce((n, c) => n + c.minutes, 0) || 1;
  return (
    <View class="flex-row gap-3 flex-wrap">
      {kinds.length ? (
        <View class="flex-1" style={{ minWidth: 300 }}>
          <Section title={t("stats.categories")}>
            <View class="flex-row items-center gap-5">
              <Plot data={kinds} accessibilityLabel={t("stats.categories")} style={{ width: 150, height: 150 }}>
                <Pie value="minutes" innerRadius="60%" outerRadius={70} padAngle={0.03} sliceClass={(_, i) => SHADES[i % SHADES.length]} hoverLift={4} hoverDim={0.5} />
              </Plot>
              <View class="flex-1 gap-1.5">
                {kinds.map((c, i) => (
                  <View class="flex-row items-center gap-2">
                    <View class={KEYS[i % KEYS.length]} style={{ width: 8, height: 8, borderRadius: 2 }} />
                    <View class="flex-1"><Txt text={c.title} size={12} lines={1} /></View>
                    <Txt text={`${Math.round((c.minutes / total) * 100)}%`} size={12} tone="muted" />
                  </View>
                ))}
              </View>
            </View>
          </Section>
        </View>
      ) : null}
      {hours.length ? (
        <View class="flex-1" style={{ minWidth: 300 }}>
          <Section title={t("stats.hours")} note={t("stats.inMinutes")}>
            <Plot data={hours} xScale={{ type: "band", paddingInner: 0.25 }} accessibilityLabel={t("stats.hours")} style={{ height: 150, marginBottom: 22 }}>
              <PlotBar value="minutes" cornerRadii={{ topLeft: 2, topRight: 2 }} inactiveOpacity={0.45} class="fill-primary" />
              <PlotAxis tickValues={[0, 6, 12, 18, 23]} format={(i) => `${i}`} labelClass="text-faint-foreground" labelStyle={{ ...axisText, paddingTop: 8 }} />
            </Plot>
          </Section>
        </View>
      ) : null}
    </View>
  );
}

function Longest(props: { s: Stats }) {
  const list = props.s.longest.slice(0, 12);
  if (!list.length) return null;
  return (
    <Section title={t("stats.longest")}>
      <View class="flex-row flex-wrap" style={{ columnGap: 18, rowGap: 16 }}>
        {list.map((b) => (
          <View role="button" class="gap-1.5" style={{ width: 96 }} onPress={() => openBook(b.bookId)}>
            <Cover src={b.cover} title={b.title} width={96} height={138} round={5} shadow="md" />
            <Txt text={short(b.title, 9)} size={12} weight={500} lines={1} />
            <Txt text={timeText(b.seconds)} size={11} tone="faint" />
          </View>
        ))}
      </View>
    </Section>
  );
}

function Medals(props: { s: Stats }) {
  const s = props.s;
  if (!s.words.length && !s.medals.length) return null;
  return (
    <Section title={t("stats.medals")}>
      {s.words.length ? (
        <View class="flex-row gap-2 flex-wrap">
          {s.words.map((w) => (
            <View class="px-2.5 py-1 bg-muted" style={{ borderRadius: pill() }}><Txt text={w} size={12} /></View>
          ))}
        </View>
      ) : null}
      {s.medals.map((m) => (
        <View class="flex-row items-center gap-2.5">
          <View class="px-2 py-0.5 border border-border" style={{ borderRadius: pill() }}><Txt text={m.title} size={11} weight={500} /></View>
          <Txt text={m.text} size={12} tone="muted" />
        </View>
      ))}
    </Section>
  );
}

export function StatsPage() {
  return (
    <View class="gap-4" style={{ maxWidth: 960 }}>
      <Controls />
      {(() => {
        const x = shown();
        if (x?.error) return <Nothing title={t("shelf.failed")} text={x.error} />;
        const s = x?.stats;
        if (!s) return <View class="bg-muted" style={{ height: 160, borderRadius: radius(12) }} />;
        return (
          <View class="gap-4">
            <Figures s={s} />
            {s.total === 0 && !s.longest.length ? <Nothing title={t("stats.none")} /> : null}
            <TimeChart s={s} />
            <Heatmap s={s} />
            <Habits s={s} />
            <Longest s={s} />
            <Medals s={s} />
          </View>
        );
      })()}
    </View>
  );
}
