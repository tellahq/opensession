import * as React from "react";
import { IconChevronDown } from "../components/icons";
import * as stylex from "@stylexjs/stylex";
import type {
  CompiledStyles,
  StyleXArray,
  StyleXStyles,
} from "@stylexjs/stylex";
import { mergeProps } from "@base-ui/react/merge-props";
import { cn } from "./cn";
import { ControlScale } from "./control-scale";
import { paneScale } from "../lib/shell.stylex";
import {
  blur,
  color,
  controlHeight,
  corner,
  focus,
  leading,
  glassRow,
  material,
  media,
  motion,
  opacity,
  radius,
  shadow,
  space,
  text,
  weight,
} from "./tokens.stylex";

/**
 * Button primitive: the shared optics for text, icon+label, and icon-only
 * buttons. The first primitive authored in StyleX against the closed scales in
 * `tokens.stylex.ts` (see docs/design-system.md): callers place it with
 * `xstyle`, and pick its look with `variant` and `size`.
 *
 * The icon/spacing rules are ported from a mature button system
 * (webapp Button.res + ButtonWithIcon.res — the product these iconic-pro
 * glyphs come from):
 *
 *  - icon ↔ label gap is 4px, with 20px iconic glyphs (their `w-5 h-5`
 *    convention; matches our icons.tsx size-20 "inline/meta" step);
 *  - when an icon LEADS a label, pull the icon-side padding in, so the pair
 *    reads optically balanced against a text-only button — the glyph's
 *    built-in whitespace otherwise makes the icon side look padded out;
 *  - dim the leading icon relative to the label (opacity-50 on
 *    neutral weights, a lighter tint on the primary) — the label stays the
 *    dominant read, the icon is support;
 *  - icon-only buttons go square with symmetric padding, a squircle corner
 *    and the icon dead-centered, UNdimmed — there the icon *is* the label;
 *  - press feedback is a whole-button scale tick (active:scale-97).
 *
 * `caret` is the mirror of `icon` for menu triggers: one trailing chevron,
 * sized off the LABEL rather than the 20px glyph step, with the same padding
 * pull on its own side. Every "label opens a menu" trigger in the app was
 * drawing its own chevron at 14, 16, 17 or 18 — the affordance belongs to the
 * primitive, so the whole family reads as one control.
 *
 * How big the pull and the gap are is measured, not chosen. Padding is a box
 * measurement and the eye reads ink, so the two disagree by whatever
 * whitespace the glyph carries: a 20px iconic-pro icon sits about 5px inside
 * its own box, while a label's first letter starts about 1.3px inside its
 * text box. Rendered, `px-3` with a 2px pull put the icon 15.0px from the
 * edge against the label's 13.3px, and left only 7.5px of air between icon
 * and label — so the icon read as pushed off the edge and glued to the word.
 * Pulling 4px on the glyph's side lands both outer insets on ~13px, and
 * `gap-1.5` opens the inner air to ~9.5px, under the outer inset so the pair
 * still binds. The chevron carries more whitespace still (~6.5px), which is
 * why it keeps `gap-1` and reaches the same ~9.8px optical gap.
 */

type Variant =
  | "default"
  | "primary"
  | "soft"
  | "ghost"
  | "quiet"
  | "overlay"
  | "media"
  | "glass"
  | "success"
  | "danger"
  | "warning"
  | "danger-strong"
  | "success-strong"
  | "merged-strong"
  | "tile"
  | "tile-bubble";
type Size = "inline" | "xs" | "sm" | "md" | "lg" | "xl" | "fab";

/** Every Button's own element, as a condition: weights a strip's scale
 *  (ui/control-scale) over a class string a host primitive adds. */
const SCALED = ":is(button, a)";

/** A `tile` that is the place you are in, under Glass. Weighted as an
 *  ancestor rule, so the plate holds under the pointer. */
const GLASS_CURRENT = ":is(html[data-material=glass] [aria-current=page])";
/** A `tile-bubble` lit or under the pointer, short of keyboard focus. */
const BUBBLE_BARE =
  ":is(html [data-minibar] *):is([aria-current=page], :hover):not(:focus-visible)";

/** `color-mix` ink at a fixed strength over whatever surface is behind it. */
const ink = (c: string, pct: number) =>
  `color-mix(in oklab, ${c} ${pct}%, transparent)`;

