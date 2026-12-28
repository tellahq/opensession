import * as stylex from "@stylexjs/stylex";
import {
  color,
  corner,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";

/**
 * The parts the Channels list pages share (activity, threads, search,
 * unreads, drafts): a conversation's name and meta, and the card its messages
 * sit in. components/channels/ConversationGroup.tsx puts them together.
 */
export const channelPage = stylex.create({
  /** The groups, one under the other. */
  groups: {
    display: "flex",
    flexDirection: "column",
    gap: space.s24,
    paddingBottom: space.s40,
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
    borderRadius: radius.card,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    padding: space.s4,
  },
  /** A message row inside the card. */
  cardRow: { borderRadius: radius.control, ["cornerShape"]: corner.squircle },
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
  pad48: { paddingBlock: space.s48 },
  /** An error inside a message card, on the messages' edge. */
  inCard: { paddingInline: space.s20, paddingBlock: space.s12 },
  /** The sidebar's empty list, as Sessions shows its own. */
  sidebarEmpty: {
    marginInline: space.s16,
    marginBlock: space.s32,
    paddingBlock: 0,
  },
});
