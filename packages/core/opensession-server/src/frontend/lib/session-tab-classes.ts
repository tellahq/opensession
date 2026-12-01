import type { DotTone } from "../ui/status";
import { MOBILE_CONTROL_GLASS_EFFECTS } from "./app-header-classes";

/**
 * The session tab strip's vocabulary, as finished utility classes. This used
 * to be the `session-tab*` family in legacy.css.
 *
 * Two things shape everything here.
 *
 * 1. Desktop keeps quiet labels separated by short rules. On the phone PWA,
 *    every tab uses the same glass capsule as the top bar, while the active tab
 *    keeps a stronger filled surface.
 *
 * 2. Each tab state carries its whole colour set. A colored tab does not layer
 *    a fill over the plain tab's fill; `tabClass` returns exactly one background
 *    per state. The states stay resolved in JS because the old cascade picked a
 *    winner by rule order, and a stack of utilities cannot reproduce that
 *    reliably.
 *
 * A few class names survive on the markup as bare hooks with no styling of
 * their own, because things OUTSIDE this file name them:
 *
 *   · `session-tabs`: app-shell-classes.ts suppresses the top bar's scroll
 *     divider while the strip overlaps that edge, and SessionSplit sizes the
 *     bar with `[&>.session-tabs]:shrink-0`;
 *   · `session-tab-view` / `session-tab-reorder`: `.app:has(.session-tab-view)
 *     .app-header-overlay` and `.detail-pane:has(.session-tab-reorder ~
 *     .session-tab-reorder)` set the phone header's fill and
 *     `--strip-clearance` on elements that belong to other components.
 *
 * The dots used to be a third pair of hooks, for base.css's reduced-motion
 * exception list; they now carry that exception themselves — see `tabDotClass`.
 */

/** Tabs are round pills on desktop and phone alike. */
const TAB_CORNERS = "rounded-full";

/* ── The strip ──────────────────────────────────────────────────────────── */

/**
 * Finds a tab strip, whichever way it is drawn. SessionTabs puts
 * `data-tab-strip` on every strip's root, and the drag hit tests (split a
 * pane, drop on the side panel) measure from it. `session-tabs` cannot do
 * this job: it is a styling hook the attached strip deliberately lacks.
 */
export const TAB_STRIP_SELECTOR = "[data-tab-strip]";

/**
 * The bar itself. `group/strip` reveals history, which stays quiet until the
 * strip is pointed at. The new-tab + remains visible whenever the strip exists.
 *
 * The old rule painted a `linear-gradient(var(--topbar-bg), var(--bg))` here,
 * but BOTH breakpoints set `background: var(--bg)` over it, so the gradient
 * never reached a screen; the same is true of its 6px/8px padding. Neither is
 * carried over.
 */
export const TAB_STRIP =
  "session-tabs group/strip relative flex min-w-0 shrink-0 items-center gap-0.5 px-2 " +
  "desktop:bg-surface phone:bg-transparent " +
  "phone:pointer-events-none phone:*:pointer-events-auto " +
  // Every desktop tab bar has one closing hairline. A pseudo-element avoids
  // changing its height. Phones stay borderless so fixed chrome never becomes
  // a grey rule across the screen.
  "desktop:after:pointer-events-none desktop:after:absolute desktop:after:inset-x-0 " +
  "desktop:after:bottom-0 desktop:after:h-px desktop:after:bg-divider desktop:after:content-[''] " +
  // Desktop: a compact band. The active tab's own surface supplies the
  // selection boundary, so the line closes the bar rather than underlining it.
  //
  // The non-split bar takes its 12px header overlap at the call site. The
  // session header above is a fixed 48px row whose title is centred in it, and
  // the tab labels are centred in this 40px band, so the two words sit far
  // apart while neither box looks generous. Neither row can be trimmed on its
  // own because the header's height lines it up with the sidebar's brand row.
  // The strip closes the distance by climbing into the header's slack. Split
  // bars start at the top of an overflow-clipped column, so their full box stays
  // in flow instead of losing its top edge outside that column.
  "desktop:h-10 desktop:py-0 " +
  // When overflowing tabs pass under the pinned +, pointing at the control
  // softens enough of the edge to reach the adjacent label. TAB_SCROLL gates
  // the mask itself on data-overflow, so tabs that fit never fade.
  "desktop:[&:has([data-tab-new]:hover)]:[--tabs-control-fade-end:64px] " +
  // Phone: pulled out of flow and pinned flush under the header's bottom edge,
  // so it reads as fixed chrome rather than a strip the transcript scrolls by.
  // The header's scroll-edge blur continues behind these glass controls.
  "phone:absolute phone:inset-x-0 phone:top-[var(--pane-header-h)] phone:z-6 " +
  "phone:m-0 phone:py-0.5 " +
  // A lone session with no view tabs has nothing to switch between, so the
  // strip is pure chrome on a phone — every tab is a .session-tab-reorder
  // wrapper, so "2+ sessions" reads as two adjacent wrappers.
  "phone:[&:not(:has(.session-tab-view)):not(:has(.session-tab-reorder~.session-tab-reorder))]:hidden";