const styles = stylex.create({
  base: {
    // A Button a primitive hides with the `hidden` attribute (a
    // questionnaire's inactive Previous/Next) must not paint: the display
    // rule here would otherwise beat the UA's `[hidden]` rule.
    display: { default: "inline-flex", ":is([hidden])": "none" },
    alignItems: "center",
    justifyContent: "center",
    borderStyle: "solid",
    borderWidth: 1,
    // A gloss starts at the border edge, not inside it. From the padding
    // edge it tiles into the transparent 1px border, so the gradient's dark
    // foot painted a seam along the top and its lit head one along the
    // bottom of every filled plate.
    backgroundOrigin: "border-box",
    whiteSpace: "nowrap",
    userSelect: "none",
    // Inert on a <button>, load-bearing under `render`: an <a> underlines
    // its text by default, so a button that navigates would arrive looking
    // like body copy.
    textDecoration: "none",
    fontWeight: weight.medium,
    // The scale, last, moves on the press curve; the colours on the ease.
    transitionProperty: "color, background-color, border-color, filter, scale",
    transitionTimingFunction: `${motion.ease}, ${motion.ease}, ${motion.ease}, ${motion.ease}, ${material.pressEase}`,
    transitionDuration: `${motion.micro}, ${motion.micro}, ${motion.micro}, ${motion.micro}, ${material.pressDuration}`,
    scale: { default: null, ":active": material.pressScale },
    // One keyboard focus treatment for every variant, with the forced-colors
    // fallback, instead of each engine's default outline.
    outline: { default: null, ":focus-visible": focus.ring },
    outlineOffset: { default: null, ":focus-visible": focus.offset },
    outlineColor: {
      default: null,
      [media.forcedColors]: { default: null, ":focus-visible": "Highlight" },
    },
    pointerEvents: { default: null, ":disabled": "none" },
    // aria-disabled keeps a control focusable (a busy refresh, a held
    // destination that vanished) but reads as disabled all the same.
    opacity: {
      default: null,
      ":is(:disabled, [aria-disabled=true])": opacity.disabled,
    },
  },

  // Heights bracket the app's chrome: 32 matches the viewer header buttons,
  // 26 the chip/inline tier.
  //
  // A labelled button is a pill at every size and variant. It matches the
  // new-session Create and the tabs. A true pill also opts out of base.css's
  // squircle (a squircle at 50% is a lobed blob). An icon-only button is a
  // squircle instead (`iconOnlyCorner`), like the minibar tiles, except a
  // FAB and a `glass` disc, which stay true circles.
  //
  // Padding sits half a step wider than it did as a rect: a pill's ends eat
  // into the label's air.
  //
  // At phone width every size is a 44px touch target: a finger does not get
  // smaller with the label. Call sites used to patch `phone:min-h-11` on one
  // button at a time, and the ones that forgot shipped 26px targets.
  //
  // One line box for every size (`leading.label`). The label is trimmed to
  // its cap band (`styles.label`), so it only shows on an element child or a
  // wrap.
  // A figure you can open, set in a line of meta text (the phone session
  // bar's cost): the line's size, no padding and no height of its own, at
  // every width. The line around it is the target.
  inline: {
    minHeight: space.s0,
    lineHeight: leading.label,
    paddingInline: space.s0,
    fontSize: text.meta,
    borderRadius: radius.sm,
  },
  // A glyph control nested inside another control: a tab's close, a
  // chip's remove. Its host is a 26 to 32px row, so on a phone it takes 26
  // rather than a 44 that would grow the host; the host is the target.
  xs: {
    minHeight: {
      default: controlHeight.xs,
      [media.phone]: controlHeight.sm,
    },
    lineHeight: leading.label,
    paddingInline: space.s8,
    fontSize: text.meta,
    borderRadius: radius.pill,
  },
  sm: {
    minHeight: {
      default: controlHeight.sm,
      [media.phone]: controlHeight.touch,
    },
    lineHeight: leading.label,
    paddingInline: space.s12,
    fontSize: text.label,
    borderRadius: radius.pill,
  },
  md: {
    minHeight: {
      default: controlHeight.md,
      [media.phone]: controlHeight.touch,
    },
    lineHeight: leading.label,
    paddingInline: space.s14,
    fontSize: text.label,
    borderRadius: radius.pill,
  },
  lg: {
    minHeight: {
      default: controlHeight.lg,
      [media.phone]: controlHeight.touch,
    },
    lineHeight: leading.label,
    paddingInline: space.s16,
    fontSize: text.body,
    borderRadius: radius.pill,
  },
  xl: {
    minHeight: {
      default: controlHeight.xl,
      [media.phone]: controlHeight.touch,
    },
    lineHeight: leading.label,
    paddingInline: space.s16,
    fontSize: text.body,
    borderRadius: radius.pill,
  },

  // A floating action button: icon-only, a true circle, 44px on desktop and
  // the 56px thumb target on a phone. It floats over the page, so it lifts a
  // tier past a resting control (`fabLift`, applied after the variant).
  fab: {
    minHeight: {
      default: controlHeight.touch,
      [media.phone]: controlHeight.fab,
    },
    lineHeight: leading.label,
    paddingInline: space.s16,
    fontSize: text.label,
    borderRadius: radius.pill,
  },
  fabLift: {
    boxShadow: { default: shadow.xs, [media.phone]: shadow.md },
  },
  // A strip of chrome's own size for every control in it (ui/control-scale),
  // merged last so it holds over the size and the caller's placement.
  // The new layout's window row: a 30px square.
  // Each is weighted like an element-qualified rule (`SCALED`, which every
  // Button matches), so it also holds over a host primitive's own class
  // string (a floating top-bar control).
  scaleWindow: {
    width: { default: null, [SCALED]: paneScale.chromeControl },
    height: { default: null, [SCALED]: paneScale.chromeControl },
    minHeight: { default: null, [SCALED]: paneScale.chromeControl },
    paddingBlock: { default: null, [SCALED]: space.s0 },
    paddingInlineStart: { default: null, [SCALED]: space.s0 },
    paddingInlineEnd: { default: null, [SCALED]: space.s0 },
  },
  // The session header on a desktop: 30px tall, an icon-only one square.
  scaleHeader: {
    height: { default: null, [SCALED]: paneScale.chromeControl },
    minHeight: { default: null, [SCALED]: paneScale.chromeControl },
  },
  scaleHeaderSquare: {
    width: { default: null, [SCALED]: paneScale.chromeControl },
  },
  // The session header's actions on a phone: a 44px touch target at the
  // label size, and the foreground ink in the installed app.
  scaleHeaderPhone: {
    minHeight: { default: null, [SCALED]: controlHeight.touch },
    paddingBlock: { default: null, [SCALED]: space.s8 },
    paddingInlineStart: { default: null, [SCALED]: space.s12 },
    paddingInlineEnd: { default: null, [SCALED]: space.s12 },
    fontSize: { default: null, [SCALED]: text.label },
  },
  scaleStandalone: { color: { default: null, [SCALED]: color.fg } },
  // `press={false}`: no scale tick, for a button sitting inside a plate that
  // does not shrink with it (a glass pill around a ghost).
  noPress: { scale: { default: null, ":active": null } },

  // The air between glyph and label (see the doc block for the measurement).
  // `busy`: disabled while its action is in hand, at full colour (a shimmer
  // or spinner says so). Drops the disabled opacity, keeps everything else.
  busy: { opacity: null },
  // `collapseLabel`: in a narrow strip the label goes and the button squares
  // up around its icon. Each size restates its own resting padding (the
  // icon side's shave and the plain side), since a style merged later
  // replaces a property at every width.
  collapsedLabel: { display: { default: null, [media.narrowStrip]: "none" } },
  collapse_xs: {
    paddingInlineStart: { default: space.s6, [media.narrowStrip]: space.s2 },
    paddingInlineEnd: { default: space.s8, [media.narrowStrip]: space.s2 },
  },
  collapse_sm: {
    paddingInlineStart: { default: space.s8, [media.narrowStrip]: space.s2 },
    paddingInlineEnd: { default: space.s12, [media.narrowStrip]: space.s2 },
  },
  collapse_md: {
    paddingInlineStart: { default: space.s10, [media.narrowStrip]: space.s6 },
    paddingInlineEnd: { default: space.s14, [media.narrowStrip]: space.s6 },
  },
  collapse_lg: {
    paddingInlineStart: { default: space.s12, [media.narrowStrip]: space.s8 },
    paddingInlineEnd: { default: space.s16, [media.narrowStrip]: space.s8 },
  },
  leadGap: { gap: space.s6 },
  plainGap: { gap: space.s4 },

  // Leading icon + label: shave 4px off the icon side, which is the glyph's
  // own whitespace minus the label's side bearing.
  iconLead_inline: {},
  iconLead_xs: { paddingInlineStart: space.s6 },
  iconLead_sm: { paddingInlineStart: space.s8 },
  iconLead_md: { paddingInlineStart: space.s10 },
  iconLead_lg: { paddingInlineStart: space.s12 },
  iconLead_xl: { paddingInlineStart: space.s12 },
  iconLead_fab: { paddingInlineStart: space.s12 },
  // Trailing caret + label: the same 4px shave, on the caret's side.
  caretTrail_inline: {},
  caretTrail_xs: { paddingInlineEnd: space.s6 },
  caretTrail_sm: { paddingInlineEnd: space.s8 },
  caretTrail_md: { paddingInlineEnd: space.s10 },
  caretTrail_lg: { paddingInlineEnd: space.s12 },
  caretTrail_xl: { paddingInlineEnd: space.s12 },
  caretTrail_fab: { paddingInlineEnd: space.s12 },
  // Icon-only on desktop: a squircle, not a circle. The control radius, like
  // the minibar tiles, so every small icon button shares one shape. Phones
  // keep the circle, the platform's toolbar shape.
  iconOnlyCorner: {
    borderRadius: { default: radius.pill, [media.desktop]: radius.control },
    ["cornerShape"]: { default: null, [media.desktop]: corner.squircle },
  },
  // Icon-only: a square hit target, symmetric. It never shrinks: a row
  // short of room squeezed a circle into an oval.
  iconOnly_inline: { flexShrink: 0, paddingInline: space.s0 },
  iconOnly_xs: {
    flexShrink: 0,
    width: { default: controlHeight.xs, [media.phone]: controlHeight.sm },
    paddingInline: space.s0,
  },
  iconOnly_sm: {
    flexShrink: 0,
    width: { default: controlHeight.sm, [media.phone]: controlHeight.touch },
    paddingInline: space.s0,
  },
  iconOnly_md: {
    flexShrink: 0,
    width: { default: controlHeight.md, [media.phone]: controlHeight.touch },
    paddingInline: space.s0,
  },
  iconOnly_lg: {
    flexShrink: 0,
    width: { default: controlHeight.lg, [media.phone]: controlHeight.touch },
    paddingInline: space.s0,
  },
  iconOnly_xl: {
    flexShrink: 0,
    width: { default: controlHeight.xl, [media.phone]: controlHeight.touch },
    paddingInline: space.s0,
  },
  // A FAB stays a circle at every width: it was never a toolbar squircle.
  iconOnly_fab: {
    flexShrink: 0,
    width: { default: controlHeight.touch, [media.phone]: controlHeight.fab },
    paddingInline: space.s0,
  },

  // ── Variants ──
  //
  // Which one, in one line each. The question a variant answers is what the
  // button is FOR on its surface, not how loud you want it:
  //
  // - `primary`: the answer. One per surface, and only where there is one.
  // - `default`: a control standing alone on the page (a header action, a
  //   toolbar, a card's single button). Raised, so it reads as a thing to
  //   press against a surface that is otherwise flat.
  // - `soft`: everything in a row that is not the answer, or any neutral
  //   button sitting ON a panel or card. A grey plate, no edge.
  // - `ghost`: a control that is mostly reporting state (a filter, an icon
  //   in a row). Quiet until you reach for it.
  // - `quiet`: a ghost in the faint ink, for actions that are always on the
  //   page beside content (a message's copy, react, comment and more) and
  //   should read past until reached for.
  // - `overlay`: an inverse ghost floating over a dark media scrim.
  // - `media`: a video's transport (play, sound, full screen) over the
  //   picture itself. Full white at rest: a moving, bright picture under a
  //   thin scrim swallows the overlay's 60% ink.
  // - `glass`: a frosted disc over a picture or a scrim (the lightbox's
  //   close, arrows and tools), where a solid plate would hide what is
  //   behind it and a ghost would vanish into it.
  // - the tones: `danger`, `success` and `warning` are tinted plates that
  //   propose; `danger-strong` and `success-strong` are solid ones that
  //   commit, and `merged-strong` is the solid purple of a merged pull
  //   request, for the one action its band offers (Archive).
  //
  // Hover rules sit behind `(hover: hover)` so a tap on a phone does not
  // leave a stuck wash. The lit state, the hover wash held on, is shared by
  // Base UI's open state (`data-popup-open`, a menu trigger whose menu is
  // open), a toggle that is on (`aria-pressed`), a filter trigger whose
  // menu is narrowing what you see (`data-on`), and a place you are in
  // (`aria-current="page"`, the minibar's tiles), so none of them repaints.

  // Paper in light, graphite in dark: the hairline and the cast shadow are
  // what say "raised", so the fill does not have to.
  default: {
    backgroundColor: material.controlFill,
    borderColor: {
      default: material.controlEdge,
      ":hover": { default: null, [media.hover]: material.controlEdgeHover },
    },
    color: {
      default: color.dim,
      ":hover": { default: null, [media.hover]: color.fg },
    },
    backgroundImage: {
      default: material.controlGloss,
      ":hover": {
        default: null,
        [media.hover]: `${material.controlHover}, ${material.controlGloss}`,
      },
    },
    boxShadow: material.controlShadow,
  },
  // Solid ink, for the one dominant action on a surface. The label is
  // `onAccent`, not white: on an ink fill white-on-white is what dark mode
  // would get. The hover takes `accentHover`, which picks its own direction
  // per accent.
  primary: {
    backgroundColor: {
      default: color.accent,
      ":hover": { default: null, [media.hover]: color.accentHover },
    },
    borderColor: color.transparent,
    color: color.onAccent,
    backgroundImage: material.plateGloss,
    boxShadow: `${material.plateRim}, ${shadow.xs}, ${material.accentGlow}`,
  },
  // A plate with no hairline: the quiet neutral button. The step is
  // RELATIVE (ink over whatever is behind it), so it holds its shape on a
  // panel, a card, or the sidebar's translucent material.
  soft: {
    backgroundColor: {
      default: ink(color.fg, 8),
      ":hover": { default: null, [media.hover]: ink(color.fg, 13) },
      ":is([data-popup-open], [aria-pressed=true], [data-on], [aria-current=page])":
        ink(color.fg, 13),
    },
    borderColor: color.transparent,
    color: {
      default: color.dim,
      ":hover": { default: null, [media.hover]: color.fg },
      ":is([data-popup-open], [aria-pressed=true], [data-on], [aria-current=page])":
        color.fg,
    },
  },
  ghost: {
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
      ":is([data-popup-open], [aria-pressed=true], [data-on], [aria-current=page])":
        color.hover,
    },
    borderColor: color.transparent,
    color: {
      default: color.dim,
      ":hover": { default: null, [media.hover]: color.fg },
      ":is([data-popup-open], [aria-pressed=true], [data-on], [aria-current=page])":
        color.fg,
    },
  },
  // - `tile`: a place in the minibar (components/shell/Minibar). A ghost
  //   whose lit state, the place you are in, stands up as a raised plate
  //   under Glass, like the sidebar's selected row. `tile-bubble` is a tile
  //   whose glyph is its own plate (a bubble): no wash or plate behind it
  //   when it is lit or under the pointer, except for keyboard focus.
  tile: {
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
      ":is([data-popup-open], [aria-pressed=true], [data-on], [aria-current=page])":
        color.hover,
      [GLASS_CURRENT]: glassRow.plate,
    },
    backgroundImage: { default: null, [GLASS_CURRENT]: glassRow.gloss },
    boxShadow: { default: null, [GLASS_CURRENT]: glassRow.shadow },
    borderColor: color.transparent,
    color: {
      default: color.dim,
      ":hover": { default: null, [media.hover]: color.fg },
      ":is([data-popup-open], [aria-pressed=true], [data-on], [aria-current=page])":
        color.fg,
    },
  },
  tileBubble: {
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
      ":is([data-popup-open], [aria-pressed=true], [data-on], [aria-current=page])":
        color.hover,
      [GLASS_CURRENT]: glassRow.plate,
      [BUBBLE_BARE]: color.transparent,
    },
    backgroundImage: {
      default: null,
      [GLASS_CURRENT]: glassRow.gloss,
      [BUBBLE_BARE]: "none",
    },
    backgroundOrigin: { default: "border-box", [BUBBLE_BARE]: "padding-box" },
    boxShadow: {
      default: null,
      [GLASS_CURRENT]: glassRow.shadow,
      [BUBBLE_BARE]: "none",
    },
    borderColor: color.transparent,
    color: {
      default: color.dim,
      ":hover": { default: null, [media.hover]: color.fg },
      ":is([data-popup-open], [aria-pressed=true], [data-on], [aria-current=page])":
        color.fg,
    },
  },
  quiet: {
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
      ":is([data-popup-open], [aria-pressed=true], [data-on], [aria-current=page])":
        color.hover,
    },
    borderColor: color.transparent,
    color: {
      default: color.faint,
      ":hover": { default: null, [media.hover]: color.dim },
      ":is([data-popup-open], [aria-pressed=true], [data-on], [aria-current=page])":
        color.dim,
    },
  },
  overlay: {
    backgroundColor: {
      default: color.transparent,
      ":hover": { default: null, [media.hover]: ink(color.onScrim, 15) },
      ":is([data-popup-open], [aria-pressed=true], [data-on], [aria-current=page])":
        ink(color.onScrim, 15),
    },
    borderColor: color.transparent,
    color: {
      default: ink(color.onScrim, 60),
      ":hover": { default: null, [media.hover]: color.onScrim },
      ":is([data-popup-open], [aria-pressed=true], [data-on], [aria-current=page])":
        color.onScrim,
    },
  },
  media: {
    backgroundColor: {
      default: color.transparent,
      ":hover": { default: null, [media.hover]: ink(color.onScrim, 15) },
      ":is([data-popup-open], [aria-pressed=true], [data-on], [aria-current=page])":
        ink(color.onScrim, 15),
    },
    borderColor: color.transparent,
    color: color.onScrim,
  },
  // Frosted page colour over whatever is behind it. The hover lays the
  // standard wash on top of the glass rather than replacing it, and the lit
  // state firms the glass up.
  glass: {
    backgroundColor: {
      default: ink(color.page, 60),
      ":is([data-popup-open], [aria-pressed=true], [data-on], [aria-current=page])":
        ink(color.page, 85),
    },
    backgroundImage: {
      default: null,
      ":hover": {
        default: null,
        [media.hover]: `linear-gradient(${color.hover}, ${color.hover})`,
      },
    },
    borderColor: {
      default: ink(color.fg, 10),
      ":is([aria-pressed=true])": ink(color.fg, 30),
    },
    color: color.fg,
    backdropFilter: blur.glassControl,
    boxShadow: shadow.sm,
  },
  // The tones: a tinted plate that PROPOSES, a solid one that COMMITS. The
  // tint is the `-soft` token, so it layers over any surface; the hover
  // doubles it rather than adding an edge. Yellow has no strong half: it
  // qualifies an action, and nothing in the app commits in yellow.
  success: {
    backgroundColor: {
      default: color.greenSoft,
      ":hover": { default: null, [media.hover]: ink(color.green, 22) },
    },
    borderColor: color.transparent,
    color: color.green,
  },
  danger: {
    backgroundColor: {
      default: color.redSoft,
      ":hover": { default: null, [media.hover]: ink(color.red, 22) },
    },
    borderColor: color.transparent,
    color: color.red,
  },
  warning: {
    backgroundColor: {
      default: color.yellowSoft,
      ":hover": { default: null, [media.hover]: ink(color.yellow, 22) },
    },
    borderColor: color.transparent,
    color: color.yellow,
  },
  dangerStrong: {
    backgroundColor: color.red,
    borderColor: color.transparent,
    color: color.onScrim,
    backgroundImage: material.plateGloss,
    boxShadow: `${material.plateRim}, ${shadow.xs}, ${material.redGlow}`,
    filter: {
      default: null,
      ":hover": { default: null, [media.hover]: "brightness(110%)" },
    },
  },
  successStrong: {
    backgroundColor: color.green,
    borderColor: color.transparent,
    color: color.onScrim,
    backgroundImage: material.plateGloss,
    boxShadow: `${material.plateRim}, ${shadow.xs}`,
    filter: {
      default: null,
      ":hover": { default: null, [media.hover]: "brightness(110%)" },
    },
  },
  mergedStrong: {
    backgroundColor: color.purple,
    borderColor: color.transparent,
    color: color.onScrim,
    backgroundImage: material.plateGloss,
    boxShadow: `${material.plateRim}, ${shadow.xs}`,
    filter: {
      default: null,
      ":hover": { default: null, [media.hover]: "brightness(110%)" },
    },
  },

  // ── Inner parts ──
  glyph: { display: "inline-flex", flexShrink: 0, alignItems: "center" },
  glyphMuted: { opacity: opacity.glyphMuted },
  glyphOnTone: { opacity: opacity.glyphOnTone },
  caret: { flexShrink: 0, opacity: opacity.glyphMuted },
  // A text label is centred on its CAP BAND, not its line box: the line box
  // carries the font's descender space, which put the ink ~1.75px high.
  // `text-box` trims to cap height and baseline, right in every font.
  label: { textBox: "trim-both cap alphabetic" },
});

