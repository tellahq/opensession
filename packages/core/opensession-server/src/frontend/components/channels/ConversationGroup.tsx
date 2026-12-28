import type { ComponentProps, ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import type { Conversation } from "../../lib/api/slack-channels";
import { channelPage } from "../../lib/channel-page";
import { channelScale } from "../../lib/channels.stylex";
import { focusStyles } from "../../ui/focus-styles";
import { ListRow } from "../../ui/list-row";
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
} from "../../ui/tokens.stylex";
import { ConversationGlyph } from "./ConversationList";

/**
 * One conversation on a Channels page (Activity, Unreads, Threads, Search):
 * its name over the card its messages sit in. The heading keeps the message
 * row's two columns, its glyph centred over the photos and its name on the
 * message text's edge, so the name reads as the label of what is under it.
 */
export function ConversationGroup({
  conversation,
  label,
  meta,
  stacked = false,
  mark,
  action,
  onOpen,
  children,
  ...section
}: Omit<ComponentProps<"section">, "className" | "style"> & {
  conversation: Pick<Conversation, "kind" | "name" | "avatarUrl" | "members">;
  label: string;
  /** What the group is about, in faint ink after the name. */
  meta?: ReactNode;
  /** Set `meta` on its own line under the name, for a line that can run long. */
  stacked?: boolean;
  /** A mark after the words, such as a "New" dot. */
  mark?: ReactNode;
  /** The group's own action, at the end of the heading. */
  action?: ReactNode;
  onOpen: () => void;
  /** The card's rows. */
  children: ReactNode;
}) {
  return (
    <section {...section} {...stylex.props(styles.group)}>
      <div {...stylex.props(styles.headRow)}>
        <ListRow
          onClick={onOpen}
          variant="bare"
          xstyle={[
            styles.head,
            !!section["aria-current"] && styles.headCurrent,
            focusStyles.ringInset,
          ]}
        >
          <span {...stylex.props(styles.glyph)}>
            <ConversationGlyph conversation={conversation} size={20} />
          </span>
          <span {...stylex.props(styles.words, stacked && styles.stacked)}>
            <span {...stylex.props(channelPage.groupTitle, styles.fit)}>
              {label}
            </span>
            {meta && (
              <span
                {...stylex.props(
                  channelPage.groupMeta,
                  channelPage.truncate,
                  styles.fit,
                )}
              >
                {meta}
              </span>
            )}
          </span>
          {mark}
        </ListRow>
        {action}
      </div>
      <div {...stylex.props(channelPage.card)}>{children}</div>
    </section>
  );
}

const styles = stylex.create({
  group: { display: "flex", flexDirection: "column", gap: space.s8 },
  headRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s8,
  },
  /** Hugs its words, so the wash is a label's and not a row's. */
  head: {
    display: "flex",
    width: "auto",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
    textAlign: "left",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingLeft: channelScale.cardMessageInset,
    paddingRight: space.s8,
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
  /** The heading of the conversation that J and K are on. */
  headCurrent: {
    backgroundColor: {
      default: color.selected,
      ":hover": { default: color.selected, [media.hover]: color.hover },
    },
  },
  /** The message row's photo column. */
  glyph: {
    display: "flex",
    width: controlHeight.lg,
    flexShrink: 0,
    justifyContent: "center",
  },
  /** The name, then its meta; the meta drops under the name when a narrow
   *  screen has no room for both. */
  words: {
    display: "flex",
    minWidth: 0,
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: space.s8,
    fontSize: text.meta,
    fontWeight: weight.regular,
  },
  stacked: { flexDirection: "column", flexWrap: "nowrap" },
  fit: { maxWidth: "100%" },
});
