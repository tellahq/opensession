import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import { useNavigation } from "../hooks/useNavigation";
import {
  fetchDeskState,
  lastDeskState,
  type DeskBoardItem,
  type DeskBoardState,
} from "../lib/desk";
import { repoLabel } from "../lib/repo-label";
import { ListRow } from "../ui/list-row";
import { StatusDot, type StatusDotState } from "../ui/status";
import {
  color,
  controlHeight,
  leading,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";

/** How often an open Desk refreshes the board while nothing else asks it to. */
const POLL_MS = 15_000;
/** Rows per group: the board is a glance, the Desk can list the rest. */
const ROWS = 4;

const styles = stylex.create({
  // Holds the board's place while the first load is out, so the exchange
  // under it does not jump down when it lands.
  pending: { minHeight: controlHeight.touch },
  section: { display: "flex", flexDirection: "column", gap: space.s2 },
  // On the rows' own inset, so the label and the titles share one edge.
  label: {
    display: "flex",
    alignItems: "baseline",
    gap: space.s6,
    margin: space.s0,
    marginBottom: space.s4,
    paddingInline: space.s8,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.dim,
  },
  count: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  note: {
    margin: space.s0,
    paddingInline: space.s8,
    fontSize: text.label,
    color: color.faint,
  },
  more: {
    margin: space.s0,
    paddingInline: space.s8,
    paddingTop: space.s2,
    fontSize: text.meta,
    color: color.faint,
  },
  dot: {
    display: "grid",
    placeItems: "center",
    flexShrink: 0,
    width: controlHeight.xs,
    height: leading.box20,
  },
  body: { display: "flex", flexDirection: "column", flex: 1, minWidth: 0 },
  titleLine: {
    display: "flex",
    alignItems: "baseline",
    gap: space.s8,
    minWidth: 0,
  },
  title: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.itemTitle,
    lineHeight: leading.box20,
    color: color.fg,
  },
  meta: { flexShrink: 0, fontSize: text.meta, color: color.faint },
  question: {
    display: "-webkit-box",
    overflow: "hidden",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 2,
    fontSize: text.label,
    color: color.dim,
  },
});

/**
 * The top of the Hub (the Desk in code): the sessions waiting on you, each
 * one a row that opens it, so you can act on them from the chat below. It
 * refreshes on its own, when the window comes back, and whenever a Hub turn
 * finishes (`refreshKey`).
 */
export function DeskBoard({ refreshKey }: { refreshKey: unknown }) {
  const navigation = useNavigation();
  const [state, setState] = useState<DeskBoardState | null>(lastDeskState);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void refreshKey;
    const abort = new AbortController();
    const load = () =>
      fetchDeskState(abort.signal).then(
        (next) => {
          setState(next);
          setFailed(false);
        },
        () => {
          if (!abort.signal.aborted) setFailed(true);
        },
      );
    void load();
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, POLL_MS);
    const onVisible = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      abort.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refreshKey]);

  if (!state) {
    if (!failed)
      return <div {...stylex.props(styles.pending)} aria-busy="true" />;
    return <p {...stylex.props(styles.note)}>Couldn't load your sessions</p>;
  }
  // One group, as in the sidebar's Needs you: questions first, then
  // finished work you have not checked. What is running lives in the
  // sidebar's In progress, so it is not repeated here.
  const items: Array<{ item: DeskBoardItem; dot: StatusDotState }> = [
    ...state.waiting.map((item) => ({ item, dot: "waiting" as const })),
    ...state.review.map((item) => ({ item, dot: "idle" as const })),
  ];
  const total = items.length + state.more.waiting + state.more.review;
  if (total === 0)
    return <p {...stylex.props(styles.note)}>Nothing needs you right now.</p>;
  return (
    <section {...stylex.props(styles.section)}>
      <h2 {...stylex.props(styles.label)}>
        Needs you
        <span {...stylex.props(styles.count)}>{total}</span>
      </h2>
      {items.slice(0, ROWS).map(({ item, dot }) => (
        <DeskBoardRow
          key={item.sessionId}
          item={item}
          dot={dot}
          onOpen={() => navigation.openSession(item.sessionId)}
        />
      ))}
      {total > ROWS && (
        <p {...stylex.props(styles.more)}>{total - ROWS} more</p>
      )}
    </section>
  );
}

function DeskBoardRow({
  item,
  dot,
  onOpen,
}: {
  item: DeskBoardItem;
  dot: StatusDotState;
  onOpen: () => void;
}) {
  const meta = [
    item.repo ? repoLabel(item.repo) : "",
    item.pr ? `#${item.pr.number}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <ListRow onClick={onOpen} align={item.question ? undefined : "center"}>
      <span {...stylex.props(styles.dot)}>
        <StatusDot state={dot} />
      </span>
      <span {...stylex.props(styles.body)}>
        <span {...stylex.props(styles.titleLine)}>
          <span {...stylex.props(styles.title)}>{item.title}</span>
          {meta && <span {...stylex.props(styles.meta)}>{meta}</span>}
        </span>
        {item.question && (
          <span {...stylex.props(styles.question)}>{item.question.text}</span>
        )}
      </span>
    </ListRow>
  );
}