/**
 * The scrolling half of the strip. Its edge fades are driven by a CSS scroll
 * timeline — no scroll listeners, no re-renders — and are gated on the
 * `data-overflow` attribute the component writes, because a timeline that goes
 * INACTIVE holds its last value instead of reverting.
 */
export const TAB_SCROLL =
  // `flex-[1_1_auto]`, not `flex-1`: Tailwind's shorthand is `1 1 0%`, and a
  // zero basis sizes the scroll from nothing rather than from its tabs.
  // Only split strips become size containers: inline-size containment on the
  // intrinsic-width desktop strip would erase the tabs from its flex basis and
  // collapse the whole scroller. A split instead fills its available width so
  // TAB_BASE can safely use that definite query size.
  "flex min-w-0 flex-[1_1_auto] items-center gap-0.5 overflow-x-auto overscroll-x-contain " +
  "data-[split]:[container-type:inline-size] data-[split]:desktop:flex-[1_1_auto] " +
  "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden " +
  // Hug the content on desktop so the pinned "+" sits right after the last tab
  // rather than being pushed to the far right. The group keeps its intrinsic
  // height so the selected tab floats vertically inside the 40px band.
  "desktop:flex-[0_1_auto] " +
  "supports-[animation-timeline:scroll()]:[animation:session-tabs-fade-start_1ms_both,session-tabs-fade-end_1ms_both] " +
  "supports-[animation-timeline:scroll()]:[animation-timeline:scroll(self_inline),scroll(self_inline)] " +
  "supports-[animation-timeline:scroll()]:[animation-range:0_24px,calc(100%_-_24px)_100%] " +
  "supports-[animation-timeline:scroll()]:data-[overflow]:[mask-image:linear-gradient(to_right,transparent_0,#000_var(--tabs-fade-start),#000_calc(100%_-_max(var(--tabs-fade-end),var(--tabs-control-fade-end,0px))),transparent_100%)]";

/**
 * The new layout's strip (`layout.attached`). It sits in the grey window row
 * rather than in a band of its own, so it paints no fill and no closing rule:
 * the row has both. Tabs start `--tab-top` under the window's top edge and
 * their labels sit on the row's line, where the traffic lights and the row's
 * icons sit; the active tab carries on to the row's bottom edge, where it
 * meets the sheet. That line is the row's middle, or `--row-drop` below it in
 * a desktop shell that cannot move its lights (NEW_LAYOUT_PANE_ROW): 18px
 * down a 38px row with the tab at 3px, or 24px down a 44px one with the tab
 * at 5px.
 *
 * No `session-tabs` hook: that name tells the top bar a strip overlaps its
 * lower edge, and this one is beside the bar, not under it.
 */
export const TAB_STRIP_ATTACHED =
  "group/strip relative flex min-w-0 flex-1 items-stretch gap-0.5 " +
  "[--tab-top:calc(3px+var(--row-drop,0px)/2)] pt-[var(--tab-top)]";

