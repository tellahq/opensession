import * as stylex from "@stylexjs/stylex";
import { useState } from "react";
import {
  formatToolDetail,
  toolDetail,
  toolDisplayName,
} from "@tellahq/opensession-protocol/tool-presentation";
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
  leading,
  media,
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
 * A session's conversation laid out as a Slack thread: each message under
 * its author's face, name and time, left aligned, and the agent's tool calls
 * between them as one quiet line that opens to the calls. Messages and work
 * look different on purpose, so a glance tells what was said from what was
 * done.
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
  const render = (row: ThreadRow) =>
    row.kind === "work" ? (
      <WorkRow key={row.key} calls={row.calls} />
    ) : (
      <MessageRow
        key={row.entry.id}
        entry={row.entry}
        sessionId={sessionId}
        person={person}
        agentName={agentName}
      />
    );
  return (
    <div {...stylex.props(styles.thread)}>
      {first && render({ kind: "message", entry: first })}
      {hidden > 0 && (
        <div {...stylex.props(styles.workRow)}>
          <div {...stylex.props(styles.gutter)} />
          <ListRow
            variant="bare"
            onClick={onShowMore}
            xstyle={[styles.more, focusStyles.ringInset]}
          >
            Show {hidden} more {hidden === 1 ? "message" : "messages"}
          </ListRow>
        </div>
      )}
      {rows.map(render)}
    </div>
  );
}

function MessageRow({
  entry,
  sessionId,
  person,
  agentName,
}: {
  entry: TranscriptEntry;
  sessionId: string;
  person: string;
  agentName: (model: string | undefined) => string;
}) {
  const mine = entry.type === "user";
  const name = mine ? entry.sender || person : agentName(entry.model);
  return (
    <div {...stylex.props(styles.row)}>
      <div {...stylex.props(styles.gutter)}>
        {mine ? (
          <UserAvatar
            name={name}
            size={36}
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
      <div {...stylex.props(styles.body)}>
        <div {...stylex.props(styles.head)}>
          <span {...stylex.props(styles.author)}>{name}</span>
          <span {...stylex.props(styles.time)}>
            {messageClock(entry.timestamp)}
          </span>
        </div>
        <ClampedBody
          className="markdown"
          content={entry.content}
          entry={entry}
          sessionId={sessionId}
        />
      </div>
    </div>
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

const styles = stylex.create({
  thread: { display: "flex", flexDirection: "column", paddingBlock: space.s4 },
  row: {
    display: "flex",
    gap: space.s8,
    paddingInline: space.s16,
    paddingTop: space.s8,
    paddingBottom: space.s6,
  },
  gutter: { width: controlHeight.lg, flexShrink: 0 },
  agent: {
    display: "grid",
    placeItems: "center",
    width: controlHeight.lg,
    height: controlHeight.lg,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.hover,
    color: color.dim,
  },
  body: { minWidth: 0, flex: "1 1 0%" },
  head: { display: "flex", alignItems: "baseline", gap: space.s8 },
  author: {
    fontSize: text.body,
    lineHeight: leading.body,
    fontWeight: weight.strong,
    color: color.fg,
  },
  time: {
    fontSize: text.meta,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  // Work is quieter than a message: no face, no name, a smaller line.
  workRow: {
    display: "flex",
    gap: space.s8,
    paddingInline: space.s16,
    paddingBlock: space.s2,
  },
  workGutter: {
    display: "flex",
    justifyContent: "center",
    paddingTop: space.s4,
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
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    fontSize: text.label,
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
    fontSize: text.meta,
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
  more: {
    alignSelf: "flex-start",
    width: "auto",
    paddingInline: space.s0,
    paddingBlock: space.s4,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.link,
    textDecoration: {
      default: "none",
      ":hover": { default: "none", [media.hover]: "underline" },
    },
  },
});
