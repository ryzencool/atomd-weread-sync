/** @jsxImportSource nsh */
// WeRead in a tab: 今日, the shelf, statistics and the wall of books
// finished, under a bar of the pages that stays while the page scrolls.
// The plugin (App.tsx) fetches from WeRead and keeps what it fetched; the
// panel asks it, and reads the shelf again when the plugin says it changed.
import { mount, Scroll, View } from "nsh";
import { t } from "atomd";
import { radius } from "atomd/panel";
import { Icon } from "./Icon";
import { Quiet, Txt, color } from "./parts";
import { BookPage, loadDetail, ShelfPage } from "./Shelf";
import { loadStats, StatsPage } from "./Stats";
import { loadToday, TodayPage } from "./Today";
import { WallPage } from "./Wall";
import { bg, book, page, PAGES, shelf, start, syncNow, syncing, turn, type Page } from "./state";

const ICONS = { today: "today", shelf: "shelf", stats: "stats", wall: "wall" } as const;

/** Loads what a page shows, when it opens. */
function enter(p: Page) {
  if (p === "today") void loadToday();
  if (p === "stats") void loadStats();
}

function refresh() {
  const id = book();
  if (id) return void loadDetail(id, true);
  if (page() === "today") return void loadToday(true);
  if (page() === "stats") return void loadStats(true);
  void bg.refresh();
}

function Tabs() {
  return (
    <View class="flex-row items-center justify-between px-6 border-b border-border bg-background" style={{ height: 46 }}>
      <View class="flex-row items-stretch h-full" style={{ gap: 22 }}>
        {PAGES.map((p) => {
          const on = () => page() === p && !book();
          return (
            <View
              role="tab"
              accessibilityState={{ selected: on() }}
              class="flex-row items-center gap-1.5"
              onPress={() => {
                turn(p);
                enter(p);
              }}
            >
              <Icon name={ICONS[p]} size={15} color={on() ? color("primary-text") : color("muted-foreground")} />
              <Txt text={t(`nav.${p}`)} size={14} weight={on() ? 600 : 400} tone={on() ? "fg" : "muted"} />
              {on() ? <View class="absolute left-0 right-0 bg-primary" style={{ bottom: -1, height: 2, borderRadius: radius(1) }} /> : null}
            </View>
          );
        })}
      </View>
      <View class="flex-row items-center gap-0.5">
        <Quiet icon="refresh" tip={t("shelf.refresh")} busy={() => shelf().busy} onPress={refresh} />
        <Quiet icon="download" tip={t("command.sync")} busy={syncing} onPress={() => void syncNow()} />
      </View>
    </View>
  );
}

function Body() {
  return (
    <>
      {(() => {
        const id = book();
        if (id) return <BookPage id={id} />;
        const p = page();
        if (p === "today") return <TodayPage />;
        if (p === "stats") return <StatsPage />;
        if (p === "wall") return <WallPage />;
        return <ShelfPage />;
      })()}
    </>
  );
}

function App() {
  return (
    <View class="flex-1 bg-background">
      <Tabs />
      <Scroll class="flex-1">
        <View class="px-6 pt-5 pb-10">
          <Body />
        </View>
      </Scroll>
    </View>
  );
}

start();
enter(page());
mount(App);