const sizeStyle = {
  inline: styles.inline,
  xs: styles.xs,
  sm: styles.sm,
  md: styles.md,
  lg: styles.lg,
  xl: styles.xl,
  fab: styles.fab,
} as const;
const iconLeadPad = {
  inline: styles.iconLead_inline,
  xs: styles.iconLead_xs,
  sm: styles.iconLead_sm,
  md: styles.iconLead_md,
  lg: styles.iconLead_lg,
  xl: styles.iconLead_xl,
  fab: styles.iconLead_fab,
} as const;
const caretTrailPad = {
  inline: styles.caretTrail_inline,
  xs: styles.caretTrail_xs,
  sm: styles.caretTrail_sm,
  md: styles.caretTrail_md,
  lg: styles.caretTrail_lg,
  xl: styles.caretTrail_xl,
  fab: styles.caretTrail_fab,
} as const;
const collapsePad = {
  xs: styles.collapse_xs,
  sm: styles.collapse_sm,
  md: styles.collapse_md,
  lg: styles.collapse_lg,
} as const;
const iconOnlyPad = {
  inline: styles.iconOnly_inline,
  xs: styles.iconOnly_xs,
  sm: styles.iconOnly_sm,
  md: styles.iconOnly_md,
  lg: styles.iconOnly_lg,
  xl: styles.iconOnly_xl,
  fab: styles.iconOnly_fab,
} as const;
const variantStyle = {
  default: styles.default,
  primary: styles.primary,
  soft: styles.soft,
  ghost: styles.ghost,
  quiet: styles.quiet,
  overlay: styles.overlay,
  media: styles.media,
  glass: styles.glass,
  success: styles.success,
  danger: styles.danger,
  warning: styles.warning,
  "danger-strong": styles.dangerStrong,
  "success-strong": styles.successStrong,
  "merged-strong": styles.mergedStrong,
  tile: styles.tile,
  "tile-bubble": styles.tileBubble,
} as const;