/** Added to TAB_SCROLL: full height so a tab can reach the row's bottom edge,
 *  and above the panel's outline (WORKSPACE_SHELL, z 30) so the active tab
 *  covers it. The scroll masks itself when it overflows, which makes it a
 *  stacking context of its own, so the lift has to be here and not on the
 *  tab. The room at the end, as wide as the tab's corner, holds the last tab's
 *  flare, which the scroll would otherwise clip. There is none at the start:
 *  the first tab stands on the panel's left edge (see the flares below). With
 *  the sidebar collapsed the strip starts further in, past the re-open
 *  control, and the first tab gets its flare and the room for it back. A
 *  split's right strip never does: it always stands on the divider. */
export const TAB_SCROLL_ATTACHED =
  "relative z-tab-strip items-stretch pr-(--radius-tab) [.app-body.sidebar-collapsed_[data-tab-strip]:not([data-trailing-strip])>&]:pl-(--radius-tab)";

/** The "+" and history controls after the tabs: lifted off the row's bottom
 *  by the same inset, so they centre on the row's middle line with the tab
 *  labels rather than on the strip below the inset. */
export const TAB_CONTROL_ATTACHED =
  "mb-[calc(var(--tab-top)-var(--row-drop,0px))]";

export const TAB_GROUP_ATTACHED =
  "relative inline-flex flex-none items-stretch gap-0.5";

/**
 * Where the active tab meets the sheet, its border does not land on the row's
 * hairline square: it curves outward and becomes that hairline, so the tab
 * and the sheet under it read as one outlined shape.
 *
 * Each flare is a box at the tab's foot, just outside it, as wide and tall as
 * the tab's corner (`--radius-tab`), rounded up to whole pixels: a fractional
 * edge would let the clipped shadow below bleed a faint line along it. The box
 * is the curve's inside: it is transparent, so the row shows through, and its
 * one rounded corner, the one that faces the tab, is the curve. That corner's
 * two borders are the hairline, and a spread shadow the size of the box fills
 * the wedge outside it with the tab's fill (`--tab-fill`); `clip-path:
 * inset(0)` keeps the shadow inside the box. The box overlaps the tab's own
 * border by that border's one pixel and sits above it, so the straight edge
 * turns into the curve without a step. The clip also drops the box's outer
 * pixel column: a tab whose label is not a whole number of pixels wide puts
 * the next tab's flares on a fractional x, and the antialiased edge of the
 * shadow there showed as a pale vertical hairline. That column only holds the
 * end of the bottom stroke, which the outline under it repeats. All the strokes use the row's opaque
 * `--tab-edge` (PANE_TOP_ROW), since they overlap at both ends.
 *
 * One outline, one curve: the flare's corner and the tab's top corners are
 * the same radius in the same shape (`--cs`, the app's continuous squircle
 * where the browser draws one), like the panel's corners under them.
 *
 * Every class here is spelled out in full. Tailwind reads this file as text,
 * so a class assembled from a constant is never generated.
 *
 * They belong to this wrapper, not to the tab. A tab can clip itself (an
 * empty tab does, for its opening morph), and a flare is outside its box.
 * The wrapper is the same size and never clips.
 *
 * The first tab has no flare on its left. It stands on the panel's left
 * edge, so its side is that edge carried straight up, and the panel gives up
 * its own corner under it (`--panel-tl`, WORKSPACE_SHELL). A split's right
 * strip (`data-trailing-strip`) does the same on the divider, the right
 * page's left edge, with the sidebar collapsed or not.
 */
export const TAB_ITEM_ATTACHED_FLARES =
  "[--tab-fill:var(--bg)] data-[colored]:[--tab-fill:color-mix(in_srgb,var(--tab-color)_14%,var(--bg))] " +
  "before:pointer-events-none before:absolute before:bottom-0 before:right-full before:translate-x-px before:z-1 before:hidden before:size-[round(up,var(--radius-tab),1px)] before:content-[''] " +
  "before:rounded-br-tab before:[corner-shape:var(--cs)] before:border-r before:border-b before:border-[color:var(--tab-edge,var(--divider))] " +
  "before:[box-shadow:0_0_0_var(--radius-tab)_var(--tab-fill)] before:[clip-path:inset(0_0_0_1px)] " +
  "after:pointer-events-none after:absolute after:bottom-0 after:left-full after:-translate-x-px after:z-1 after:hidden after:size-[round(up,var(--radius-tab),1px)] after:content-[''] " +
  "after:rounded-bl-tab after:[corner-shape:var(--cs)] after:border-l after:border-b after:border-[color:var(--tab-edge,var(--divider))] " +
  "after:[box-shadow:0_0_0_var(--radius-tab)_var(--tab-fill)] after:[clip-path:inset(0_1px_0_0)] " +
  "[&:has(>[aria-selected=true])]:before:block [&:has(>[aria-selected=true])]:after:block " +
  "[.app-body:not(.sidebar-collapsed)_&]:first:before:hidden! [[data-trailing-strip]_&]:first:before:hidden!";

