import {
  useRef,
  useState,
  type ReactElement,
  type RefObject,
  type ReactNode,
} from "react";
import * as stylex from "@stylexjs/stylex";
import { focusStyles } from "../../ui/focus-styles";
import {
  color,
  controlHeight,
  corner,
  leading,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { channelScale } from "../../lib/channels.stylex";
import { flushSync } from "react-dom";
import { useIsPhone } from "../../hooks/useIsPhone";
import {
  EMOJI_CATEGORIES,
  emojiSearch,
  type EmojiCategory,
  type EmojiEntry,
} from "../../lib/emoji";
import { frequentEmoji, parseHistory } from "../../lib/emoji-frequent";
import {
  noteEmojiUse,
  setSkinTone,
  useEmojiHistory,
  useSkinTone,
} from "../../lib/emoji-frequent-pref";
import {
  SKIN_TONES,
  TONE_SAMPLE,
  tonedChar,
  withSkinTone,
  type SkinTone,
} from "../../lib/emoji-skin";
import { Menu } from "../../ui/menu";
import { Input } from "../../ui/input";
import { ListRow } from "../../ui/list-row";
import { Popover } from "../../ui/popover";
import { Tooltip } from "../../ui/tooltip";
import {
  IconClock,
  IconHeart,
  IconLeaf,
  IconLightbulb,
  IconSmile,
  IconSparkle,
} from "../icons";
import { useCustomEmoji } from "../../lib/custom-emoji";

const CATEGORY_ICON = {
  frequent: <IconClock size={20} />,
  people: <IconSmile size={20} />,
  nature: <IconLeaf size={20} />,
  objects: <IconLightbulb size={20} />,
  symbols: <IconHeart size={20} />,
  custom: <IconSparkle size={20} />,
} satisfies Record<"frequent" | "custom" | EmojiCategory["id"], ReactNode>;

const TONE_NAMES: ReadonlyMap<SkinTone, string> = new Map([
  [1, "Default skin tone"],
  [2, "Light skin tone"],
  [3, "Medium-light skin tone"],
  [4, "Medium skin tone"],
  [5, "Medium-dark skin tone"],
  [6, "Dark skin tone"],
]);

function EmojiGrid({
  entries,
  tone,
  onPick,
}: {
  entries: EmojiEntry[];
  tone: SkinTone;
  /** Gets the entry as listed; the tone is the picker's to apply. */
  onPick: (entry: EmojiEntry) => void;
}) {
  return (
    // Slack's size: a 24px glyph in a ~36px cell, nine to a row (eight on a
    // phone, so each cell stays near a 44px target).
    <div {...stylex.props(styles.grid)}>
      {entries.map((entry) => (
        <ListRow
          key={entry.name}
          title={`:${entry.name}:`}
          aria-label={`:${entry.name}:`}
          variant="bare"
          xstyle={[styles.cell, focusStyles.ringInset]}
          onClick={() => onPick(entry)}
        >
          {entry.url ? (
            <img
              src={entry.url}
              alt=""
              loading="lazy"
              {...stylex.props(styles.custom)}
            />
          ) : (
            tonedChar(entry.char, tone)
          )}
        </ListRow>
      ))}
    </div>
  );
}

/**
 * Slack's emoji picker: category tabs and a search field over the grid, your
 * most used emoji first, then each category under its heading. A tab jumps
 * to its category and lights up as you scroll through it. Picking one closes
 * the picker and counts toward Frequently used. `trigger` is the button that
 * opens it.
 */
export function EmojiPicker({
  trigger,
  onPick,
  side = "top",
  align = "end",
  tooltip,
  open: openProp,
  onClose,
  anchor,
}: {
  /** The button that opens it; none for a picker only `open` shows. */
  trigger?: ReactElement;
  /** Opened from elsewhere, such as a keyboard shortcut. */
  open?: boolean;
  onClose?: () => void;
  /** Where it sits when it has no trigger. */
  anchor?: RefObject<HTMLElement | null>;
  /** Shown on hover over the trigger. */
  tooltip?: string;
  onPick: (entry: EmojiEntry) => void;
  side?: "top" | "bottom";
  align?: "start" | "end";
}) {
  const [ownOpen, setOpen] = useState(false);
  const open = openProp ?? ownOpen;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState("frequent");
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const phone = useIsPhone();
  const history = useEmojiHistory();
  const tone = useSkinTone();
  // Two full rows.
  // The workspace's own emoji: in Frequently used, and last, as in Slack.
  const custom = useCustomEmoji();
  const frequent = frequentEmoji(
    parseHistory(history),
    phone ? 16 : 18,
    custom,
  );
  const sections = [
    { id: "frequent" as const, label: "Frequently used", entries: frequent },
    ...EMOJI_CATEGORIES,
    ...(custom.length
      ? [{ id: "custom" as const, label: "Custom", entries: [...custom] }]
      : []),
  ];
  const searching = !!query.trim();
  const shown = searching ? emojiSearch(query, custom) : frequent;

  function close() {
    setOpen(false);
    onClose?.();
    setQuery("");
    setActive("frequent");
  }

  function pick(entry: EmojiEntry) {
    noteEmojiUse(entry);
    onPick(withSkinTone(entry, tone));
    close();
  }

  // The tab of the last section whose heading has scrolled to the top; the
  // last one once the list is scrolled to its end.
  function followScroll() {
    const el = scrollRef.current;
    if (!el || searching) return;
    const nodes = [...el.querySelectorAll<HTMLElement>("[data-section]")];
    let current = nodes[0]?.dataset.section ?? "frequent";
    for (const node of nodes)
      if (node.offsetTop <= el.scrollTop + 8)
        current = node.dataset.section ?? current;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2)
      current = nodes.at(-1)?.dataset.section ?? current;
    setActive(current);
  }

  function jump(id: string) {
    // Leave a search first, so the sections are there to scroll to.
    if (searching) flushSync(() => setQuery(""));
    const el = scrollRef.current;
    const node = el?.querySelector<HTMLElement>(
      `[data-section="${CSS.escape(id)}"]`,
    );
    if (el && node) el.scrollTop = node.offsetTop;
    setActive(id);
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => (next ? setOpen(true) : close())}
    >
      {!trigger ? null : tooltip ? (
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
        anchor={anchor}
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
              pick(shown[0]);
            }
          }}
        />
        <div
          role="group"
          aria-label="Categories"
          {...stylex.props(styles.tabs)}
        >
          {sections.map((section) => (
            <Tooltip key={section.id} label={section.label}>
              <ListRow
                aria-label={section.label}
                aria-current={
                  !searching && active === section.id ? "true" : undefined
                }
                variant="bare"
                xstyle={[styles.cell, styles.tab, focusStyles.ringInset]}
                onClick={() => jump(section.id)}
              >
                {CATEGORY_ICON[section.id]}
              </ListRow>
            </Tooltip>
          ))}
          <Menu.Root>
            <Tooltip label="Skin tone">
              <Menu.Trigger
                render={
                  <ListRow
                    aria-label={TONE_NAMES.get(tone)}
                    variant="bare"
                    xstyle={[
                      styles.cell,
                      styles.tab,
                      styles.toneTrigger,
                      focusStyles.ringInset,
                    ]}
                  />
                }
              >
                {tonedChar(TONE_SAMPLE, tone)}
              </Menu.Trigger>
            </Tooltip>
            <Menu.Popup align="end">
              {SKIN_TONES.map((option) => (
                <Menu.Item key={option} onClick={() => setSkinTone(option)}>
                  <span aria-hidden {...stylex.props(styles.toneGlyph)}>
                    {tonedChar(TONE_SAMPLE, option)}
                  </span>
                  <Menu.Label>{TONE_NAMES.get(option)}</Menu.Label>
                </Menu.Item>
              ))}
            </Menu.Popup>
          </Menu.Root>
        </div>
        <div
          ref={scrollRef}
          onScroll={followScroll}
          {...stylex.props(styles.scroll)}
        >
          {searching ? (
            shown.length ? (
              <EmojiGrid entries={shown} tone={tone} onPick={pick} />
            ) : (
              <p {...stylex.props(styles.none)}>No emoji match</p>
            )
          ) : (
            sections.map((section, index) => (
              <section
                key={section.id}
                data-section={section.id}
                aria-label={section.label}
              >
                <h3
                  {...stylex.props(
                    styles.heading,
                    index > 0 && styles.headingAfter,
                  )}
                >
                  {section.label}
                </h3>
                <EmojiGrid
                  entries={section.entries}
                  tone={tone}
                  onPick={pick}
                />
              </section>
            ))
          )}
        </div>
      </Popover.Popup>
    </Popover.Root>
  );
}

