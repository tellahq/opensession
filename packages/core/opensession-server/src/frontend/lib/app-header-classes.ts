import * as stylex from "@stylexjs/stylex";
import { classString as sx } from "../ui/sx";
import { appHeaderStyles as h } from "../ui/app-header-styles";
import { titlePillMarker } from "../ui/markers.stylex";
import { cn } from "../ui/cn";
import { color, layer, media, motion } from "../ui/tokens.stylex";
import { headerScale } from "./shell.stylex";

const phone = <T>(value: T) => ({ default: null, [media.phone]: value });

/**
 * The phone top bar — one iOS-style nav bar, and everything that rides in it.
 *
 * The bar is a single `<header>` in App.tsx that wears three different faces:
 * `display:none` on desktop (the brand and user controls live in the sidebar
 * there), a solid band in flow on ordinary pushed routes, and a fixed
 * transparent overlay on the routes that scroll under it (home, Feed, and a
 * session). The faces are one element, so they migrate together: splitting
 * them would leave the overlay's `position:fixed` fighting the band's
 * `height` across two stylesheets.
 *
 * Two class names survive as bare hooks, carrying no styling of their own:
 *
 * - `app-header-overlay` — the only marker of "the bar is floating over this
 *   route". Two other modules read it from outside this tree:
 *   `lib/app-shell-classes.ts` zeroes `--pane-header-h` with
 *   `.app:not(:has(.app-header-overlay))`, and `lib/session-tab-classes.ts`
 *   offsets the docked tab strip with `.app:has(.app-header-overlay)`. Drop
 *   the name and the transcript's top inset and the tab strip both break, in
 *   opposite directions.
 * - `app-header-actions` — `lib/session-viewer-classes.ts` flattens the
 *   session header into the bar through `[.app-header-actions_&]` when
 *   SessionViewer portals it in here.
 *
 * Everything below is `phone:`-scoped wherever the rule it replaces lived in
 * the `max-width: 720px` block, even on elements that only ever render inside
 * this bar. The bar is `hidden`, not unmounted, on desktop — its subtree still
 * resolves computed styles there — so dropping the prefix would quietly change
 * what those elements compute at desktop width.
 */

/**
 * The bar. `justify-between` is the fallback distribution; on a pushed page
 * the title pill's `mr-auto` and the actions cluster's fixed gap take over.
 * Padding is authored twice on purpose: 16px edges are what the desktop rule
 * spelled (inert under `hidden`, but it is what the element computes), 12px is
 * the phone edge that lines up with the content column below. The top pad
 * keeps a small gap on a flat-top device while a notched one still gets its
 * full safe-area inset.
 */

/**
 * Pushed pages (a session, a PR…): the band itself goes invisible so its
 * controls read as floating bubbles over the page — Back, the title pill, the
 * actions. No chrome band, no divider.
 *
 * The rule this replaces also set `border-bottom-color: transparent`. Nothing
 * draws a border on this element (no rule in base.css or here targets it), so
 * that declaration only ever moved a computed value; it is not carried over.
 */

/**
 * Home, Feed, and a session: the bar floats over the content instead of
 * reserving a band above it, so the list / the transcript fill the full height
 * and scroll UNDER the pills. Taps fall through the gaps between the pills to the content
 * underneath — `*:pointer-events-auto` hands them back to the pills themselves.
 *
 * `::before` is the scroll edge, and it is the reason this works at all: a blur
 * that fades out downward over a fade of the page colour, both masked so the
 * band ends by disappearing rather than by drawing a line. Without it a
 * transcript line or a dark screenshot slides up into the gaps and the bar
 * reads as three stickers dropped on a page. It sits at `z-index:-1` — inside
 * the bar's own stacking context, so still above the page, but below the pills,
 * which are positioned siblings that would otherwise be washed out by it.
 *
 * When the docked tab strip is present, the scroll edge stops at the header so
 * it cannot wash over the tab labels. The tabs carry their own glass material.
 * The header is a sibling of the pane, so that state is keyed off the nearest
 * common ancestor.
 *
 * SessionViewer can still collapse lower chat chrome while reading, but this
 * navigation bar stays pinned so Back and its actions never scroll away.
 */
