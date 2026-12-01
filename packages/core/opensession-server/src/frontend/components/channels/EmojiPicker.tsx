import { useRef, useState, type ReactElement, type ReactNode } from "react";
import { cn } from "../../ui/cn";
import { flushSync } from "react-dom";
import { useIsPhone } from "../../hooks/useIsPhone";
import {
  EMOJI_CATEGORIES,
  emojiSearch,
  type EmojiCategory,
  type EmojiEntry,
} from "../../lib/emoji";
import { frequentEmoji, parseHistory } from "../../lib/emoji-frequent";
import { noteEmojiUse, useEmojiHistory } from "../../lib/emoji-frequent-pref";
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
} from "../icons";

const CATEGORY_ICON = {
  frequent: <IconClock size={20} />,
  people: <IconSmile size={20} />,
  nature: <IconLeaf size={20} />,
  objects: <IconLightbulb size={20} />,
  symbols: <IconHeart size={20} />,
} satisfies Record<"frequent" | EmojiCategory["id"], ReactNode>;

function EmojiGrid({
  entries,
  onPick,
}: {
  entries: EmojiEntry[];
  onPick: (entry: EmojiEntry) => void;
}) {
  return (
    // Slack's size: a 24px glyph in a ~36px cell, nine to a row (eight on a
    // phone, so each cell stays near a 44px target).
    <div className="grid grid-cols-9 gap-0.5 phone:grid-cols-8">
      {entries.map((entry) => (
        <ListRow
          key={entry.name}
          title={`:${entry.name}:`}
          aria-label={`:${entry.name}:`}
          className="aspect-square min-h-0 w-full items-center justify-center p-0 text-page-title leading-none"
          onClick={() => onPick(entry)}
        >
          {entry.char}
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
  const [active, setActive] = useState("frequent");
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const phone = useIsPhone();
  const history = useEmojiHistory();
  // Two full rows.
  const frequent = frequentEmoji(parseHistory(history), phone ? 16 : 18);
  const sections = [
    { id: "frequent" as const, label: "Frequently used", entries: frequent },
    ...EMOJI_CATEGORIES,
  ];
  const searching = !!query.trim();
  const shown = searching ? emojiSearch(query) : frequent;

  function close() {
    setOpen(false);
    setQuery("");
    setActive("frequent");
  }

  function pick(entry: EmojiEntry) {
    noteEmojiUse(entry);
    onPick(entry);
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
          className="flex gap-0.5 border-b border-divider-soft pb-1.5"
        >
          {sections.map((section) => (
            <Tooltip key={section.id} label={section.label}>
              <ListRow
                aria-label={section.label}
                aria-current={
                  !searching && active === section.id ? "true" : undefined
                }
                className="size-9 min-h-0 items-center justify-center p-0 text-dim aria-[current=true]:text-fg phone:size-11"
                onClick={() => jump(section.id)}
              >
                {CATEGORY_ICON[section.id]}
              </ListRow>
            </Tooltip>
          ))}
        </div>
        <div
          ref={scrollRef}
          onScroll={followScroll}
          className="relative max-h-80 overflow-y-auto"
        >
          {searching ? (
            shown.length ? (
              <EmojiGrid entries={shown} onPick={pick} />
            ) : (
              <p className="py-6 text-center text-meta text-faint">
                No emoji match
              </p>
            )
          ) : (
            sections.map((section, index) => (
              <section
                key={section.id}
                data-section={section.id}
                aria-label={section.label}
              >
                <h3
                  className={cn(
                    "px-1 pb-1 text-meta font-semibold text-dim",
                    index ? "pt-2" : "pt-0",
                  )}
                >
                  {section.label}
                </h3>
                <EmojiGrid entries={section.entries} onPick={pick} />
              </section>
            ))
          )}
        </div>
      </Popover.Popup>
    </Popover.Root>
  );
}
