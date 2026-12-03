import * as stylex from "@stylexjs/stylex";
import { MARKDOWN } from "../lib/markdown-classes";
import { useEffect, useRef, useState } from "react";
import {
  formatToolDetail,
  toolDetail,
  toolDisplayName,
} from "@tellahq/opensession-protocol/tool-presentation";
import { channelPage } from "../lib/channel-page";
import { needsYouScale } from "../lib/pages.stylex";
import {
  messageClock,
  threadRows,
  type ThreadRow,
} from "../lib/session-thread";
import type { TranscriptEntry } from "../lib/types";
import { workSummaryTitle } from "../lib/work-summary";
import { focusStyles } from "../ui/focus-styles";
import { ListRow } from "../ui/list-row";
import {
  color,
  controlHeight,
  corner,
  font,
  geometry,
  leading,
  media,
  motion,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { IconChevronRight, IconRobot, IconWrench } from "./icons";
import { ClampedBody } from "./MessageBubble";
import { ModelMark } from "./ModelMark";
import { UserAvatar } from "./UserAvatar";

/**
 * A session's conversation laid out the way Channels lays out a thread
 * (ChannelMessageRow, ThreadsPage): each message under its author's face,
 * name and time, the first ask on top, "Show N more messages" for what sits
 * between, then the last messages. The agent's tool calls between two
 * messages are one quiet line that opens to the calls, so what was said and
 * what was done look different. A long message stops after a few lines
 * with a fade, so a card shows the end of the thread rather than one answer.
 */
export function SessionThread({
  sessionId,
  first,
  hidden,
  entries,
  person,
  agentName,
  onShowMore,
}: {
  sessionId: string;
  /** The ask that started the session, above the rest. */
  first: TranscriptEntry | null;
  /** Messages between `first` and `entries` that are not loaded. */
  hidden: number;
  entries: TranscriptEntry[];
  /** Who sent the person's messages. */
  person: string;
  /** What to call the agent that wrote a message, from its model. */
  agentName: (model: string | undefined) => string;
  onShowMore?: () => void;
}) {
  const rows = threadRows(entries);
  const lastMessage = rows.findLast((row) => row.kind === "message");
  const render = (row: ThreadRow, ask = false) =>
    row.kind === "work" ? (
      <WorkRow key={row.key} calls={row.calls} />
    ) : (
      <MessageRow
        key={row.entry.id}
        entry={row.entry}
        sessionId={sessionId}
        person={person}
        agentName={agentName}
        max={
          ask || row !== lastMessage
            ? needsYouStyles.ask
            : needsYouStyles.answer
        }
      />
    );
  // A goal or loop sends the same prompt every wake; the first ask and the
  // latest are then one message, shown once.
  const firstRow = rows[0];
  const repeated =
    !!first &&
    firstRow?.kind === "message" &&
    firstRow.entry.type === first.type &&
    firstRow.entry.content.trim() === first.content.trim();
  return (
    <>
      {first && !repeated && render({ kind: "message", entry: first }, true)}
      {hidden > 0 && (
        <ListRow
          variant="bare"
          onClick={onShowMore}
          xstyle={[styles.more, focusStyles.ringInset]}
        >
          Show {hidden} more {hidden === 1 ? "message" : "messages"}
        </ListRow>
      )}
      {rows.map((row) => render(row))}
    </>
  );
}

const needsYouStyles = stylex.create({
  ask: { maxHeight: needsYouScale.askMax },
  answer: { maxHeight: needsYouScale.answerMax },
});

function MessageRow({
  entry,
  sessionId,
  person,
  agentName,
  max,
}: {
  entry: TranscriptEntry;
  sessionId: string;
  person: string;
  agentName: (model: string | undefined) => string;
  max: stylex.StyleXStyles;
}) {
  const mine = entry.type === "user";
  const name = mine ? entry.sender || person : agentName(entry.model);
  return (
    <div {...stylex.props(styles.row, channelPage.cardRow)}>
      <div {...stylex.props(styles.gutter)}>
        {mine ? (
          <UserAvatar
            name={name}
            size={32}
            xstyle={styles.avatar}
            style={{ borderRadius: radius.md }}
          />
        ) : (
          <span {...stylex.props(styles.agent)} aria-hidden>
            {entry.model ? (
              <ModelMark id={entry.model} size={20} />
            ) : (
              <IconRobot size={20} />
            )}
          </span>
        )}
      </div>
      {/* `markdown-thread` is the hook the prose styles read
          (lib/markdown-classes THREAD): headings at the message's size. */}
      <div
        className={`markdown-thread ${stylex.props(styles.body, styles.text).className ?? ""}`}
      >
        <div {...stylex.props(styles.head)}>
          <span {...stylex.props(styles.author)}>{name}</span>
          <span {...stylex.props(styles.time)}>
            {messageClock(entry.timestamp)}
          </span>
        </div>
        <Clamp max={max}>
          <ClampedBody
            className={MARKDOWN}
            content={entry.content}
            entry={entry}
            sessionId={sessionId}
          />
        </Clamp>
      </div>
    </div>
  );
}

/** A message cut at `max` with a fade, and "Show more" while it is cut. */
function Clamp({
  max,
  children,
}: {
  max: stylex.StyleXStyles;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || open) return;
    const sync = () => setCut(element.scrollHeight - element.clientHeight > 1);
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    return () => observer.disconnect();
  }, [open]);
  return (
    <>
      <div
        ref={ref}
        {...stylex.props(
          !open && styles.clamp,
          !open && max,
          !open && cut && styles.faded,
        )}
      >
        {children}
      </div>
      {cut && !open && (
        <ListRow
          variant="bare"
          onClick={() => setOpen(true)}
          xstyle={[styles.showMore, focusStyles.ringInset]}
        >
          Show more
        </ListRow>
      )}
    </>
  );
}