const styles = stylex.create({
  /** A workspace emoji's image, the size of the glyphs beside it. */
  custom: {
    width: channelScale.emojiPickerImage,
    height: channelScale.emojiPickerImage,
    objectFit: "contain",
  },
  /** Nine ~36px cells and their gaps, inside the window. */
  popup: {
    display: "flex",
    width: channelScale.emojiPopupWidth,
    maxWidth: channelScale.emojiPopupMax,
    flexDirection: "column",
    gap: space.s8,
    padding: space.s8,
  },
  /** Slack's hand at the end of the tabs: the skin tone choice. */
  toneTrigger: { marginLeft: "auto", fontSize: text.itemTitle },
  toneGlyph: { fontSize: text.itemTitle },
  tabs: {
    display: "flex",
    gap: space.s2,
    borderBottomWidth: stroke.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.dividerSoft,
    paddingBottom: space.s6,
  },
  scroll: {
    position: "relative",
    maxHeight: channelScale.emojiGridMaxHeight,
    overflowY: "auto",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(9, minmax(0, 1fr))",
      [media.phone]: "repeat(8, minmax(0, 1fr))",
    },
    gap: space.s2,
  },
  /** One emoji: a square of the list row's wash, at a glyph's size. */
  cell: {
    display: "flex",
    width: "100%",
    aspectRatio: "1 / 1",
    minWidth: 0,
    alignItems: "center",
    justifyContent: "center",
    textAlign: "left",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    padding: 0,
    fontSize: text.pageTitle,
    lineHeight: leading.none,
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
      ":is([aria-current])": color.selected,
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  /** A category: its glyph, lit while its section is in view. */
  tab: {
    width: { default: controlHeight.lg, [media.phone]: controlHeight.touch },
    height: { default: controlHeight.lg, [media.phone]: controlHeight.touch },
    aspectRatio: "auto",
    fontSize: null,
    color: { default: color.dim, ":is([aria-current=true])": color.fg },
  },
  /** Kept a bare `<p>` and `<h3>`: they keep their default margins. */
  none: {
    paddingBlock: space.s24,
    textAlign: "center",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  heading: {
    paddingInline: space.s4,
    paddingBottom: space.s4,
    paddingTop: 0,
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.dim,
  },
  headingAfter: { paddingTop: space.s8 },
});