const styles = stylex.create({
  overlay: {
    position: phone("fixed"),
    insetInline: phone(0),
    top: phone(0),
    zIndex: phone(layer.chrome),
    backgroundColor: phone(color.transparent),
    pointerEvents: phone("none"),
    "::before": {
      content: phone('""'),
      position: "absolute",
      insetInline: 0,
      top: 0,
      bottom: "auto",
      zIndex: -1,
      // With the docked tab strip present, the edge stops at the header so
      // it cannot wash over the tab labels, which carry their own glass.
      height: {
        default: headerScale.scrollEdgeReach,
        ":is(.app:has(.session-tabs) *)": "100%",
      },
      pointerEvents: "none",
      // The fade is thinned deliberately. It used to be SOLID `--bg` for its
      // first half, which is exactly the band the controls sit in, so each
      // control was backed by an opaque plate of the page colour and had
      // nothing to be translucent against. Full strength survives only
      // across the status-bar strip, where the clock has to stay legible;
      // from there down the blur does the work, as an iOS scroll edge does.
      //
      // The fade is the colour of the page it floats over (`--scroll-edge`),
      // not always `--bg`: the home list is the sidebar grey, and a white
      // fade over it read as a lighter band behind the bar.
      backgroundImage: headerScale.scrollEdgeFade,
      backdropFilter: headerScale.scrollEdgeBlur,
      WebkitBackdropFilter: headerScale.scrollEdgeBlur,
      maskImage: headerScale.scrollEdgeMask,
      WebkitMaskImage: headerScale.scrollEdgeMask,
    },
  },
  /** The bar's own children take back the taps the floating bar lets through
   *  to the content between them. */
  overlayChild: { pointerEvents: phone("auto") },
  /** The root page is the sidebar list, so its scroll edge is sidebar grey. */
  overlayRoot: { "--scroll-edge": phone(color.sidebar) },
  /**
   * Archived keeps Search at the phone's bottom edge. While that field is
   * focused, the controls recede and the page rises into their space. Both
   * directions are transitions so a quick focus change reverses from its
   * current position instead of restarting. Archived also keeps the shadow
   * inside the bar: 16px above and below the controls when there is no
   * status-bar safe area.
   */
  archivedSearch: {
    height: {
      default: null,
      [media.phone]: {
        default: headerScale.archivedHeight,
        ":is(body.kb-open *)": 0,
      },
    },
    paddingTop: {
      default: null,
      [media.phone]: {
        default: headerScale.archivedPadTop,
        ":is(body.kb-open *)": 0,
      },
    },
    pointerEvents: {
      default: null,
      [media.phone]: { default: null, ":is(body.kb-open *)": "none" },
    },
    opacity: {
      default: null,
      [media.phone]: { default: null, ":is(body.kb-open *)": 0 },
    },
    transform: {
      default: null,
      [media.phone]: {
        default: null,
        ":is(body.kb-open *)": headerScale.archivedRecede,
      },
    },
    transitionProperty: {
      default: null,
      [media.phone]: {
        default: "height, padding-top, opacity, transform",
        [media.reducedMotion]: "none",
      },
    },
    transitionDuration: phone(motion.standard),
    transitionTimingFunction: phone(motion.ease),
  },
  leading: { flexShrink: 0 },

  /** A floating control's glyph, sized from the control. */
  controlGlyph: {
    width: phone(headerScale.controlGlyph),
    height: phone(headerScale.controlGlyph),
    flexShrink: phone(0),
  },
  /** Back's chevron, larger, with an optical nudge left. */
  backGlyph: {
    width: phone(headerScale.backGlyph),
    height: phone(headerScale.backGlyph),
    flexShrink: phone(0),
    marginLeft: phone(headerScale.backNudge),
  },
  /** The agent mark after a session's name. */
  agentMark: { flexShrink: 0, color: color.faint },
});

