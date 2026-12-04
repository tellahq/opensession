import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from "react";
import * as stylex from "@stylexjs/stylex";
import { flushSync } from "react-dom";
import type { EmojiCategoryId } from "../../../shared/slack-emoji";
import { useIsPhone } from "../../hooks/useIsPhone";
import { channelScale } from "../../lib/channels.stylex";
import { useCustomEmoji } from "../../lib/custom-emoji";
import type { EmojiEntry } from "../../lib/emoji";
import { loadEmojiCatalog, useEmojiCatalog } from "../../lib/emoji-catalog";
import { searchCatalog } from "../../lib/emoji-catalog-model";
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
import { focusStyles } from "../../ui/focus-styles";
import { Input } from "../../ui/input";
import { ListRow } from "../../ui/list-row";
import { Menu } from "../../ui/menu";
import { Popover } from "../../ui/popover";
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
import { Tooltip } from "../../ui/tooltip";
import {
  IconBall,
  IconClock,
  IconCup,
  IconFlag,
  IconHeart,
  IconLeaf,
  IconLightbulb,
  IconRocket,
  IconSmile,
  IconSparkle,
} from "../icons";

type SectionId = "frequent" | "results" | EmojiCategoryId;

interface Section {
  id: SectionId;
  label: string;
  entries: readonly EmojiEntry[];
}

const TAB_ICON = {
  frequent: <IconClock size={20} />,
  results: <IconClock size={20} />,
  people: <IconSmile size={20} />,
  nature: <IconLeaf size={20} />,
  food: <IconCup size={20} />,
  activities: <IconBall size={20} />,
  travel: <IconRocket size={20} />,
  objects: <IconLightbulb size={20} />,
  symbols: <IconHeart size={20} />,
  flags: <IconFlag size={20} />,
  custom: <IconSparkle size={20} />,
} satisfies Record<SectionId, ReactNode>;

const TONE_NAMES: ReadonlyMap<SkinTone, string> = new Map([
  [1, "Default skin tone"],
  [2, "Light skin tone"],
  [3, "Medium-light skin tone"],
  [4, "Medium skin tone"],
  [5, "Medium-dark skin tone"],
  [6, "Dark skin tone"],
]);

/** One emoji as the picker draws it: the character in the person's skin
 *  tone, or a workspace emoji's image. */
function Glyph({ entry, tone }: { entry: EmojiEntry; tone: SkinTone }) {
  return entry.url ? (
    <img
      src={entry.url}
      alt=""
      loading="lazy"
      draggable={false}
      {...stylex.props(styles.custom)}
    />
  ) : (
    tonedChar(entry.char, tone)
  );
}

function EmojiGrid({
  section,
  tone,
  active,
  cellId,
  onPick,
  onHover,
}: {
  section: Section;
  tone: SkinTone;
  /** The keyboard cursor's index in this section, or -1. */
  active: number;
  cellId: (section: SectionId, index: number) => string;
  /** Gets the entry as listed; the tone is the picker's to apply. */
  onPick: (entry: EmojiEntry) => void;
  onHover: (section: SectionId, index: number) => void;
}) {
  return (
    // Slack's size: a 24px glyph in a ~36px cell, nine to a row (eight on a
    // phone, so each cell stays near a 44px target).
    <div {...stylex.props(styles.grid)}>
      {section.entries.map((entry, index) => (
        <ListRow
          key={entry.name}
          id={cellId(section.id, index)}
          // The search field drives the grid with arrow keys, so the cells
          // are not each a Tab stop.
          tabIndex={-1}
          title={`:${entry.name}:`}
          aria-label={`:${entry.name}:`}
          variant="bare"
          xstyle={[
            styles.cell,
            index === active && styles.cellActive,
            focusStyles.ringInset,
          ]}
          onPointerEnter={() => onHover(section.id, index)}
          onClick={() => onPick(entry)}
        >
          <Glyph entry={entry} tone={tone} />
        </ListRow>
      ))}
    </div>
  );
}

