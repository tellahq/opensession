import * as stylex from "@stylexjs/stylex";
import { classString } from "../ui/sx";
import {
  color,
  corner,
  focus,
  font,
  motion,
  radius,
  space,
  stroke,
  weight,
} from "../ui/tokens.stylex";
import { mediaStyles } from "./markdown-classes";
import { mdColor, mdGlyph, mdShadow, mdSize, prose } from "./markdown.stylex";

/**
 * The reference chips lib/markdown.ts writes into prose (asset, session,
 * automation, person, PR, issue, commit) and the composer's live tints
 * (lib/composer-highlight.ts), in StyleX. Both are HTML strings, so the
 * emitters write these classes into the markup.
 *
 * Class names that stay on the markup beside these, as hooks:
 *
 *   · `session-link`, `pr-ref`, `commit-ref`, `automation-link`,
 *     `person-chip`: the document-level click and hover-card handlers
 *     (useAppDocumentInteractions, lib/chip-hover.ts) and the live state
 *     sync in markdown.ts find chips by them;
 *   · `session-link-icon` / `-label`: that sync rewrites them in place;
 *   · `asset-ref`: an inline code label inside it is a label, not a code chip
 *     (`ASSET_CODE` in lib/markdown-classes.ts);
 *   · `cmp-mention`, `cmp-session`: the composer hit-tests them for hover;
 *   · the rest of each chip's part names (`pr-ref-label`, `person-chip-face`,
 *     `pr-ref-repeat` ...) name the parts for markdown.test.ts, which pins
 *     the rendered markup.
 *
 * State the page changes after render is read off the chip's own data
 * attributes: `data-session-state`, `data-pr-tone`, `data-commit-unknown`,
 * and the composer's `data-hover`.
 */

const DOT_STATE =
  ":is(:is([data-session-state=working], [data-session-state=blocked], [data-session-state=ready], [data-session-state=shipped]) > *)";
const DOT_STATE_GLYPH =
  ":is(:is([data-session-state=working], [data-session-state=blocked], [data-session-state=ready], [data-session-state=shipped]) > * > *)";
// A tone outweighs the pill's own hover and press, as `a.pr-ref[data-pr-tone]`
// did; its hover outweighs both.
const GREEN = ":is(a[data-pr-tone=green])";
const GREEN_HOVER = ":is(a[data-pr-tone=green]):hover";
const PURPLE = ":is(a[data-pr-tone=purple])";
const PURPLE_HOVER = ":is(a[data-pr-tone=purple]):hover";
const RED = ":is(a[data-pr-tone=red])";
const RED_HOVER = ":is(a[data-pr-tone=red]):hover";
const YELLOW = ":is(a[data-pr-tone=yellow])";
const YELLOW_HOVER = ":is(a[data-pr-tone=yellow]):hover";
const LIGHT = ":is(html[data-theme=light] *)";
const LIGHT_HOVER = ":is(html[data-theme=light] *):hover";
const HOVER = ":is([data-hover])";