/**
 * The bar's three faces, assembled so that only one of them is ever on the
 * markup. That is not tidiness: `position` is a single Tailwind utility group,
 * so a `phone:relative` and a `phone:fixed` on one element are resolved by the
 * order Tailwind EMITS them (static, fixed, absolute, relative, sticky) rather
 * than the order they were written — `relative` wins, and the floating bar
 * silently drops back into flow. The stylesheet this replaces got the opposite
 * answer for free, by source order. So the in-flow face and the floating face
 * each spell their own position, and the caller picks one.
 *
 * `detail`: a pushed page with no chrome band. `floating`: home, Feed, or a
 * session, out of flow over the scrolling content.
 */
type AppHeaderFace = {
  detail: boolean;
  floating: boolean;
  archivedSearch?: boolean;
};

/**
 * The bar's look for its face, as the StyleX TopBar merges after its own in
 * one call: the detail face's transparent fill and the Archived bar's height
 * beat the bar's own, and the bar's `display: none` on desktop beats
 * TopBar's flex.
 */
export function appHeaderStyle({
  detail,
  floating,
  archivedSearch = false,
}: AppHeaderFace) {
  return [
    h.bar,
    !floating && h.inFlow,
    detail && h.detail,
    floating && styles.overlay,
    floating && !detail && styles.overlayRoot,
    archivedSearch && styles.archivedSearch,
  ];
}

/** The same as one class string. `app-header-overlay` is the hook for "the
 *  bar floats over this route" (see the module note). */
export function appHeader(face: AppHeaderFace): string {
  return cn(face.floating && "app-header-overlay", sx(appHeaderStyle(face)));
}

/** One of the bar's own children: the leading slot, the title pill and the
 *  actions take their taps back from a floating bar. */
export const APP_HEADER_CHILD = sx(styles.overlayChild);
export const APP_HEADER_LEADING = sx(styles.leading, styles.overlayChild);
/** The agent mark after a session's name in the title pill. */
export const HEADER_TITLE_AGENT = sx(styles.agentMark);

/**
 * What every floating control in this bar is made of: a thinned fill over a
 * blur, so the page passing underneath tints it. This is the whole difference
 * between an iOS toolbar item and a white pill sitting on a page, and it is one
 * string rather than four copies because the four controls are one material:
 * Back, the title pill, the grouped actions capsule, and the session header's
 * ⋯ trigger (components/SessionViewer.tsx, which imports it).
 *
 * The `-webkit-` spelling is not legacy dressing: iOS Safari, and the installed
 * PWA with it, still ships `backdrop-filter` only under the prefix, so dropping
 * it turns the glass back into a flat wash on the exact client this is for.
 * base.css collapses the fill back to an opaque `--bg` where the browser has no
 * backdrop-filter at all, and for reduced transparency.
 */
export const MOBILE_CONTROL_GLASS_EFFECTS = sx(h.glassEffects);

export const MOBILE_CONTROL_GLASS = sx(h.glassEffects, h.glassFill);

/**
 * One circular mobile top-bar control: Back, More and future page actions all
 * share this material, size, neutral ink and press response. `rounded-full`,
 * not `rounded-capsule`, keeps the platform's true-circle toolbar shape.
 */
export const MOBILE_TOP_BAR_CONTROL = sx(
  h.control,
  h.capsule,
  h.glassEffects,
  h.glassFill,
);
/** The glyph inside one: ui/top-bar hands it to the control's icon. */
export const MOBILE_TOP_BAR_GLYPH = sx(styles.controlGlyph);

/** Back adds only its PWA hook (base-platform.css) and the chevron's size
 *  and optical left nudge. */