export const TAB_ITEM_ATTACHED = `session-tab-reorder relative inline-flex shrink-0 items-stretch ${TAB_ITEM_ATTACHED_FLARES}`;

export const TAB_ITEM_ATTACHED_DRAGGING =
  "cursor-grabbing rounded-t-tab bg-panel smooth-shadow-ring-sm";

/**
 * The drag-to-reorder group wraps EVERY tab — sessions and view panes alike —
 * so a pane can be dragged in among the sessions. `flex-none` is load-bearing:
 * the tabs inside never shrink, so a group allowed to shrink would collapse
 * below its content and the last tab would paint over whatever the scroll laid
 * out after the shrunken box. Sizing to content pushes the overflow out to the
 * scroll, which is the thing that scrolls.
 */
export const TAB_GROUP = "relative inline-flex flex-none items-center gap-0.5";

/** Each tab's Reorder.Item wrapper. `relative` lets whileDrag's z-index lift
 *  the dragged tab over its siblings. Desktop uses a short rule between quiet
 *  inactive tabs. Phone capsules separate themselves. */
export const TAB_ITEM =
  "session-tab-reorder relative inline-flex shrink-0 items-center " +
  "after:pointer-events-none after:absolute after:top-1/2 " +
  "after:-right-0.5 after:h-3 after:w-px after:-translate-y-1/2 " +
  "after:bg-divider after:content-[''] last:after:hidden phone:after:hidden " +
  // The active surface supplies both edges. Hide the trailing divider when
  // either this item or its next sibling is active.
  "[&:has(>[aria-selected=true])]:after:hidden data-[next-active]:after:hidden";

/** Picked up: an inactive desktop tab has no surface of its own and would smear
 *  over every label it passes. It lifts into an opaque chip while dragging. */
export const TAB_ITEM_DRAGGING = `${TAB_CORNERS} cursor-grabbing bg-panel smooth-shadow-ring-sm`;

/**
 * Where the dragged tab will land. Reorder already opens the gap live, but an
 * empty hole between two bare labels reads as nothing, so this paints a thin
 * insertion rule at the slot's leading edge — a caret, not a second chip
 * competing with the tab in hand. Above the dragged chip on purpose: the chip
 * follows the pointer while the slot snaps to whole positions, so a caret
 * painted underneath would vanish exactly when the order changes.
 */
export const TAB_DROP_SLOT =
  "pointer-events-none absolute inset-y-2 z-5 " +
  "[animation:tab-drop-slot-in_var(--dur-micro)_var(--ease)] [transition:left_var(--dur)_var(--ease)] " +
  "motion-reduce:animate-none motion-reduce:transition-none " +
  "after:absolute after:inset-y-0 after:left-0 after:w-0.5 after:rounded-xs after:bg-accent after:content-['']";

/** Trailing controls pinned after the scroll on desktop. */
export const TAB_ACTIONS = "ml-auto flex flex-none items-center gap-0.5";

/* ── A tab ──────────────────────────────────────────────────────────────── */

/**
 * Everything a tab is regardless of state: box, type and the interaction
 * transition. The label was 12px, which is not a step on the type scale; it is
 * interface copy, so it snaps UP to `text-label` (13px) — which is also what
 * the phone rule already set on the title, so the two viewports now agree
 * instead of differing by a pixel.
 */
const TAB_BASE =
  "relative inline-flex max-w-[min(var(--container-tab),100cqw)] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap " +
  `${TAB_CORNERS} border-0 px-2.5 py-1.5 text-label shadow-none ` +
  "transition-[background-color,color] " +
  `phone:border phone:border-[color:var(--mobile-header-control-border)] ` +
  `phone:shadow-header-control ${MOBILE_CONTROL_GLASS_EFFECTS}`;

