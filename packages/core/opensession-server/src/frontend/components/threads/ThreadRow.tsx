import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import { fetchSessionOverview } from "../../lib/api/workspaces";
import { shortTime } from "../../lib/time";
import {
  threadState,
  threadStatusLine,
  type ThreadState,
} from "../../lib/session-threads";
import { sessionPrRefs } from "../../lib/session-prs";
import type { SessionPrRef, UnifiedSession } from "../../lib/types";
import { PrRefStagingMark, usePrRefStaging } from "../PrRefStagingMark";
import { focusStyles } from "../../ui/focus-styles";
import { UserAvatar } from "../UserAvatar";
import { ListRow } from "../../ui/list-row";
import { THREAD_DOT, threadStyles } from "./thread-classes";
import { Dot } from "../../ui/status";
import {
  color,
  corner,
  media,
  motion,
  radius,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";

const COLOR_TRANSITION =
  "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke";

const styles = stylex.create({
  /** The row and the preview link beside it share one hover wash. */
  frame: {
    display: "flex",
    minWidth: 0,
    alignItems: "flex-start",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    transitionProperty: COLOR_TRANSITION,
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
  },
  /** The row itself: the frame around it carries the hover wash, so the
   *  row's own stays off. */
  row: { flex: 1, backgroundColor: color.transparent },
  dot: { marginTop: space.s6 },
  text: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    flexDirection: "column",
    gap: space.s2,
  },
  title: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  status: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    color: color.dim,
  },
  tabular: { fontVariantNumeric: "tabular-nums" },
  added: { color: color.green },
  removed: { color: color.red },
  gist: { color: color.faint },
  trail: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s6,
    paddingTop: space.s2,
  },
  time: {
    fontSize: text.meta,
    fontVariantNumeric: "tabular-nums",
    color: color.faint,
  },
  staging: {
    marginTop: space.s4,
    marginRight: space.s4,
    flexShrink: 0,
  },
});

/** Summaries by `id:lastActivity`, so a thread is asked again only after it
 *  moved. Module-wide: the panel and the transcript cards share it. */
const summaries = new Map<string, Promise<string | null>>();

/** The first sentence of a thread's latest reply, plain text. */
export function replyGist(markdown: string, max = 96): string {
  const text = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`#>|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const sentence = text.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? text;
  return sentence.length > max ? `${sentence.slice(0, max - 1)}…` : sentence;
}

/**
 * The gist of what a thread last said, for threads that have stopped moving.
 * A running one says "Working" until it settles; asking every few seconds
 * would cost a transcript read per stream event.
 */
export function useThreadGist(
  thread: UnifiedSession,
  state: ThreadState,
): string | null {
  const key =
    state === "working" ? null : `${thread.id}:${thread.lastActivity}`;
  const [gist, setGist] = useState<{ key: string; text: string | null }>();
  useEffect(() => {
    if (!key) return;
    let request = summaries.get(key);
    if (!request) {
      request = fetchSessionOverview(thread.id)
        .then((overview) =>
          overview.lastMessage?.content
            ? replyGist(overview.lastMessage.content)
            : null,
        )
        .catch(() => null);
      summaries.set(key, request);
    }
    let live = true;
    void request.then((text) => {
      if (live) setGist({ key, text });
    });
    return () => {
      live = false;
    };
  }, [key, thread.id]);
  return key && gist?.key === key ? gist.text : null;
}

/** One thread: state dot, title, where it stands, who started it, when. */
export function ThreadRow({
  thread,
  starter: conversationStarter,
  onOpen,
}: {
  thread: UnifiedSession;
  /** Who started the conversation the thread belongs to. Their face is left
   *  off, so a face on a row means someone else started that thread. */
  starter?: string;
  onOpen?: (id: string) => void;
}) {
  const state = threadState(thread);
  const gist = useThreadGist(thread, state);
  const status = threadStatusLine(thread);
  const starter = thread.startedBy || thread.createdBy || "";
  const showStarter = !!starter && starter !== conversationStarter;
  const pr = threadPr(thread);
  const staging = usePrRefStaging(pr ? thread.id : undefined, pr ?? NO_PR);
  const diff =
    pr && (pr.additions || pr.deletions) && pr.state !== "MERGED"
      ? { additions: pr.additions ?? 0, deletions: pr.deletions ?? 0 }
      : null;
  return (
    // The preview link sits beside the row rather than inside it: the row is
    // a button, and links and buttons do not nest.
    <div {...stylex.props(styles.frame)}>
      <ListRow
        variant="bare"
        onClick={() => onOpen?.(thread.id)}
        title={thread.title}
        className={
          stylex.props(threadStyles.row, styles.row, focusStyles.ringInset)
            .className
        }
      >
        <Dot
          tone={THREAD_DOT[state]}
          className={
            stylex.props(
              styles.dot,
              state === "working" && threadStyles.dotWorking,
            ).className
          }
        />
        <span {...stylex.props(styles.text)}>
          <span {...stylex.props(styles.title)}>{thread.title}</span>
          <span {...stylex.props(styles.status)}>
            {status}
            {diff && (
              <span {...stylex.props(styles.tabular)}>
                {" · "}
                <span {...stylex.props(styles.added)}>
                  +{diff.additions}
                </span>{" "}
                <span {...stylex.props(styles.removed)}>−{diff.deletions}</span>
              </span>
            )}
            {gist && <span {...stylex.props(styles.gist)}> · {gist}</span>}
          </span>
        </span>
        <span {...stylex.props(styles.trail)}>
          {showStarter && <UserAvatar name={starter} size={16} edge={false} />}
          <span {...stylex.props(styles.time)}>
            {shortTime(thread.lastActivity)}
          </span>
        </span>
      </ListRow>
      {staging && (
        <PrRefStagingMark
          staging={staging}
          number={pr?.number}
          className={stylex.props(styles.staging).className}
        />
      )}
    </div>
  );
}

const NO_PR: SessionPrRef = { repo: "", branch: "", source: "primary" };

/** The PR a thread opened itself: its own branch's first, else any it owns
 *  outright. Not one it merely shares with a sibling. */
function threadPr(thread: UnifiedSession): SessionPrRef | null {
  const own = sessionPrRefs(thread).filter(
    (ref) => ref.number != null && ref.source !== "discovered",
  );
  return own.find((ref) => ref.source === "primary") ?? own[0] ?? null;
}