export const MOBILE_BACK = cn("pwa-header-back", MOBILE_TOP_BAR_CONTROL);
export const MOBILE_BACK_GLYPH = sx(styles.backGlyph);

/**
 * Live connection dot on the organization mark in the sidebar selector. It
 * rides a relative wrapper because the tile itself can clip its image. The
 * colour is set inline from the socket state. Its ring is transparent: pair
 * it with APP_LOGO_STATUS_CUTOUT on the mark so the surface behind shows.
 */
export const APP_LOGO_STATUS = sx(h.logoStatus);

/** The notch in the organization mark that the status dot sits in. */
export const APP_LOGO_STATUS_CUTOUT = sx(h.logoStatusCutout);

/**
 * The title pill on a pushed page: the repo tile leads, then the name, in a
 * capsule that matches the Back bubble beside it. Model and usage stay with
 * the composer.
 *
 * This replaces two rules — a centred, absolutely-positioned `.app-header-title`
 * and the `.app-header-detail` override that turned it into this pill. The
 * centred one is unreachable: the title only renders when the bar is in its
 * detail face, so the override always won. What survived of the base rule is
 * folded in here (the flex box and `text-fg`); its `bottom: 0` did not, being
 * inert on a statically-positioned element.
 *
 * `rounded-full` rather than `rounded-capsule`: the rule set no `corner-shape`,
 * so this capsule is a round one. Both radii clamp to the same half-height
 * anyway; spelling it `999px` would hand it a squircle it never had.
 */
export const HEADER_TITLE_PILL = sx(
  styles.overlayChild,
  h.titlePill,
  h.capsule,
  h.glassEffects,
  h.glassFill,
);

/**
 * The title pill with its optional faces, merged in ONE StyleX call: the
 * centred face's zero margin has to beat the pill's own, and two separate
 * class strings for the same property would leave that to stylesheet order.
 */
export function headerTitlePill({
  tappable,
  fade,
  centered,
}: {
  tappable: boolean;
  fade: boolean;
  centered: boolean;
}): string {
  return sx(
    styles.overlayChild,
    h.titlePill,
    h.capsule,
    h.glassEffects,
    h.glassFill,
    tappable && h.titlePillTappable,
    tappable && titlePillMarker,
    fade && h.titlePillFade,
    centered && h.titlePillCentered,
  );
}

/**
 * Leading repo tile — a fixed square spanning both text rows. It is filled by
 * SessionViewer's portal, so it hides while empty rather than holding open the
 * pill's 9px gap in front of a name that has no tile yet.
 */
export const HEADER_TITLE_REPO = sx(h.titleRepo);

/** The name column, to the right of the repo tile. */
export const HEADER_TITLE_COL = sx(h.titleColumn);

/**
 * The name's row, ending in the running dot. The leading is pinned rather than
 * left at `normal` (~1.21) so the pill's height is known, not whatever the
 * font's default line box happens to be.
 */
export const HEADER_TITLE_ROW = sx(h.titleRow);

/** The name itself, softly faded if clipped and dimming while pressed. */
export const HEADER_TITLE_TEXT = sx(h.titleText);

/**
 * The running dot's slot at the end of the title row, filled by
 * SessionViewer's portal. Collapses while empty so it adds no gap.
 */
export const HEADER_TITLE_STATUS = sx(h.titleStatus);

/**
 * The trailing slot. On the root page it carries Search and the portaled
 * filter; on a pushed page SessionViewer portals its whole header in here.
 *
 * `app-header-actions` stays on the markup as a hook — see the module note.
 *
 * The gap belongs to each variant rather than here: the two faces want
 * different spacing, and two `gap-*` utilities on one element are resolved by
 * Tailwind's OUTPUT order rather than the order they are written, so a `gap-0`
 * appended after this string silently loses to a `gap-2.5` inside it.
 */