export const chipStyles = stylex.create({
  /* The family. A zero-width text run as the first flex item hands the
     inline-flex its LABEL's baseline (in any font) rather than the glyph
     box's; the negative margin cancels the gap it opens. The padding is
     unequal on purpose: descenders fill the room under the baseline and
     nothing fills the room over the caps, and a glyph carries ~3px of its
     own air where a letter ends on a stem. */
  base: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s4,
    maxWidth: "100%",
    lineHeight: prose.leadChip,
    padding: mdSize.chipPad,
    cursor: "pointer",
    textDecoration: "none",
    whiteSpace: "nowrap",
    outlineWidth: { default: null, ":focus-visible": stroke.double },
    outlineStyle: { default: null, ":focus-visible": "solid" },
    outlineColor: { default: null, ":focus-visible": color.accentInk },
    outlineOffset: { default: null, ":focus-visible": focus.offset },
    "::before": {
      content: '"\\200b"',
      flex: "none",
      width: 0,
      marginInlineEnd: mdSize.chipBaselineGap,
    },
  },
  /* A scratch asset named in an answer. */
  asset: {
    borderWidth: 0,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: color.accentSoft,
      ":hover": mdColor.accent20,
      ":active": mdColor.accent26,
    },
    color: color.fg,
    transitionProperty: "background",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  /* A session or automation reference: a destination, not an alert, so a
     quiet wash rather than the accent. */
  session: {
    fontSize: prose.chip,
    backgroundColor: {
      default: color.hover,
      ":hover": color.pressed,
      ":active": color.pressed,
    },
    borderWidth: 0,
    color: color.fg,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    transitionProperty: "background, scale",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    scale: { default: null, ":active": motion.pressScale },
    /* Where that session is: the same dot a thread row leads with. */
    "--session-dot": {
      default: null,
      ":is([data-session-state=working])": color.yellow,
      ":is([data-session-state=blocked])": color.blue,
      ":is([data-session-state=ready])": color.green,
      ":is([data-session-state=shipped])": color.purple,
    },
  },
  /* An @-mention of a teammate: addressed at somebody, so accent. A face is
     dense to the edge of its box, so it takes its air from the padding. */
  person: {
    paddingRight: space.s6,
    paddingLeft: mdSize.personPadStart,
    fontSize: prose.chip,
    fontWeight: prose.mentionWeight,
    backgroundColor: { default: mdColor.accent12, ":hover": mdColor.accent20 },
    color: color.accentInk,
    borderWidth: 0,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    transitionProperty: "background",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  /* A PR or issue reference; a PR's live state colours the surface. */
  pr: {
    backgroundColor: {
      default: color.hover,
      ":hover": color.pressed,
      ":active": color.pressed,
      [GREEN]: color.greenSoft,
      [GREEN_HOVER]: mdColor.green20,
      [PURPLE]: mdColor.purple12,
      [PURPLE_HOVER]: mdColor.purple20,
      [RED]: color.redSoft,
      [RED_HOVER]: mdColor.red18,
      [YELLOW]: color.yellowSoft,
      [YELLOW_HOVER]: mdColor.yellow20,
    },
    color: {
      default: color.fg,
      [GREEN]: color.green,
      [PURPLE]: color.purple,
      [RED]: color.red,
      [YELLOW]: color.yellow,
    },
    borderWidth: 0,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    fontWeight: weight.strong,
    fontVariantNumeric: "tabular-nums",
    transitionProperty: "background, scale",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    scale: { default: null, ":active": motion.pressScale },
  },
  /* A PR the same message already showed as a chip reads as a link. */
  prRepeat: {
    display: "inline",
    padding: 0,
    backgroundColor: color.transparent,
    color: "inherit",
    fontWeight: "inherit",
    textDecorationLine: "underline",
    textDecorationStyle: { default: "dotted", ":hover": "solid" },
    textDecorationColor: { default: color.dim, ":hover": color.current },
    textUnderlineOffset: mdSize.px3,
    scale: { default: null, ":active": "none" },
    "::before": {
      content: "none",
    },
  },
  /* Never taller than the label's line box, and lifted 1px onto the cap
     band the eye reads the label by. */
  icon: {
    display: "inline-grid",
    width: mdSize.glyph,
    height: mdSize.glyph,
    flex: "none",
    placeItems: "center",
    color: color.dim,
    transform: mdSize.lift,
  },
  assetIcon: {
    color: color.accentInk,
  },
  /* A session in a state swaps the glyph for a dot, centred on the words. */
  sessionIcon: {
    transform: { default: mdSize.lift, [DOT_STATE]: "none" },
    "::before": {
      content: { default: null, [DOT_STATE]: '""' },
      width: { default: null, [DOT_STATE]: mdSize.dot },
      height: { default: null, [DOT_STATE]: mdSize.dot },
      borderRadius: { default: null, [DOT_STATE]: mdSize.dotRound },
      backgroundColor: { default: null, [DOT_STATE]: mdColor.sessionDot },
    },
  },
  prIcon: {
    color: {
      default: color.dim,
      ":is([data-pr-tone=green] > *)": color.green,
      ":is([data-pr-tone=purple] > *)": color.purple,
      ":is([data-pr-tone=red] > *)": color.red,
      ":is([data-pr-tone=yellow] > *)": color.yellow,
    },
  },
  svg: {
    width: mdSize.glyph,
    height: mdSize.glyph,
    stroke: "currentColor",
    strokeWidth: "1.5",
    strokeLinecap: "round",
    strokeLinejoin: "round",
  },
  sessionSvg: {
    display: { default: null, [DOT_STATE_GLYPH]: "none" },
  },
  label: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  /* No title yet: the label is a raw id, and mono makes it read as one. */
  idLabel: {
    fontFamily: font.mono,
    fontSize: prose.chip,
  },
  /* The same picture the app draws everywhere else: UserAvatar's squircle. */
  face: {
    width: mdSize.face,
    height: mdSize.face,
    flex: "none",
    borderRadius: radius.avatar,
    ["cornerShape"]: corner.squircle,
    objectFit: "cover",
    transform: mdSize.lift,
  },
  /* A face inside rendered markdown also wore the markdown picture's
     sizing, with its margin, edge and corner taken back off. */
  faceInMarkdown: {
    maxHeight: "none",
    marginBlock: 0,
    outlineWidth: 0,
    outlineStyle: "none",
    outlineColor: color.current,
    borderRadius: radius.avatar,
  },
  faceInCell: {
    display: "inline-block",
    verticalAlign: "middle",
  },
  initial: {
    display: "inline-grid",
    placeItems: "center",
    backgroundColor: color.active,
    color: color.dim,
    fontSize: prose.initial,
    lineHeight: prose.leadNone,
  },
  /* A commit sha stays in the monospace capsule it was written in; the
     dotted underline is the whole affordance. `data-commit-unknown` (set by
     the hover card) takes the promise back. */
  commit: {
    fontFamily: font.mono,
    fontSize: prose.code,
    padding: mdSize.codePad,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: mdColor.chipWash,
      ":hover": mdColor.chipWashHover,
      [LIGHT]: mdColor.chipWashLight,
      [LIGHT_HOVER]: mdColor.chipWashHoverLight,
    },
    color: { default: mdColor.chipInk, [LIGHT]: mdColor.chipInkLight },
    cursor: { default: "pointer", ":is([data-commit-unknown])": "text" },
    textDecorationLine: {
      default: "underline",
      ":is([data-commit-unknown])": "none",
    },
    textDecorationStyle: { default: "dotted", ":hover": "solid" },
    textDecorationColor: {
      default: mdColor.underline40,
      ":hover": mdColor.underline55,
    },
    textUnderlineOffset: space.s2,
    transitionProperty: "background",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    outlineWidth: { default: null, ":focus-visible": stroke.double },
    outlineStyle: { default: null, ":focus-visible": "solid" },
    outlineColor: { default: null, ":focus-visible": color.accentInk },
    outlineOffset: { default: null, ":focus-visible": focus.offset },
  },
});