// The caret keys off the label, not the 20px icon step: an iconic-pro glyph
// at 14 draws an arrow about as tall as the cap height of a 12px label.
// Leading-icon dimming: full-strength plates (primary, tones) take the
// lighter dim, neutral weights the stronger one. Icon-only stays undimmed.
const dimsOnTone = new Set<Variant>([
  "primary",
  "success",
  "danger",
  "warning",
  "danger-strong",
  "success-strong",
  "merged-strong",
]);

/**
 * What a caller may change about a Button: where it sits, never what it looks
 * like. Size, colour, padding and corner come from `size` and `variant`; a
 * surface that needs something else needs a new variant, agreed once, rather
 * than a local override that the next screen copies.
 */
export type ButtonLayoutStyles = StyleXStyles<{
  margin?: string | number | null;
  marginBlock?: string | number | null;
  marginInline?: string | number | null;
  marginTop?: string | number | null;
  marginBottom?: string | number | null;
  marginInlineStart?: string | number | null;
  marginInlineEnd?: string | number | null;
  flex?: string | number | null;
  flexGrow?: string | number | null;
  flexShrink?: string | number | null;
  flexBasis?: string | number | null;
  alignSelf?: string | number | null;
  justifySelf?: string | number | null;
  order?: string | number | null;
  gridArea?: string | number | null;
  gridColumn?: string | number | null;
  gridRow?: string | number | null;
  width?: string | number | null;
  maxWidth?: string | number | null;
  minWidth?: string | number | null;
}>;

