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
  board: { display: "flex", flexDirection: "column", gap: space.s16 },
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

const SECTIONS = [
  { key: "waiting", label: "Needs you", dot: "waiting" },
  { key: "review", label: "To review", dot: "idle" },
  { key: "running", label: "Running", dot: "running" },
] as const satisfies ReadonlyArray<{
  key: "waiting" | "review" | "running";
  label: string;
  dot: StatusDotState;
}>;

/**
 * The top of the Desk: your other sessions by what they need from you, each
 * one a row that opens it. This is what the Desk coordinates, so it stands
 * where a normal session shows its history. It refreshes on its own, when the
 * window comes back, and whenever a Desk turn finishes (`refreshKey`).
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
  const total = (key: (typeof SECTIONS)[number]["key"]) =>
    state[key].length + state.more[key];
  const sections = SECTIONS.filter(({ key }) => state[key].length > 0);
  if (sections.length === 0)
    return (
      <p {...stylex.props(styles.note)}>
        Nothing needs you, and nothing is running.
      </p>
    );
  return (
    <div {...stylex.props(styles.board)}>
      {sections.map(({ key, label, dot }) => (
        <section key={key} {...stylex.props(styles.section)}>
          <h2 {...stylex.props(styles.label)}>
            {label}
            <span {...stylex.props(styles.count)}>{total(key)}</span>
          </h2>
          {state[key].slice(0, ROWS).map((item) => (
            <DeskBoardRow
              key={item.sessionId}
              item={item}
              dot={dot}
              onOpen={() => navigation.openSession(item.sessionId)}
            />
          ))}
          {total(key) > ROWS && (
            <p {...stylex.props(styles.more)}>{total(key) - ROWS} more</p>
          )}
        </section>
      ))}
    </div>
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