export type TabState = {
  active: boolean;
  waiting: boolean;
  /** A user-chosen swatch, supplied inline as `--tab-color`. */
  colored: boolean;
  /** The new layout's tab, attached to the sheet under the window row. */
  attached?: boolean;
};

/**
 * An attached tab. The active one is a piece of the sheet: its fill, a
 * hairline up both sides and over the top, and no bottom edge. The rest are
 * words on the row until they are pointed at, and then a pill floating clear
 * of the sheet, not a piece of it. Every tab carries the border, in a colour or
 * not, so selecting one moves nothing.
 */
const TAB_ATTACHED_BASE =
  "relative inline-flex max-w-tab shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap " +
  "border px-3 text-label shadow-none transition-[background-color,color] " +
  // Close sits as far in from the right edge as the label from the left.
  "[--tab-close-inset:8px]";
const TAB_ATTACHED_OUTLINE = {
  // The label centred between the tab's top and the row's line below it.
  active:
    "rounded-t-tab border-b-0 pb-[calc(var(--tab-top)-var(--row-drop,0px))]",
  // 28px, centred on the row's line with the active tab's label.
  inactive:
    "mt-[calc(var(--desktop-header-h)/2-17px)] mb-[calc(var(--desktop-header-h)/2-var(--row-drop,0px)/2-14px)] rounded-tab",
};

function attachedTabClass({ active, waiting, colored }: TabState): string {
  const ink = active || waiting ? "text-fg" : "text-dim hover:text-fg";
  const surface = colored
    ? active
      ? "border-[color:var(--tab-edge,var(--divider))] bg-[var(--tab-fill)] [--tab-fill:color-mix(in_srgb,var(--tab-color)_14%,var(--bg))]"
      : "border-transparent bg-[color:var(--tab-color)]/10 hover:bg-[color:var(--tab-color)]/16"
    : active
      ? "border-[color:var(--tab-edge,var(--divider))] bg-[var(--tab-fill)] [--tab-fill:var(--bg)]"
      : "border-transparent bg-transparent hover:bg-hover";
  const outline = active
    ? TAB_ATTACHED_OUTLINE.active
    : TAB_ATTACHED_OUTLINE.inactive;
  return `${TAB_ATTACHED_BASE} ${outline} ${ink} ${surface}`;
}

/**
 * The selected tab is the only ordinary desktop tab with a surface. Phone tabs
 * are all glass: the selected one is the bright plate, the rest a dimmer wash.
 * Custom colours stay visible as an explicit exception, on the hue's tint
 * steps: the edge step (22) while active, soft (10) while not, one step up
 * under the pointer. The tint is translucent, so on a phone it lies over the
 * glass instead of replacing it.
 */
export function tabClass(state: TabState): string {
  if (state.attached) return attachedTabClass(state);
  const { active, waiting, colored } = state;
  const ink = active || waiting ? "text-fg" : "text-dim hover:text-fg";
  const surface = colored
    ? active
      ? "bg-[color:var(--tab-color)]/22 hover:bg-[color:var(--tab-color)]/34"
      : "bg-[color:var(--tab-color)]/10 hover:bg-[color:var(--tab-color)]/16"
    : active
      ? "bg-panel hover:bg-hover phone:bg-[var(--mobile-tab-surface-selected)]"
      : "bg-transparent hover:bg-hover phone:bg-[var(--mobile-tab-surface)]";

  return `${TAB_BASE} ${ink} ${surface}`;
}

/** The label uses the close control's space while the tab is idle. Hovering
 *  reveals close over the title, with a wider fade keeping both legible. The
 *  tab's own cap (`--container-tab`) bounds it: the title is the flex item
 *  that gives way. */
const TAB_TITLE_BASE =
  "session-tab-title block min-w-0 overflow-hidden " +
  "data-[overflow]:[mask-image:linear-gradient(to_right,#000_0,#000_calc(100%_-_10px),transparent_100%)]";