/** The agent's tool calls between two messages: what it did, as a sentence,
 *  opening to each call. */
function WorkRow({ calls }: { calls: TranscriptEntry[] }) {
  const [open, setOpen] = useState(false);
  const summary = workSummaryTitle(calls) || "Worked";
  return (
    <div {...stylex.props(styles.workRow)}>
      <div {...stylex.props(styles.gutter, styles.workGutter)}>
        <IconWrench size={20} />
      </div>
      <div {...stylex.props(styles.body)}>
        <ListRow
          variant="bare"
          aria-expanded={open}
          onClick={() => setOpen((was) => !was)}
          xstyle={[styles.workToggle, focusStyles.ringInset]}
        >
          {summary}
          <IconChevronRight
            size={20}
            {...stylex.props(styles.chevron, open && styles.chevronOpen)}
          />
        </ListRow>
        {open && (
          <ol {...stylex.props(styles.calls)}>
            {calls.map((call) => {
              const detail = formatToolDetail(
                toolDetail(call.toolName ?? "", call.toolInput),
              );
              return (
                <li key={call.id} {...stylex.props(styles.call)}>
                  <span {...stylex.props(styles.callName)}>
                    {toolDisplayName(call.toolName)}
                  </span>
                  {detail && (
                    <span {...stylex.props(styles.callDetail)}>{detail}</span>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}

const fadeDown = `linear-gradient(to bottom, ${color.mask} 0, ${color.mask} calc(100% - ${geometry.fadeEdge}), transparent 100%)`;

// The row and gutter follow ChannelMessageRow's layout on Needs you's type:
// names and text at the item size, everything about them (time, work,
// links) one step down at the label size.
const styles = stylex.create({
  row: {
    display: "flex",
    gap: space.s8,
    paddingInline: space.s20,
    marginTop: space.s4,
    paddingTop: space.s8,
    paddingBottom: space.s4,
  },
  gutter: { width: needsYouScale.face, flexShrink: 0 },
  avatar: { marginTop: space.s2 },
  agent: {
    display: "grid",
    placeItems: "center",
    width: needsYouScale.face,
    height: needsYouScale.face,
    marginTop: space.s2,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.hover,
    color: color.dim,
  },
  body: { minWidth: 0, flex: "1 1 0%" },
  // Messages read at the item size on the reading line, so long answers
  // are not set solid and the clamps cut on a line.
  text: { fontSize: text.itemTitle, lineHeight: leading.body },
  head: { display: "flex", alignItems: "baseline", gap: space.s8 },
  // One line: a long name (a goal's) truncates, the time never wraps.
  author: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.itemTitle,
    lineHeight: leading.body,
    fontWeight: weight.strong,
    color: color.fg,
  },
  time: {
    flexShrink: 0,
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  clamp: { overflow: "hidden" },
  faded: { maskImage: fadeDown },
  showMore: {
    display: "flex",
    width: "auto",
    alignSelf: "flex-start",
    marginTop: space.s2,
    paddingBlock: space.s2,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    alignItems: "center",
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.link,
    textDecoration: {
      default: "none",
      ":hover": { default: "none", [media.hover]: "underline" },
    },
  },
  // Work is quieter than a message: no face, no name, a smaller line.
  workRow: {
    display: "flex",
    gap: space.s8,
    paddingInline: space.s20,
    paddingBlock: space.s4,
  },
  workGutter: {
    display: "flex",
    justifyContent: "center",
    paddingTop: space.s2,
    color: color.faint,
  },
  workToggle: {
    display: "inline-flex",
    width: "auto",
    alignItems: "center",
    gap: space.s2,
    minHeight: {
      default: controlHeight.xs,
      [media.phone]: controlHeight.touch,
    },
    paddingInline: space.s0,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: {
      default: color.dim,
      ":hover": { default: color.dim, [media.hover]: color.fg },
    },
  },
  chevron: { color: color.faint },
  chevronOpen: { transform: "rotate(90deg)" },
  calls: {
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
    margin: space.s0,
    paddingBlock: space.s4,
    paddingInline: space.s0,
    listStyle: "none",
  },
  call: {
    display: "flex",
    gap: space.s8,
    minWidth: 0,
    fontSize: text.label,
    color: color.faint,
  },
  callName: { flexShrink: 0, color: color.dim },
  callDetail: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: font.mono,
  },
  /** The messages between the first ask and the last ones, as ThreadsPage's
   *  "Show N more replies": a link on the message text's edge. */
  more: {
    display: "flex",
    width: "auto",
    minWidth: 0,
    alignSelf: "flex-start",
    alignItems: "center",
    textAlign: "left",
    marginBlock: space.s2,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    paddingTop: space.s4,
    paddingBottom: space.s4,
    paddingRight: space.s8,
    paddingLeft: needsYouScale.messageText,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.link,
    textDecoration: {
      default: "none",
      ":hover": { default: "none", [media.hover]: "underline" },
    },
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
  },
});