/** The class strings the chip emitters write. */
export const CHIP = {
  asset: `asset-ref ${classString(chipStyles.base, chipStyles.asset)}`,
  assetIcon: classString(chipStyles.icon, chipStyles.assetIcon),
  session: `session-link ${classString(chipStyles.base, chipStyles.session)}`,
  sessionIcon: `session-link-icon ${classString(chipStyles.icon, chipStyles.sessionIcon)}`,
  sessionSvg: classString(chipStyles.svg, chipStyles.sessionSvg),
  sessionLabel: `session-link-label ${classString(chipStyles.label)}`,
  automation: `automation-link ${classString(chipStyles.base, chipStyles.session)}`,
  person: `person-chip ${classString(chipStyles.base, chipStyles.person)}`,
  pr: `pr-ref ${classString(chipStyles.base, chipStyles.pr)}`,
  prRepeat: `pr-ref pr-ref-repeat ${classString(chipStyles.base, chipStyles.pr, chipStyles.prRepeat)}`,
  issue: `issue-ref ${classString(chipStyles.base, chipStyles.pr)}`,
  icon: classString(chipStyles.icon),
  prIcon: classString(chipStyles.icon, chipStyles.prIcon),
  svg: classString(chipStyles.svg),
  label: classString(chipStyles.label),
  idLabel: classString(chipStyles.label, chipStyles.idLabel),
  commit: `commit-ref ${classString(chipStyles.commit)}`,
} as const;

/** A person chip's face: a picture, or the initial standing in for one.
 *  `markdown` is a face inside rendered markdown, which also wore the
 *  markdown picture's box; `cell` one inside a table cell. */
export function personFaceClass(
  kind: "image" | "initial",
  at: { markdown?: boolean; cell?: boolean } = {},
): string {
  const picture = kind === "image" && at.markdown;
  return classString(
    picture && mediaStyles.image,
    chipStyles.face,
    picture && chipStyles.faceInMarkdown,
    picture && at.cell && chipStyles.faceInCell,
    kind === "initial" && chipStyles.initial,
  );
}

/** The composer mirror's tints (lib/composer-highlight.ts). They paint only:
 *  colour, background, and washes drawn outside the box. Any font, padding
 *  or size change would desync the painted glyphs from the caret in the
 *  textarea behind them. */