export const TAB_TITLE =
  `${TAB_TITLE_BASE} ` +
  "desktop:group-hover/tab:[mask-image:linear-gradient(to_right,#000_0,#000_calc(100%_-_36px),transparent_100%)] " +
  "desktop:group-focus-within/tab:[mask-image:linear-gradient(to_right,#000_0,#000_calc(100%_-_36px),transparent_100%)]";

/** The title of a tab whose ⋯ and close sit beside it rather than over it,
 *  so hovering has nothing to fade the label for. */
export const TAB_TITLE_INLINE_CONTROLS = TAB_TITLE_BASE;

/** An icon-only view tab (Staging → a globe): drop the label's text metrics so
 *  the tab sizes to the glyph. */
export const TAB_VICON = "inline-flex items-center justify-center leading-none";

/** Unsent draft in a sibling session. The title already reserves 14px for the
 * close control, so the pencil uses that room on hover instead of sitting
 * underneath the control as it appears. */
export const TAB_DRAFT =
  "inline-flex flex-none items-center text-dim " +
  "[@media_(hover:hover)_and_(pointer:fine)]:transition-transform " +
  "[@media_(hover:hover)_and_(pointer:fine)]:group-hover/tab:-translate-x-3.5 " +
  "[@media_(hover:hover)_and_(pointer:fine)]:group-focus-within/tab:-translate-x-3.5 " +
  "motion-reduce:transition-none";

/**
 * Teammates who have THIS tab open. The sidebar answers "someone is in this
 * workspace"; a workspace is a strip of tabs, so the strip is where that
 * answers "which one".
 *
 * The faces sit in a row with a small gap rather than an overlapping pile:
 * a pile needs a gap ring painted in the surface behind it, and a tab has
 * five of those (plain, hover, active, waiting, coloured, and none of them on
 * desktop, where the tab is flat on the strip). Two faces plus a count is
 * also all a 200px tab has room for.
 */
export const TAB_FACES = "flex flex-none items-center gap-0.5";

/** One face. Small enough to read as a marker beside the label, not a
 *  participant list. */
export const TAB_FACE = "shrink-0";

/** "+2" when more people are here than the strip shows faces for. */
export const TAB_FACES_MORE = "text-meta leading-none text-dim";

/** The inline rename field (`<Input size="inline">`) gives way inside the
 *  tab's cap like the title it replaces. */
export const TAB_RENAME = "min-w-0";

/* ── Dots ───────────────────────────────────────────────────────────────── */

/*
 * A session tab's running / needs-you dot is the sidebar's `StatusDot`
 * (ui/status), so a session reads the same in the strip as in the list. A
 * view tab's dot (the PR state on Review) is a `Dot` (ui/status) in the tone
 * its pane names.
 */

/**
 * What the dot means on a Review view-tab: the PR's state, plus the conflict
 * case, which is a mergeability flag rather than a state of its own. Panes
 * name it as a Dot tone (`ViewTab.dotTone`). Same tones as lib/sidebar-hover
 * gives these states in the row hover cards.
 */
export const PR_STATE_DOT_TONE = {
  OPEN: "green",
  MERGED: "purple",
  CLOSED: "red",
  CONFLICT: "yellow",
} as const satisfies Record<string, DotTone>;

/* ── Per-tab close, and the trailing controls ───────────────────────────── */

/*
 * Every control here is a `Button`: close is `size="xs"` (a glyph nested in
 * the tab, 26px on a phone), the ⋯, the "+" and history are ghost `sm` icon
 * buttons. What stays here is where they sit and when they show, carried by
 * a slot around the Button so the Button keeps its own look.
 */

// Every variant below is spelled out in full: Tailwind compiles only the
// class names it finds in source, so a `${variant}:absolute` assembled from a
// constant never gets a rule.

/** Desktop close controls share one absolute position, so revealing one never
 * changes its width and never asks Motion to shuffle every sibling. Touch
 * keeps close in flow, always shown. */
