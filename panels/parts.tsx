/** @jsxImportSource nsh */
// Pieces the pages share: words in atomd's sizes, a choice of a few, a
// cover, a big number with its name, a section.
import { Image, Text as NshText, token, View } from "nsh";
import type { JSX } from "nsh/jsx-runtime";
import { pill, radius, uiText } from "atomd/panel";
import { Icon, type IconName } from "./Icon";

type Kids = JSX.Element | JSX.Element[] | string | number | null | undefined | false;

export const color = (name: string) => () => String((token as (n: string) => unknown)(name));

/** Words: a size in points of atomd's UI scale, a tone, a weight. */
export function Txt(props: {
  text: string | number; size?: number; tone?: "fg" | "muted" | "faint" | "accent"; weight?: 400 | 500 | 600 | 700 | 800;
  lines?: number; leading?: number; serif?: boolean; center?: boolean; class?: string;
}) {
  const TONES = { fg: "text-foreground", muted: "text-muted-foreground", faint: "text-faint-foreground", accent: "text-primary-text" };
  return (
    <NshText
      class={`${TONES[props.tone ?? "fg"]} ${props.center ? "text-center" : ""} ${props.class ?? ""}`}
      style={{
        fontSize: uiText(props.size ?? 13), lineHeight: uiText((props.size ?? 13) * (props.leading ?? 1.45)),
        fontWeight: String(props.weight ?? 400) as "400",
        ...(props.lines ? { numberOfLines: props.lines } : {}),
        // A quote and the wall's years are set in a serif, on purpose.
        ...(props.serif ? { fontFamily: "'Songti SC', 'Noto Serif CJK SC', Georgia, serif" } : {}), // atomd-allow-font
      }}
    >
      {props.text}
    </NshText>
  );
}

/** A choice of a few, side by side, the one picked raised. */
export function Seg<V extends string>(props: { options: { value: V; label: string }[]; value: () => V; onChange: (v: V) => void }) {
  return (
    <View class="flex-row bg-muted p-0.5" style={{ borderRadius: radius(8), gap: 2 }}>
      {props.options.map((o) => (
        <View
          role="button"
          class={`px-2.5 py-1 ${props.value() === o.value ? "bg-background shadow-sm" : "hover:bg-accent"}`}
          style={{ borderRadius: radius(6) }}
          onPress={() => props.onChange(o.value)}
        >
          <Txt text={o.label} size={12} tone={props.value() === o.value ? "fg" : "muted"} weight={props.value() === o.value ? 500 : 400} />
        </View>
      ))}
    </View>
  );
}

/** A quiet button: an icon, and words when given. */
export function Quiet(props: { icon: IconName; label?: string; tip?: string; onPress: () => void; busy?: () => boolean }) {
  return (
    <View
      role="button"
      accessibilityLabel={props.tip ?? props.label}
      tooltip={props.tip}
      class={`flex-row items-center gap-1.5 h-8 hover:bg-accent active:bg-muted ${props.label ? "px-2.5" : "w-8 justify-center"}`}
      style={{ borderRadius: radius(8), opacity: props.busy?.() ? 0.45 : 1 }}
      onPress={() => !props.busy?.() && props.onPress()}
    >
      <Icon name={props.icon} size={15} color={color("muted-foreground")} />
      {props.label ? <Txt text={props.label} size={13} /> : null}
    </View>
  );
}

/** A book's cover: the picture over a tinted card with the title, so a
 * cover still loading (or none) reads as the book; a hairline edge keeps
 * a white cover off a white page. */
export function Cover(props: { src: string; title: string; width: number; height: number; round?: number; shadow?: "sm" | "md" | "lg" }) {
  const r = radius(props.round ?? 4);
  const shadow = { sm: "shadow-sm", md: "shadow-md", lg: "shadow-lg" }[props.shadow ?? "md"];
  return (
    <View class={`bg-muted ${shadow}`} style={{ width: props.width, height: props.height, borderRadius: r }}>
      <View class="absolute inset-0 items-center justify-center p-2 overflow-hidden" style={{ borderRadius: r }}>
        <Txt text={props.title} size={11} tone="muted" center lines={4} />
      </View>
      {props.src ? (
        <Image src={props.src} class="absolute inset-0" style={{ width: props.width, height: props.height, borderRadius: r, objectFit: "cover" }} />
      ) : null}
      <View class="absolute inset-0 border border-border pointer-events-none" style={{ borderRadius: r }} />
    </View>
  );
}

/** A count on a cover: dark glass, white type, on any picture. */
export function Badge(props: { text: string }) {
  return (
    <View class="absolute top-1.5 right-1.5 px-1.5" style={{ borderRadius: pill(), backgroundColor: "rgba(0,0,0,0.66)" /* atomd-allow-color */ }}>
      <NshText style={{ fontSize: uiText(11), fontWeight: "600", color: "#ffffff" /* atomd-allow-color */ }}>{props.text}</NshText>
    </View>
  );
}

/** A thin bar of how far. */
export function Bar(props: { value: number; width?: number; height?: number }) {
  const h = props.height ?? 3;
  return (
    <View class="bg-muted overflow-hidden" style={{ height: h, borderRadius: h, ...(props.width ? { width: props.width } : { flex: 1 }) }}>
      <View class="bg-primary" style={{ height: h, width: `${Math.round(Math.max(0, Math.min(1, props.value)) * 100)}%` as `${number}%` }} />
    </View>
  );
}

/** A big number, its unit small, its name above. */
export function Figure(props: { value: string; unit: string; label: string }) {
  return (
    <View class="flex-1 gap-1.5 p-4 border border-border bg-card" style={{ borderRadius: radius(12), minWidth: 140 }}>
      <Txt text={props.label} size={12} tone="muted" />
      <View class="flex-row items-end gap-1">
        <Txt text={props.value} size={26} weight={700} leading={1.1} />
        {props.unit ? <Txt text={props.unit} size={12} tone="muted" /> : null}
      </View>
    </View>
  );
}

/** A card with a title, a note at its right, and what it holds. */
export function Section(props: { title: string; note?: string; children?: Kids }) {
  return (
    <View class="gap-3 p-4 border border-border bg-card" style={{ borderRadius: radius(14) }}>
      <View class="flex-row items-center justify-between">
        <Txt text={props.title} size={14} weight={600} />
        {props.note ? <Txt text={props.note} size={11} tone="faint" /> : null}
      </View>
      {props.children}
    </View>
  );
}

/** Nothing here: a title and a line under it. */
export function Nothing(props: { title: string; text?: string }) {
  return (
    <View class="items-center justify-center gap-1 py-16">
      <Txt text={props.title} size={14} weight={500} />
      {props.text ? <Txt text={props.text} size={12} tone="muted" center /> : null}
    </View>
  );
}