export const composerTintStyles = stylex.create({
  code: {
    backgroundColor: {
      default: mdColor.cmpCode,
      [LIGHT]: mdColor.cmpCodeLight,
    },
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    color: { default: mdColor.cmpCodeInk, [LIGHT]: mdColor.chipInkLight },
  },
  fence: {
    backgroundColor: {
      default: mdColor.cmpFence,
      [LIGHT]: mdColor.cmpFenceLight,
    },
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    color: { default: mdColor.chipInk, [LIGHT]: mdColor.wellInkLight },
  },
  /* A `>` line reads as the blockquote it becomes once sent. */
  quote: {
    color: color.dim,
  },
  quoteMark: {
    color: color.faint,
  },
  /* A finished @-mention: a pill painted by a pseudo-element inset past the
     box, since the span may not take a pixel of padding. It reaches into the
     en space either side (MENTION_SPACE). */
  mention: {
    position: "relative",
    color: color.accentInk,
    "::before": {
      content: '""',
      position: "absolute",
      inset: mdSize.mentionReach,
      zIndex: -1,
      borderRadius: radius.capsule,
      ["cornerShape"]: corner.squircle,
      backgroundColor: { default: mdColor.accent12, [HOVER]: mdColor.accent22 },
    },
  },
  /* A selected image area: plain text to the model, one quiet reference in
     the draft. */
  imageAttachment: {
    paddingBlock: space.s2,
    paddingInline: 0,
    borderRadius: radius.capsule,
    ["cornerShape"]: corner.squircle,
    backgroundColor: mdColor.accent12,
    boxShadow: mdShadow.attachment,
    color: color.accentInk,
    boxDecorationBreak: "clone",
  },
  /* The `@` goes transparent and lends the face its slot. */
  at: {
    position: "relative",
    color: color.transparent,
    "::before": {
      content: '""',
      position: "absolute",
      left: mdSize.faceSlotLeft,
      top: mdSize.half50,
      width: mdSize.faceSlot,
      height: mdSize.faceSlot,
      transform: mdSize.centerY,
      borderRadius: radius.avatar,
      ["cornerShape"]: corner.squircle,
      backgroundImage: "var(--cmp-face)",
      backgroundPosition: "center",
      backgroundSize: "cover",
      backgroundRepeat: "no-repeat",
      backgroundColor: color.active,
      boxShadow: mdShadow.faceEdge,
    },
  },
  /* A session reference: the neutral wash the sent chip takes. Each line
     fragment gets its own capsule, and the 4px reach comes from two offset
     shadows rather than padding, which would move the glyphs after it. */
  session: {
    "--cmp-session-glyph": mdGlyph.session,
    paddingBlock: space.s2,
    paddingInline: 0,
    borderRadius: radius.capsule,
    ["cornerShape"]: corner.squircle,
    backgroundColor: { default: color.hover, [HOVER]: color.pressed },
    boxShadow: {
      default: mdShadow.sessionPill,
      [HOVER]: mdShadow.sessionPillHover,
    },
    boxDecorationBreak: "clone",
  },
  archived: {
    "--cmp-session-glyph": mdGlyph.archived,
  },
  /* The glyph, painted into the slot the `os-` / `bks-` prefix lends it. */
  sid: {
    position: "relative",
    color: color.transparent,
    "::before": {
      content: '""',
      position: "absolute",
      left: mdSize.half50,
      top: mdSize.half50,
      width: mdSize.sidGlyph,
      height: mdSize.sidGlyph,
      transform: mdSize.center,
      backgroundColor: color.dim,
      maskImage: "var(--cmp-session-glyph)",
      maskPosition: "center",
      maskSize: "contain",
      maskRepeat: "no-repeat",
    },
  },
  /* A named reference has no prefix to lend, so the projection reserves a
     slot (SESSION_GLYPH_SLOT). */
  titleGlyph: {
    position: "relative",
    color: color.transparent,
    "::before": {
      content: '""',
      position: "absolute",
      left: mdSize.half50,
      top: mdSize.half50,
      width: mdSize.titleGlyph,
      height: mdSize.titleGlyph,
      transform: mdSize.center,
      backgroundColor: color.dim,
      maskImage: "var(--cmp-session-glyph)",
      maskPosition: "center",
      maskSize: "contain",
      maskRepeat: "no-repeat",
    },
  },
});

/** The class strings composer-highlight.ts writes, after its `cmp-*` names. */
export const CMP = {
  code: classString(composerTintStyles.code),
  fence: classString(composerTintStyles.fence),
  quote: classString(composerTintStyles.quote),
  quoteMark: classString(composerTintStyles.quoteMark),
  mention: classString(composerTintStyles.mention),
  imageAttachment: classString(composerTintStyles.imageAttachment),
  at: classString(composerTintStyles.at),
  session: classString(composerTintStyles.session),
  sessionArchived: classString(
    composerTintStyles.session,
    composerTintStyles.archived,
  ),
  sid: classString(composerTintStyles.sid),
  titleGlyph: classString(composerTintStyles.titleGlyph),
} as const;