const CLOSE_SLOT =
  "-my-0.5 -mr-1 inline-flex shrink-0 " +
  "[@media_(hover:hover)_and_(pointer:fine)]:absolute [@media_(hover:hover)_and_(pointer:fine)]:right-[var(--tab-close-inset,4px)] [@media_(hover:hover)_and_(pointer:fine)]:top-1/2 " +
  "[@media_(hover:hover)_and_(pointer:fine)]:z-1 [@media_(hover:hover)_and_(pointer:fine)]:m-0 [@media_(hover:hover)_and_(pointer:fine)]:-translate-y-1/2 [@media_(hover:hover)_and_(pointer:fine)]:transition-opacity";

// ui-audit-keep: a tab's close button shows on hover, as browser tabs do; the active tab always shows it.
const CLOSE_SLOT_HIDDEN =
  "[@media_(hover:hover)_and_(pointer:fine)]:pointer-events-none [@media_(hover:hover)_and_(pointer:fine)]:opacity-0 " +
  "[@media_(hover:hover)_and_(pointer:fine)]:group-hover/tab:pointer-events-auto [@media_(hover:hover)_and_(pointer:fine)]:group-hover/tab:opacity-100 " +
  "[@media_(hover:hover)_and_(pointer:fine)]:has-[:focus-visible]:pointer-events-auto [@media_(hover:hover)_and_(pointer:fine)]:has-[:focus-visible]:opacity-100";

/** Where a tab's close sits: over the title's end on desktop, revealed with
 *  the tab (or always, `shown`), in flow on a phone. */
export const tabCloseSlotClass = (phone: boolean, shown = false) =>
  phone
    ? "-my-0.5 -mr-1 inline-flex shrink-0"
    : `${CLOSE_SLOT} ${shown ? "" : CLOSE_SLOT_HIDDEN}`;

/**
 * The new layout's active session tab carries the session's ⋯ menu, then
 * close, both always shown and in flow after the title.
 */
/** New-layout session tabs share one width, open or not, so selecting a tab
 *  never resizes it and never slides its neighbours. The open tab's title
 *  gives up the room its ⋯ and close take. */
export const TAB_SESSION_FIXED = "w-tab max-w-none";
export const TAB_INLINE_CONTROLS =
  "-mr-1 ml-auto flex flex-none items-center gap-0.5";

/**
 * History reveals with the strip, on focus, and while its menu is open. A
 * slot around the Button, which keeps its own hover and open wash.
 */
// ui-audit-keep: a tab's close button shows on hover, as browser tabs do; the active tab always shows it.
export const TAB_HISTORY_SLOT =
  "inline-flex shrink-0 self-center " +
  "[@media_(hover:hover)_and_(pointer:fine)]:pointer-events-none [@media_(hover:hover)_and_(pointer:fine)]:opacity-0 [@media_(hover:hover)_and_(pointer:fine)]:transition-opacity " +
  "[@media_(hover:hover)_and_(pointer:fine)]:group-hover/strip:pointer-events-auto [@media_(hover:hover)_and_(pointer:fine)]:group-hover/strip:opacity-100 " +
  "[@media_(hover:hover)_and_(pointer:fine)]:has-[:focus-visible]:pointer-events-auto [@media_(hover:hover)_and_(pointer:fine)]:has-[:focus-visible]:opacity-100 " +
  "[@media_(hover:hover)_and_(pointer:fine)]:has-[[data-popup-open]]:pointer-events-auto [@media_(hover:hover)_and_(pointer:fine)]:has-[[data-popup-open]]:opacity-100";

/* ── Tab colour swatches ─────────────────────────────────────────────────────
   The row of colour chips in a tab's context menu. Each one is a ghost
   icon Button whose glyph is the chip; the colour the tab wears is the
   pressed one (`aria-pressed`), lit by the Button's own wash. The chip
   carries its colour as an inline style (the palette is data, see
   lib/tab-colors).

   `rounded-full` is right on these: a chip is a true circle rather than one
   of the app's squircles. The hairline stays the untokenized 15% white it
   has always been: it reads as a highlight on a saturated chip, not as a
   chrome border. */
export const TAB_SWATCH =
  "size-5 rounded-full border border-[rgba(255,255,255,0.15)]";

/** The "no colour" chip: an empty ring with a diagonal strike. */
export const TAB_SWATCH_NONE =
  "relative bg-active after:absolute after:inset-1 after:rotate-45 after:border-t " +
  "after:border-t-faint after:content-['']";
