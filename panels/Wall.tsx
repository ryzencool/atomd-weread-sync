/** @jsxImportSource nsh */
// 书墙: the books finished, by the year they were finished — standing on
// shelves, or a year's ten read longest, ranked.
import { signal, View } from "nsh";
import { t } from "atomd";
import { byYear, short, topTen, type Entry } from "../src/shelf";
import { Cover, Nothing, Seg, Txt } from "./parts";
import { Standing } from "./Shelf";
import { openBook, shelf, timeText } from "./state";

const year = signal<string>("all");
const look = signal<"shelf" | "top">("shelf");

const month = (e: Entry) => (e.finishedAt ? t("wall.finishedIn", { m: new Date(e.finishedAt * 1000).getMonth() + 1 }) : "");
const yearName = (y: number) => (y ? String(y) : t("wall.earlier"));

function Ranked(props: { books: Entry[] }) {
  return (
    <View>
      {topTen(props.books).map((e, i) => (
        <View role="button" class="flex-row items-center gap-4 py-3 border-b border-border hover:bg-accent" onPress={() => openBook(e.bookId)}>
          <View class="items-center" style={{ width: 40 }}>
            <Txt text={i + 1} size={28} weight={800} tone="faint" serif />
          </View>
          <Cover src={e.cover} title={e.title} width={48} height={68} round={3} shadow="sm" />
          <View class="flex-1 gap-1">
            <Txt text={short(e.title, 30)} size={15} weight={600} lines={1} />
            <Txt text={short(e.author, 24)} size={12} tone="muted" lines={1} />
          </View>
          <View class="items-end gap-1">
            <Txt text={e.seconds ? timeText(e.seconds) : ""} size={12} />
            <Txt text={month(e)} size={11} tone="faint" />
          </View>
        </View>
      ))}
    </View>
  );
}

export function WallPage() {
  return (
    <>
      {(() => {
        const all = shelf().entries;
        if (!all) return <Nothing title={t("shelf.loading")} />;
        const groups = byYear(all);
        if (!groups.length) return <Nothing title={t("wall.none")} text={t("wall.noneHelp")} />;
        const y = year();
        const shown = y === "all" ? groups : groups.filter((g) => String(g.year) === y);
        const total = shown.reduce((n, g) => n + g.books.length, 0);
        const years = groups.filter((g) => g.year).map((g) => String(g.year));
        return (
          <View class="gap-6">
            <View class="flex-row items-center justify-between gap-3 flex-wrap">
              <View class="flex-row items-baseline gap-1.5">
                <Txt text={t("wall.finished")} tone="muted" />
                <Txt text={total} size={20} weight={700} />
                <Txt text={t("unit.books")} tone="muted" />
              </View>
              <View class="flex-row items-center gap-2">
                {years.length > 1 ? (
                  <Seg options={[{ value: "all", label: t("wall.allYears") }, ...years.slice(0, 6).map((value) => ({ value, label: value }))]} value={year} onChange={(v) => year.set(v)} />
                ) : null}
                <Seg options={(["shelf", "top"] as const).map((value) => ({ value, label: t(`wall.look.${value}`) }))} value={look} onChange={(v) => look.set(v)} />
              </View>
            </View>
            {look() === "top" ? (
              <View class="gap-2" style={{ maxWidth: 720 }}>
                <Txt text={t("wall.topTitle", { year: y === "all" ? t("wall.allYears") : yearName(Number(y)) })} size={22} weight={700} serif />
                <Ranked books={shown.flatMap((g) => g.books)} />
              </View>
            ) : (
              shown.map((g) => (
                <View class="gap-2.5">
                  <View class="flex-row items-baseline gap-2">
                    <Txt text={yearName(g.year)} size={22} weight={700} serif />
                    <Txt text={t("wall.count", { count: g.books.length })} size={12} tone="faint" />
                  </View>
                  <View class="flex-row flex-wrap">{g.books.map((e) => <Standing e={e} under={month(e)} />)}</View>
                </View>
              ))
            )}
          </View>
        );
      })()}
    </>
  );
}
