import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import type { EmojiCategoryId } from "../../../shared/slack-emoji";
import { useIsPhone } from "../../hooks/useIsPhone";
import type { EmojiEntry } from "../../lib/emoji";
import { loadEmojiCatalog, useEmojiCatalog } from "../../lib/emoji-catalog";
import {
  searchCatalog,
  TONE_HANDS,
  withTone,
  type PickerEmoji,
} from "../../lib/emoji-catalog-model";
import { frequentEmoji, parseHistory } from "../../lib/emoji-frequent";
import {
  noteEmojiUse,
  setEmojiTone,
  useEmojiHistory,
  useEmojiTone,
} from "../../lib/emoji-frequent-pref";
import { cn } from "../../ui/cn";
import { Input } from "../../ui/input";
import { ListRow } from "../../ui/list-row";
import { Popover } from "../../ui/popover";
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
  entries: PickerEmoji[];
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

const TONE_LABELS = [
  "Default",
  "Light",
  "Medium-light",
  "Medium",
  "Medium-dark",
  "Dark",
];

/** One emoji as the picker draws it: the character, or a custom image. */
function Glyph({ entry }: { entry: PickerEmoji }) {
  return entry.url ? (
    <img
      src={entry.url}
      alt=""
      loading="lazy"
      draggable={false}
      className="size-6 object-contain"
    />
  ) : (
    entry.char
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
  tone: number;
  /** The keyboard cursor's index in this section, or -1. */
  active: number;
  cellId: (section: SectionId, index: number) => string;
  onPick: (entry: PickerEmoji) => void;
  onHover: (section: SectionId, index: number) => void;
}) {
  return (
    // Slack's size: a 24px glyph in a ~36px cell, nine to a row (eight on a
    // phone, so each cell stays near a 44px target).
    <div className="grid grid-cols-9 gap-0.5 phone:grid-cols-8">
      {section.entries.map((entry, index) => (
        <ListRow
          key={entry.name}
          id={cellId(section.id, index)}
          // The search field drives the grid with arrow keys, so the cells
          // are not each a Tab stop.
          tabIndex={-1}
          data-active={index === active ? "" : undefined}
          title={`:${entry.name}:`}
          aria-label={`:${entry.name}:`}
          className="aspect-square min-h-0 w-full items-center justify-center p-0 text-page-title leading-none data-[active]:bg-hover"
          onPointerEnter={() => onHover(section.id, index)}
          onClick={() => onPick(entry)}
        >
          <Glyph entry={withTone(entry, tone)} />
        </ListRow>
      ))}
    </div>
  );
}

