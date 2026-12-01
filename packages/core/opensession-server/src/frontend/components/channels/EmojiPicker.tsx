import * as stylex from "@stylexjs/stylex";
import { useState, type ReactElement } from "react";
import { EMOJI, type EmojiEntry } from "../../lib/emoji";
import { Input } from "../../ui/input";
import { focusStyles } from "../../ui/focus-styles";
import {
  color,
  leading,
  corner,
  media,
  motion,
  radius,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { channelScale } from "../../lib/channels.stylex";
import { ListRow } from "../../ui/list-row";
import { Popover } from "../../ui/popover";
import { Tooltip } from "../../ui/tooltip";

function matches(query: string): EmojiEntry[] {
  const q = query.trim().toLowerCase().replace(/^:|:$/g, "");
  if (!q) return EMOJI;
  return EMOJI.filter(
    (entry) =>
      entry.name.includes(q) || entry.alias?.some((alias) => alias.includes(q)),
  );
}

/**
 * Slack's emoji picker, cut down: a search field over a grid. Picking one
 * closes it. `trigger` is the button that opens it.
 */
export function EmojiPicker({
  trigger,
  onPick,
  side = "top",
  align = "end",
  tooltip,
}: {
  trigger: ReactElement;
  /** Shown on hover over the trigger. */
  tooltip?: string;
  onPick: (entry: EmojiEntry) => void;
  side?: "top" | "bottom";
  align?: "start" | "end";
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const shown = matches(query);
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      {tooltip ? (
        <Tooltip label={tooltip}>
          <Popover.Trigger render={trigger} />
        </Tooltip>
      ) : (
        <Popover.Trigger render={trigger} />
      )}
      <Popover.Popup
        side={side}
        align={align}
        xstyle={styles.popup}
        aria-label="Emoji"
        initialFocus
      >
        <Input
          value={query}
          placeholder="Search all emoji"
          aria-label="Search emoji"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && shown[0]) {
              event.preventDefault();
              onPick(shown[0]);
              setOpen(false);
            }
          }}
        />
        {/* Slack's size: a 24px glyph in a ~36px cell, nine to a row (eight
          on a phone, so each cell stays near a 44px target). */}
        <div {...stylex.props(styles.grid)}>
          {shown.map((entry) => (
            <ListRow
              key={entry.name}
              title={`:${entry.name}:`}
              aria-label={`:${entry.name}:`}
              variant="bare"
              xstyle={[styles.cell, focusStyles.ringInset]}
              onClick={() => {
                onPick(entry);
                setOpen(false);
              }}
            >
              {entry.char}
            </ListRow>
          ))}
          {!shown.length && (
            <p {...stylex.props(styles.none)}>No emoji match</p>
          )}
        </div>
      </Popover.Popup>
    </Popover.Root>
  );
}

const styles = stylex.create({
  popup: {
    display: "flex",
    width: channelScale.emojiPopupWidth,
    maxWidth: channelScale.emojiPopupMax,
    flexDirection: "column",
    gap: space.s8,
    padding: space.s8,
  },
  grid: {
    display: "grid",
    maxHeight: channelScale.emojiGridMaxHeight,
    gridTemplateColumns: {
      default: "repeat(9, minmax(0, 1fr))",
      [media.phone]: "repeat(8, minmax(0, 1fr))",
    },
    gap: space.s2,
    overflowY: "auto",
  },
  /** One emoji: a square of the list row's wash, at a glyph's size. */
  cell: {
    display: "flex",
    width: "100%",
    aspectRatio: "1 / 1",
    minWidth: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    padding: 0,
    fontSize: text.pageTitle,
    lineHeight: leading.none,
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  none: {
    gridColumn: "1 / -1",
    paddingBlock: space.s24,
    textAlign: "center",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
});