const HEADER_ACTIONS_BASE = "app-header-actions";

/**
 * On the root page the two glyphs in this slot — Filter and Search — are one
 * control, the way adjacent bar-button items group on iOS: a single capsule
 * carrying both, split by a hairline, rather than two separate circles floating
 * next to each other. So the surface (edge, fill, shadow, radius) lives here
 * on the container and the segments inside it are transparent; `gap-0` closes
 * the 10px the loose pair sat on, and `overflow-hidden` keeps a segment's press
 * dim inside the capsule's own curve.
 *
 * It is white (`bg-surface`) and undivided, which is what the native app's own
 * grouped toolbar item looks like — glass over the page, holding two glyphs
 * with no rule between them. That also lines it up with the Back bubble and
 * title pill on a pushed page, which are the same white capsule on the same
 * bar. The segments inside are wide rather than square for the same reason:
 * the glyph is ~22pt and the air around it is what makes the group read as one
 * control instead of two buttons that happen to touch.
 *
 * Only the root variant groups. A pushed page portals SessionViewer's whole
 * header into this slot, which is a row of unrelated controls and keeps the
 * loose spacing.
 */
export const APP_HEADER_ACTIONS = cn(
  HEADER_ACTIONS_BASE,
  sx(
    styles.overlayChild,
    h.actions,
    h.actionsGrouped,
    h.capsule,
    h.glassEffects,
    h.glassFill,
  ),
);

/**
 * On a pushed page the title pill already carries `mr-auto` to shove this
 * cluster to the right edge. Two competing auto margins both collapse to 0 on a
 * long title, so the pill butts straight against the actions — a fixed gap, and
 * no shrinking, keeps air between them.
 */
export const APP_HEADER_ACTIONS_DETAIL = cn(
  HEADER_ACTIONS_BASE,
  sx(styles.overlayChild, h.actions, h.actionsLoose),
);

/**
 * A segment of the grouped bar control (see `APP_HEADER_ACTIONS`): 40pt tall
 * and wider than it is high, with no chrome of its own. The capsule around it
 * draws the edge, fill and shadow. The glyph is thickened past its 1.5 stroke
 * because iOS nav-bar glyphs are bold and it reads spindly at this size
 * otherwise. `--header-h` in base.css leaves this control 40px below the bar's
 * 8px top inset. Move the two together.
 *
 * 40 rather than 44: the segment is wider than it is tall, so the target the
 * thumb actually meets stays past 44pt across, and the bar reads as chrome
 * rather than as the tallest thing on the screen.
 */
// The segments' glyphs are portaled in by other components (the Inbox bell,
// the sidebar's filter), so their 24px size and bolder stroke are set from
// base-platform.css on the grouped capsule (`[data-grouped]`).

/**
 * Search — the trailing half of the pair. No rule divides it from the filter:
 * the two glyphs sit in one undivided capsule, as they do in the native app's
 * grouped toolbar item. The air between them is the separation.
 */
export const MOBILE_SEARCH_BTN = sx(h.segment, h.searchSegment);

/**
 * Filter, portaled out of the sidebar header into the same capsule. `-order-1`
 * seats it to Search's left. Muted until a filter is actually set, then raised
 * to the neutral foreground used by the other bar actions.
 *
 * Two whole strings rather than a shared base plus a colour: two `text-*`
 * utilities on one element are resolved by Tailwind's OUTPUT order, not the
 * order they were written in. Read them through `mobileFilterBtn()`, never
 * build the class name.
 */
const MOBILE_FILTER_BTN = {
  muted: sx(h.segment, h.filterSegment),
  active: sx(h.segment, h.filterSegment, h.filterSegmentActive),
} as const;

/** Raised to the neutral foreground while the popover is open or filtered. */
export function mobileFilterBtn(active: boolean): string {
  return active ? MOBILE_FILTER_BTN.active : MOBILE_FILTER_BTN.muted;
}