/**
 * Slack's emoji picker: a search field, category tabs, your most used emoji
 * first, then every standard emoji in Slack's categories and the
 * workspace's custom ones. A tab jumps to its category and lights up as you
 * scroll through it. Arrow keys move through the grid from the search
 * field and Enter picks; the strip at the bottom names the emoji under the
 * pointer or cursor and holds the skin tone. Picking closes the picker and
 * counts toward Frequently used. `trigger` is the button that opens it.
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
  const [active, setActive] = useState<SectionId>("frequent");
  const [cursor, setCursor] = useState<{
    section: SectionId;
    index: number;
  } | null>(null);
  const [toneOpen, setToneOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const baseId = useId();
  const phone = useIsPhone();
  const cols = phone ? 8 : 9;
  const catalog = useEmojiCatalog();
  const history = useEmojiHistory();
  const tone = useEmojiTone();
  const searching = !!query.trim();
  // Two full rows.
  const frequent = frequentEmoji(parseHistory(history), cols * 2, (name) =>
    catalog.byName.get(name),
  );
  const sections: Section[] = searching
    ? [
        {
          id: "results",
          label: "Search results",
          entries: searchCatalog(catalog, query),
        },
      ]
    : [
        { id: "frequent", label: "Frequently used", entries: frequent },
        ...catalog.categories,
      ];
  const tabs: Section[] = [
    { id: "frequent", label: "Frequently used", entries: frequent },
    ...catalog.categories,
  ];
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
    setQuery("");
    setActive("frequent");
    setCursor(null);
    setToneOpen(false);
  }

  function pick(entry: PickerEmoji) {
    noteEmojiUse(entry);
    onPick(withTone(entry, tone));
    close();
  }

  // The tab of the last section whose heading has scrolled to the top; the
  // last one once the list is scrolled to its end.
  function followScroll() {
    const el = scrollRef.current;
    if (!el || searching) return;
    // The rendered sections are `sections`, in order, so index them rather
    // than read an id back out of the DOM.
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
        if (next) {
          loadEmojiCatalog();
          setOpen(true);
        } else close();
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
        className="flex w-89 max-w-[calc(100vw-16px)] flex-col gap-2 p-2"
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
            if (scrollRef.current) scrollRef.current.scrollTop = 0;
          }}
          onKeyDown={onSearchKey}
        />
        {/* Ten tabs fit a desktop row at 32px; a phone keeps 44px targets
          and scrolls the row sideways. */}
        <div
          role="group"
          aria-label="Categories"
          className="flex shrink-0 gap-0.5 overflow-x-auto border-b border-divider-soft pb-1.5 [scrollbar-width:none]"
        >
          {tabs.map((tab) => (
            <Tooltip key={tab.id} label={tab.label}>
              <ListRow
                aria-label={tab.label}
                aria-current={
                  !searching && active === tab.id ? "true" : undefined
                }
                className="size-8 min-h-0 shrink-0 items-center justify-center p-0 text-dim aria-[current=true]:text-fg phone:size-11"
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
          className="relative max-h-80 overflow-y-auto"
        >
          {searching && !visible.length ? (
            <p className="py-6 text-center text-meta text-faint">
              No emoji match
            </p>
          ) : (
            sections.map((section, index) => (
              <section
                key={section.id}
                data-section={section.id}
                aria-label={section.label}
              >
                {!searching && (
                  <h3
                    className={cn(
                      "px-1 pb-1 text-meta font-semibold text-dim",
                      index ? "pt-2" : "pt-0",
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
        <div className="flex min-h-11 shrink-0 items-center gap-2 border-t border-divider-soft pt-2">
          {toneOpen ? (
            <div
              role="radiogroup"
              aria-label="Skin tone"
              className="flex flex-1 items-center gap-0.5"
            >
              {TONE_HANDS.map((hand, index) => (
                <Tooltip key={hand} label={TONE_LABELS[index]!}>
                  <ListRow
                    role="radio"
                    aria-checked={tone === index}
                    aria-label={TONE_LABELS[index]}
                    aria-current={tone === index ? "true" : undefined}
                    className="size-9 min-h-0 items-center justify-center p-0 text-dialog-title leading-none phone:size-11"
                    onClick={() => {
                      setEmojiTone(index);
                      setToneOpen(false);
                    }}
                  >
                    {hand}
                  </ListRow>
                </Tooltip>
              ))}
            </div>
          ) : (
            <>
              <span
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center text-page-title leading-none"
              >
                {current && <Glyph entry={withTone(current, tone)} />}
              </span>
              <span className="min-w-0 flex-1 truncate text-label">
                {current ? (
                  <span className="text-fg">:{current.name}:</span>
                ) : (
                  <span className="text-faint">Pick an emoji</span>
                )}
              </span>
              <Tooltip label="Skin tone">
                <ListRow
                  aria-label={`Skin tone: ${TONE_LABELS[tone]}`}
                  className="size-9 min-h-0 shrink-0 items-center justify-center p-0 text-dialog-title leading-none phone:size-11"
                  onClick={() => setToneOpen(true)}
                >
                  {TONE_HANDS[tone]}
                </ListRow>
              </Tooltip>
            </>
          )}
        </div>
      </Popover.Popup>
    </Popover.Root>
  );
}