type ButtonRenderProps = React.ComponentPropsWithoutRef<"button"> & {
  ref?: React.ForwardedRef<HTMLButtonElement>;
};

export type ButtonProps = React.ComponentPropsWithoutRef<"button"> & {
  variant?: Variant;
  size?: Size;
  /** Leading icon — pass a 20px glyph from components/icons.tsx. Renders an
   * icon-only square button when there are no children. */
  icon?: React.ReactNode;
  /** Keep a labelled button's icon at full strength when its color carries
   * meaning. Neutral supporting icons stay muted by default. */
  iconTone?: "muted" | "full";
  /** Trailing dropdown chevron, for a button that opens a menu. Inherits the
   * button's own color at low strength: a fixed grey caret reads as a dead
   * spot next to a red or green label. */
  caret?: boolean;
  /**
   * A trailing glyph that is not a chevron, on the same terms as `caret`:
   * same gap, same padding pull, sized by the caller. The one this exists
   * for is the outbound arrow on a button that leaves the app.
   *
   * It is a slot rather than "put it in children" because the cap-band trim
   * below only reaches a plain string. A caller who passes
   * `<>{"Merge"}<IconArrowUpRight /></>` gets an element child, silently
   * loses the trim, and lands the word a pixel high, which is the exact bug
   * this primitive exists to make impossible.
   */
  trailing?: React.ReactNode;
  /**
   * Render these optics on another element, for a control that is not a
   * `<button>`. Base UI's convention, and the one the app already uses for
   * menu and dialog triggers, so `render={<a href={url} />}` reads the same
   * here as it does there.
   *
   * It exists because an action that NAVIGATES has to be an anchor: middle
   * click, cmd-click and the context menu's copy-link all come from the
   * element, not from an onClick. Without this the choice was a `<button>`
   * that swallows those, or a hand-rolled plate outside the primitive, and
   * the app has ten of the latter. The hand-rolled ones are also how a
   * control quietly misses what this component does for a label: the whole
   * hover card footer sat a pixel high because it was a class string rather
   * than a Button.
   *
   * The element's own className wins over the variant's, so a caller can
   * restyle one edge without forking the component. `disabled` is a
   * `<button>` attribute and does nothing on an anchor: an anchor that
   * should not be followed has no href.
   */
  render?: React.ReactElement<ButtonRenderProps>;
  /**
   * `false` drops the press scale, for a button inside a plate that does
   * not shrink with it (a ghost in a glass pill). Defaults to on.
   */
  press?: boolean;
  /**
   * Disabled and `aria-busy` while its action runs, without the disabled
   * dimming: the control stays in full colour because the work is in hand,
   * not unavailable.
   */
  busy?: boolean;
  /**
   * Inside a size container (`containerType: inline-size`) narrower than
   * `media.narrowStrip`, hide the label and square up around the icon. The
   * label stays the accessible name. Needs an `icon` and no caret or
   * trailing glyph; sizes xs to lg.
   */
  collapseLabel?: boolean;
  /**
   * Layout-only StyleX overrides (margin, flex, grid placement, width). The
   * type rejects anything that would change how the button looks; reach for
   * `variant` and `size` for that.
   */
  xstyle?: ButtonLayoutStyles;
  /**
   * A primitive's own look on top of the variant, for a control in `ui/`
   * that IS a button with a twist (the overlay action's white plate and
   * reveal). Not for feature code: `bun scripts/ui-audit.ts` fails any use
   * outside `ui/` (`button-skin`), where the answer is a variant here.
   */
  skin?: StyleXArray<CompiledStyles | null | undefined | boolean>;
  /**
   * @deprecated for anything but layout. Kept while call sites migrate to
   * `xstyle`; `bun scripts/ui-audit.ts` counts the visual overrides.
   */
  className?: string;
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      variant = "default",
      size = "md",
      icon,
      iconTone = "muted",
      caret,
      trailing,
      render,
      press = true,
      busy = false,
      collapseLabel = false,
      xstyle,
      skin,
      className,
      children,
      ...rest
    },
    ref,
  ) {
    const scale = React.useContext(ControlScale);
    const hasLabel = children != null && children !== false && children !== "";
    const iconOnly = icon != null && !hasLabel;
    // The phone header's touch size is for its buttons; a link keeps its own.
    const isButton = render == null || render.type === "button";
    // A text label is centered on its CAP BAND, not on its line box. The
    // line box carries the font's descender space, so flex centering puts
    // the ink about 1.75px high — measured on the sm button: 6.5px of air
    // above the cap, 10px below the baseline. `text-box` trims the box to
    // cap height and baseline, which lands both within a quarter pixel and
    // costs nothing per font, where a hand-tuned nudge would be wrong on
    // every font but the one it was measured in. It only applies to a
    // plain string child: an element child brings its own layout, and
    // wrapping it would make it a flex item of a flex item.
    const hasPlainLabel =
      children != null &&
      (children.constructor === String || children.constructor === Number);
    const collapses =
      collapseLabel &&
      icon != null &&
      hasLabel &&
      !caret &&
      trailing == null &&
      size in collapsePad;
    // A hidden label leaves the accessibility tree, so a plain one is also
    // the button's name.
    const collapsedName =
      collapses && hasPlainLabel && rest["aria-label"] == null
        ? { "aria-label": String(children) }
        : null;
    const label = collapses ? (
      <span
        {...stylex.props(hasPlainLabel && styles.label, styles.collapsedLabel)}
      >
        {children}
      </span>
    ) : hasPlainLabel ? (
      <span {...stylex.props(styles.label)}>{children}</span>
    ) : (
      children
    );
    const content = (
      <>
        {icon != null && (
          <span
            {...stylex.props(
              styles.glyph,
              !iconOnly &&
                iconTone === "muted" &&
                (dimsOnTone.has(variant)
                  ? styles.glyphOnTone
                  : styles.glyphMuted),
            )}
          >
            {icon}
          </span>
        )}
        {label}
        {trailing != null && (
          <span {...stylex.props(styles.glyph)}>{trailing}</span>
        )}
        {caret && (
          <IconChevronDown
            className={stylex.props(styles.caret).className}
            size={20}
          />
        )}
      </>
    );
    const optics = stylex.props(
      styles.base,
      icon != null && hasLabel ? styles.leadGap : styles.plainGap,
      sizeStyle[size],
      variantStyle[variant],
      icon != null && hasLabel && iconLeadPad[size],
      (caret || trailing != null) && hasLabel && caretTrailPad[size],
      iconOnly && iconOnlyPad[size],
      // A FAB and a glass disc stay circles at every width.
      iconOnly &&
        size !== "fab" &&
        variant !== "glass" &&
        styles.iconOnlyCorner,
      size === "fab" && styles.fabLift,
      !press && styles.noPress,
      // SAFETY: `collapses` is only true when `size in collapsePad`.
      collapses && collapsePad[size as keyof typeof collapsePad],
      busy && styles.busy,
      skin,
      xstyle,
      scale === "window" && styles.scaleWindow,
      scale === "header" && [
        styles.scaleHeader,
        iconOnly && styles.scaleHeaderSquare,
      ],
      (scale === "headerPhone" || scale === "headerStandalone") &&
        isButton && [
          styles.scaleHeaderPhone,
          scale === "headerStandalone" && styles.scaleStandalone,
        ],
    );
    // A caller's `className` (a hook name) lands last. Styling goes through
    // `xstyle`, which can only move the button, not restyle it.
    const merged = (own?: string) => cn(optics.className, className, own);
    const style =
      optics.style || rest.style
        ? { ...optics.style, ...rest.style }
        : undefined;

    if (render) {
      // The caller's element is the more specific of the two, so its own
      // className lands last and wins the merge. `type="button"` is not
      // forced on: it means nothing on an anchor.
      //
      // Event handlers are chained, not overwritten. A trigger that renders
      // this Button (a Tooltip, a ContextMenu) hands it its own onClick and
      // pointer handlers, and a plain spread would drop the element's: the
      // header's preview globe lost the click that opens the Browser tab and
      // fell through to its href.
      const own = render.props;
      return React.cloneElement(render, {
        ...mergeProps(own, rest),
        ...(busy ? { "aria-busy": true, "aria-disabled": true } : null),
        ...collapsedName,
        ref,
        className: merged(own.className),
        style: own.style ? { ...style, ...own.style } : style,
        children: content,
      });
    }

    return (
      <button
        type="button"
        ref={ref}
        {...rest}
        {...(busy ? { disabled: true, "aria-busy": true } : null)}
        {...collapsedName}
        className={merged()}
        style={style}
      >
        {content}
      </button>
    );
  },
);