/**
 * Slack's emoji picker: a search field, category tabs, your most used emoji
 * first, then every standard emoji in Slack's categories and the
 * workspace's own. A tab jumps to its category and lights up as you scroll
 * through it. Arrow keys move through the grid from the search field and
 * Enter picks; the strip at the bottom names the emoji under the pointer or
 * cursor and holds the skin tone. Picking closes the picker and counts
 * toward Frequently used. `trigger` is the button that opens it.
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
  const [active, setActive] = useState<SectionId>("frequent");
  const [cursor, setCursor] = useState<{
    section: SectionId;
    index: number;
  } | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const baseId = useId();
  const phone = useIsPhone();
  const cols = phone ? 8 : 9;
  const catalog = useEmojiCatalog();
  const history = useEmojiHistory(open);
  const tone = useSkinTone();
  // The workspace's own emoji: in Frequently used, and last, as in Slack.
  const custom = useCustomEmoji();
  const searching = !!query.trim();
  // Two full rows.
  const frequent = frequentEmoji(
    parseHistory(history),
    cols * 2,
    custom,
    (name) => catalog.byName.get(name),
  );
  const tabs: Section[] = [
    { id: "frequent", label: "Frequently used", entries: frequent },
    ...catalog.categories,
    ...(custom.length
      ? [{ id: "custom" as const, label: "Custom", entries: custom }]
      : []),
  ];
  const sections: Section[] = searching
    ? [
        {
          id: "results",
          label: "Search results",
          entries: searchCatalog(catalog, query, custom),
        },
      ]
    : tabs;
  const visible = sections.filter((section) => section.entries.length);
  const current = cursor
    ? sections.find((section) => section.id === cursor.section)?.entries[
        cursor.index
      ]
    : undefined;

  function cellId(section: SectionId, index: number) {
    return `${baseId}-${section}-${index}`;
  }

  function close() {
    setOpen(false);
    onClose?.();
    setQuery("");
    setActive("frequent");
    setCursor(null);
  }

  function pick(entry: EmojiEntry) {
    noteEmojiUse(entry);
    onPick(withSkinTone(entry, tone));
    close();
  }

  // The tab of the last section whose heading has scrolled to the top; the
  // last one once the list is scrolled to its end. The rendered sections
  // are `sections`, in order, so index them rather than read ids back.
  function followScroll() {
    const el = scrollRef.current;
    if (!el || searching) return;
    const nodes = [...el.querySelectorAll<HTMLElement>("[data-section]")];
    let at = 0;
    nodes.forEach((node, index) => {
      if (node.offsetTop <= el.scrollTop + 8) at = index;
    });
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2)
      at = nodes.length - 1;
    const section = sections[at];
    if (section) setActive(section.id);
  }

  function jump(id: SectionId) {
    // Leave a search first, so the sections are there to scroll to.
    if (searching)
      flushSync(() => {
        setQuery("");
        setCursor(null);
      });
    const el = scrollRef.current;
    const node = el?.querySelector<HTMLElement>(
      `[data-section="${CSS.escape(id)}"]`,
    );
    if (el && node) el.scrollTop = node.offsetTop;
    setActive(id);
  }

  function moveTo(section: SectionId, index: number) {
    setCursor({ section, index });
    document
      .getElementById(cellId(section, index))
      ?.scrollIntoView({ block: "nearest" });
  }

  // Arrow keys walk the grid row by row, crossing from one section's last
  // row into the next section's first at the same column.
  function move(rows: number, steps: number) {
    if (!visible.length) return;
    let at = visible.findIndex((section) => section.id === cursor?.section);
    if (!cursor || at < 0) {
      if (rows > 0 || steps > 0) moveTo(visible[0]!.id, 0);
      return;
    }
    let index = cursor.index;
    const length = (i: number) => visible[i]!.entries.length;
    if (steps) {
      index += steps;
      if (index < 0) {
        if (at === 0) index = 0;
        else index = length(--at) - 1;
      } else if (index >= length(at)) {
        if (at === visible.length - 1) index = length(at) - 1;
        else {
          at++;
          index = 0;
        }
      }
    } else {
      const col = index % cols;
      const row = Math.floor(index / cols) + rows;
      if (row < 0) {
        if (at === 0) return;
        at--;
        const last = Math.floor((length(at) - 1) / cols);
        index = Math.min(last * cols + col, length(at) - 1);
      } else if (row * cols >= length(at)) {
        if (at === visible.length - 1) return;
        at++;
        index = Math.min(col, length(at) - 1);
      } else index = Math.min(row * cols + col, length(at) - 1);
    }
    moveTo(visible[at]!.id, index);
  }

  function onSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    const sideways = event.key === "ArrowLeft" || event.key === "ArrowRight";
    // Left and Right move the caret until the cursor is in the grid.
    if (sideways && !cursor) return;
    if (event.key === "ArrowDown") move(1, 0);
    else if (event.key === "ArrowUp") move(-1, 0);
    else if (event.key === "ArrowRight") move(0, 1);
    else if (event.key === "ArrowLeft") move(0, -1);
    else if (event.key === "Enter") {
      const target = current ?? visible[0]?.entries[0];
      if (target) pick(target);
    } else return;
    event.preventDefault();
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) return close();
        loadEmojiCatalog();
        setOpen(true);
      }}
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
          aria-activedescendant={
            cursor ? cellId(cursor.section, cursor.index) : undefined
          }
          onChange={(event) => {
            setQuery(event.target.value);
            setCursor(null);
            setActive("frequent");
            if (scrollRef.current) scrollRef.current.scrollTop = 0;
          }}
          onKeyDown={onSearchKey}
        />
        <div
          role="group"
          aria-label="Categories"
          {...stylex.props(styles.tabs)}
        >
          {tabs.map((tab) => (
            <Tooltip key={tab.id} label={tab.label}>
              <ListRow
                aria-label={tab.label}
                aria-current={
                  !searching && active === tab.id ? "true" : undefined
                }
                variant="bare"
                xstyle={[styles.cell, styles.tab, focusStyles.ringInset]}
                onClick={() => jump(tab.id)}
              >
                {TAB_ICON[tab.id]}
              </ListRow>
            </Tooltip>
          ))}
        </div>
        <div
          ref={scrollRef}
          onScroll={followScroll}
          {...stylex.props(styles.scroll)}
        >
          {searching && !visible.length ? (
            <p {...stylex.props(styles.none)}>No emoji match</p>
          ) : (
            sections.map((section, index) => (
              <section
                key={section.id}
                data-section={section.id}
                aria-label={section.label}
              >
                {!searching && (
                  <h3
                    {...stylex.props(
                      styles.heading,
                      index > 0 && styles.headingAfter,
                    )}
                  >
                    {section.label}
                  </h3>
                )}
                <EmojiGrid
                  section={section}
                  tone={tone}
                  active={cursor?.section === section.id ? cursor.index : -1}
                  cellId={cellId}
                  onPick={pick}
                  onHover={(id, at) => setCursor({ section: id, index: at })}
                />
              </section>
            ))
          )}
        </div>
        {/* Slack's preview strip: the emoji under the pointer or cursor,
          large, with its name, and the skin tone at the end. */}
        <div {...stylex.props(styles.strip)}>
          <span aria-hidden="true" {...stylex.props(styles.preview)}>
            {current && <Glyph entry={current} tone={tone} />}
          </span>
          <span {...stylex.props(styles.previewName)}>
            {current ? (
              `:${withSkinTone(current, tone).name}:`
            ) : (
              <span {...stylex.props(styles.previewHint)}>Pick an emoji</span>
            )}
          </span>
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
  toneTrigger: { flexShrink: 0, fontSize: text.itemTitle },
  toneGlyph: { fontSize: text.itemTitle },
  /** Ten tabs fit a desktop row at 32px; a phone keeps 44px targets and
   *  scrolls the row sideways. */
  tabs: {
    display: "flex",
    flexShrink: 0,
    gap: space.s2,
    overflowX: "auto",
    scrollbarWidth: "none",
    borderBottomWidth: stroke.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.dividerSoft,
    paddingBottom: space.s6,
  },
  scroll: {
    position: "relative",
    maxHeight: channelScale.emojiGridMaxHeight,
    overflowX: "hidden",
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
    // A sequence the system font cannot join draws wide; keep it in its
    // cell.
    overflow: "hidden",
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
  /** The keyboard cursor's cell, washed as if hovered. */
  cellActive: { backgroundColor: color.hover },
  /** A category: its glyph, lit while its section is in view. */
  tab: {
    flexShrink: 0,
    width: { default: controlHeight.md, [media.phone]: controlHeight.touch },
    height: { default: controlHeight.md, [media.phone]: controlHeight.touch },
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
  /** The preview strip under the grid, a hairline above it. */
  strip: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
    borderTopWidth: stroke.hairline,
    borderTopStyle: "solid",
    borderTopColor: color.dividerSoft,
    paddingTop: space.s6,
  },
  preview: {
    display: "flex",
    flexShrink: 0,
    width: controlHeight.lg,
    height: controlHeight.lg,
    alignItems: "center",
    justifyContent: "center",
    fontSize: text.pageTitle,
    lineHeight: leading.none,
  },
  previewName: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    color: color.fg,
  },
  previewHint: { color: color.faint },
});
