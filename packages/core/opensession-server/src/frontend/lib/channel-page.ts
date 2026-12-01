import * as stylex from "@stylexjs/stylex";
import {
  color,
  controlHeight,
  corner,
  media,
  motion,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";

/**
 * The parts the Channels list pages share (activity, threads, search,
 * unreads, drafts): a group's heading row naming the conversation, and the
 * card its messages sit in.
 */
export const channelPage = stylex.create({
  /** The groups, one under the other. */
  groups: {
    display: "flex",
    flexDirection: "column",
    gap: space.s24,
    paddingBottom: space.s40,
  },
  group: { display: "flex", flexDirection: "column", gap: space.s8 },
  /** The conversation a group is in: a list row that hugs its content.
   *  Pass it to a `variant="bare"` ListRow with `focusStyles.ringInset`. */
  groupHead: {
    display: "flex",
    width: "auto",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
    textAlign: "left",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s6,
    paddingBlock: space.s4,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  /** A heading row standing alone in its group's column. */
  hug: { alignSelf: "flex-start" },
  /** The heading row of the conversation that is open. */
  groupHeadCurrent: {
    backgroundColor: {
      default: color.selected,
      ":hover": { default: color.selected, [media.hover]: color.hover },
    },
  },
  groupTitle: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  groupMeta: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  /** The card a group's messages sit in. */
  card: {
    display: "flex",
    flexDirection: "column",
    borderRadius: radius.xl,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    padding: space.s4,
  },
  /** A message row inside the card. */
  cardRow: { borderRadius: radius.lg, ["cornerShape"]: corner.squircle },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
});

/**
 * How much air a loading, empty or error state takes where it stands in for
 * a part of a Channels page, passed as the state primitive's `xstyle`.
 */
export const channelState = stylex.create({
  pad8: { paddingBlock: space.s8 },
  pad24: { paddingBlock: space.s24 },
  pad32: { paddingBlock: space.s32 },
  pad48: { paddingBlock: space.s48 },
  /** An error inside a message card, on the card's inner edge. */
  inCard: { padding: space.s12 },
  /** The sidebar's empty list, as Sessions shows its own. */
  sidebarEmpty: {
    marginInline: space.s16,
    marginBlock: space.s32,
    paddingBlock: 0,
  },
});
