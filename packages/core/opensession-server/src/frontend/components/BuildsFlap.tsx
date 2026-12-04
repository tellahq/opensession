import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { SessionBuildWire } from "@tellahq/opensession-protocol/session";
import { BASE_PATH } from "../lib/base";
import { sessionPrRefs } from "../lib/session-prs";
import type { UnifiedSession } from "../lib/types";
import {
  buildVisual,
  hiddenBuildGroupKeys,
  isBuildLive,
  hideBuildGroup,
  hideKey,
  prBranchKeys,
  visibleBuildGroups,
  type BuildGroup,
  type RolloutApp,
} from "../lib/session-builds";
import * as stylex from "@stylexjs/stylex";
import {
  color,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import { buildsFlap } from "../lib/workspace.stylex";
import { composerFlap } from "../ui/composer-flap";
import { elapsedSince, formatDuration } from "../lib/time";
import { useSessionSocket } from "../hooks/useSessionSocket";
import { Button } from "../ui/button";
import { InlineAlert } from "../ui/state";
import { Tooltip } from "../ui/tooltip";
import { CheckStatusIcon } from "./CheckStatusIcon";
import { IconChevronDown, IconX } from "./icons";

const RESYNC_WHILE_LIVE_MS = 60_000;

/**
 * GitHub Actions runs and rollouts the session follows (server/
 * session-builds.ts): the CI of its branch and, once its PR merged, the
 * deploy of the merge commit. A branch with a PR leaves its CI to the
 * summary card's checks, so the flap does not say it twice. Fed from
 * webhooks by the server, so the hook loads the list on mount and follows
 * `session_builds` frames.
 *
 * Frames are not replayed: one sent while the socket was down, or while the
 * tab slept, is gone. So the hook loads the list again on every reconnect,
 * when the tab comes back into view, and now and then while a build runs.
 *
 * Shown as a flap tucked behind the composer, one summary row per commit,
 * rather than as a card in the transcript: a build is status, like the run
 * status flap, and its runs unfold only on request. Returns null when there
 * is nothing to show, so the phone composer can still rest as a pill.
 */
export function useBuildsFlap(
  session: UnifiedSession,
  connected: boolean,
): ReactNode {
  const sessionId = session.id;
  // Its PRs as the summary card reads them, flat primary fields included.
  const prBranches = useMemo(
    () => prBranchKeys(sessionPrRefs(session)),
    [session],
  );
  const { addHandler } = useSessionSocket();
  const [builds, setBuilds] = useState<SessionBuildWire[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [hidden, setHidden] = useState(() => hiddenBuildGroupKeys());
  const [reloads, setReloads] = useState(0);
  // Bumped by every frame: a load that started before a frame arrived is
  // older than what the card shows and must not replace it.
  const frameSeq = useRef(0);

  useEffect(() => {
    setBuilds([]);
    const off = addHandler((message) => {
      if (
        message.type === "session_builds" &&
        message.sessionId === sessionId
      ) {
        frameSeq.current++;
        setBuilds(message.builds);
      }
    });
    return off;
  }, [sessionId, addHandler]);

  useEffect(() => {
    if (!connected) return;
    let live = true;
    const seq = frameSeq.current;
    fetch(`${BASE_PATH}/api/builds?sessionId=${encodeURIComponent(sessionId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (live && body?.builds && seq === frameSeq.current)
          setBuilds(body.builds);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [sessionId, connected, reloads]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") setReloads((n) => n + 1);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  const groups = visibleBuildGroups(builds, hidden, now, prBranches);
  const anyLive = groups.some((g) => g.live);

  // A missed final frame would leave a build running forever: while one
  // runs, check the list once a minute.
  useEffect(() => {
    if (!anyLive || !connected) return;
    const timer = setInterval(
      () => setReloads((n) => n + 1),
      RESYNC_WHILE_LIVE_MS,
    );
    return () => clearInterval(timer);
  }, [anyLive, connected]);

  // One clock for every row: elapsed time while running, and ended groups
  // leaving after their window.
  useEffect(() => {
    if (!builds.length) return;
    const timer = setInterval(
      () => setNow(Date.now()),
      anyLive ? 1_000 : 30_000,
    );
    return () => clearInterval(timer);
  }, [builds.length, anyLive]);

  if (!groups.length) return null;
  return (
    <BuildsFlap
      groups={groups}
      now={now}
      onHide={(group) => {
        hideBuildGroup(group);
        setHidden((prev) => new Set(prev).add(hideKey(group)));
      }}
    />
  );
}

function BuildsFlap({
  groups,
  now,
  onHide,
}: {
  groups: BuildGroup[];
  now: number;
  onHide: (group: BuildGroup) => void;
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  return (
    <div {...stylex.props(composerFlap.flap)}>
      {groups.map((group, i) => (
        <BuildGroupFlap
          key={group.key}
          group={group}
          title={groupTitle(group, groups)}
          now={now}
          separated={i > 0}
          open={open.has(group.key)}
          onToggle={() =>
            setOpen((prev) => {
              const next = new Set(prev);
              if (!next.delete(group.key)) next.add(group.key);
              return next;
            })
          }
          onHide={() => onHide(group)}
        />
      ))}
    </div>
  );
}

/** "Checks" for a branch's CI, "Deploy" for a merge's rollout. Only when
 *  two groups would read the same does the repo or branch join it. */
function groupTitle(group: BuildGroup, groups: BuildGroup[]): string {
  const kind = (g: BuildGroup) => (g.prNumber != null ? "Deploy" : "Checks");
  const twins = groups.filter((g) => g !== group && kind(g) === kind(group));
  if (!twins.length) return kind(group);
  const repo = group.repo.split("/").pop() ?? group.repo;
  const sameRepo = twins.some(
    (g) => g.repo.toLowerCase() === group.repo.toLowerCase(),
  );
  const where = sameRepo ? (group.branch ?? group.sha.slice(0, 7)) : repo;
  return `${kind(group)} · ${where}`;
}

/** What a folded group says next to its glyph: the progress while it runs,
 *  else how it ended, in a word or two. */
function groupStatus(group: BuildGroup): string {
  const rows = [
    ...group.workflows,
    ...group.rollouts.flatMap((a) => a.targets),
  ];
  const count = (state: SessionBuildWire["state"]) =>
    rows.filter((r) => r.state === state).length;
  if (group.failed) return `${count("failure")} failed`;
  if (group.live) return `${count("success")} of ${rows.length}`;
  return count("cancelled") ? "Cancelled" : "Passed";
}

function BuildGroupFlap({
  group,
  title,
  now,
  separated,
  open,
  onToggle,
  onHide,
}: {
  group: BuildGroup;
  title: string;
  now: number;
  separated: boolean;
  open: boolean;
  onToggle: () => void;
  onHide: () => void;
}) {
  const visual = group.live ? "pending" : group.failed ? "failure" : "success";
  const status = groupStatus(group);
  return (
    // The summary row comes last so the runs unfold above it: the flap's
    // bottom is pinned to the composer, so the toggle stays where it was
    // clicked (same reasoning as ComposerAgents).
    <section
      {...stylex.props(styles.group, separated && styles.groupSeparated)}
      aria-label={title}
    >
      {open && (
        <div {...stylex.props(styles.runs)}>
          {group.workflows.length > 0 && (
            <ul {...stylex.props(styles.runList)}>
              {group.workflows.map((run) => (
                <WorkflowRow key={run.id} run={run} now={now} />
              ))}
            </ul>
          )}
          {group.rollouts.length > 0 && (
            <ul {...stylex.props(styles.runList)}>
              {group.rollouts.map((app) => (
                <RolloutRow key={app.app} app={app} now={now} />
              ))}
            </ul>
          )}
        </div>
      )}
      <div {...stylex.props(styles.summary)}>
        <Button
          variant="quiet"
          size="sm"
          // ui-audit-keep: a flap row's toggle holds its 16px glyph, title
          // and chevron so one hover plate wraps them, at the row's height.
          xstyle={composerFlap.toggle}
          icon={
            <span {...stylex.props(checkTone[visual])}>
              <CheckStatusIcon kind={visual} />
            </span>
          }
          iconTone="full"
          aria-expanded={open}
          aria-label={`${open ? "Hide" : "Show"} runs of ${title}`}
          onClick={onToggle}
          trailing={
            <span
              {...stylex.props(styles.chevron, !open && styles.chevronClosed)}
            >
              <IconChevronDown size={20} />
            </span>
          }
        >
          <span {...stylex.props(composerFlap.toggleLabel, styles.title)}>
            {title}
          </span>
        </Button>
        <span {...stylex.props(styles.truncate, styles.status)}>{status}</span>
        <Tooltip label="Close" side="top">
          <Button
            variant="quiet"
            size="sm"
            // Negative margins keep the touch target from growing the row.
            xstyle={styles.close}
            icon={<IconX size={20} />}
            aria-label="Close"
            onClick={onHide}
          />
        </Tooltip>
      </div>
    </section>
  );
}

/** A run's own line: the glyph already says how it is doing, so this is
 *  only the time, or the state when there is no time to give. */
function workflowStatus(run: SessionBuildWire, now: number): string {
  switch (run.state) {
    case "queued":
      return "Queued";
    case "running":
      return elapsedSince(Date.parse(run.startedAt), now);
    case "cancelled":
      return "Cancelled";
    case "success":
    case "failure":
      return run.endedAt
        ? (formatDuration(
            Date.parse(run.endedAt) - Date.parse(run.startedAt),
          ) ?? "")
        : "";
  }
}

function ExternalTitle({ url, text }: { url?: string; text: string }) {
  if (!url) return <span {...stylex.props(styles.runTitle)}>{text}</span>;
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      {...stylex.props(styles.runLink)}
    >
      {text}
    </a>
  );
}

function WorkflowRow({ run, now }: { run: SessionBuildWire; now: number }) {
  const visual = buildVisual(run.state);
  // Show the failed job as soon as one fails, before the run ends.
  const failedDetail =
    run.detail && (run.state === "failure" || (run.jobs?.failed ?? 0) > 0)
      ? run.detail
      : null;
  return (
    <li {...stylex.props(styles.run)}>
      <div {...stylex.props(styles.runHead)}>
        <span {...stylex.props(styles.statusGlyph, checkTone[visual])}>
          <CheckStatusIcon kind={visual} />
        </span>
        <ExternalTitle url={run.url} text={run.title} />
        <span {...stylex.props(styles.runStatus)}>
          {workflowStatus(run, now)}
        </span>
      </div>
      {failedDetail && (
        <InlineAlert appearance="plain" xstyle={styles.failure}>
          {failedDetail}
        </InlineAlert>
      )}
    </li>
  );
}

function RolloutRow({ app, now }: { app: RolloutApp; now: number }) {
  return (
    <li {...stylex.props(styles.rollout)}>
      <span {...stylex.props(styles.rolloutName)}>{app.app}</span>
      <span {...stylex.props(styles.rolloutTargets)}>
        {app.targets.map((target) => (
          <RolloutTarget key={target.id} target={target} now={now} />
        ))}
      </span>
    </li>
  );
}

function RolloutTarget({
  target,
  now,
}: {
  target: SessionBuildWire;
  now: number;
}) {
  const stale = target.state === "running" && !isBuildLive(target, now);
  const visual = stale ? "neutral" : buildVisual(target.state);
  const pill = stylex.props(styles.pill, !!target.url && styles.pillLink);
  const body = (
    <>
      <span {...stylex.props(styles.pillGlyph, checkTone[visual])}>
        <CheckStatusIcon kind={visual} />
      </span>
      {target.target}
    </>
  );
  const label = stale
    ? `No result reported for ${target.title} on ${target.target}`
    : target.detail || `${target.title} on ${target.target}`;
  return (
    <Tooltip label={label} side="top">
      {target.url ? (
        <a
          href={target.url}
          target="_blank"
          rel="noreferrer"
          {...pill}
          aria-label={label}
        >
          {body}
        </a>
      ) : (
        <span {...pill} aria-label={label}>
          {body}
        </span>
      )}
    </Tooltip>
  );
}

/** A check's glyph in its outcome's colour (`checkToneClass`). */
const checkTone = stylex.create({
  success: { color: color.green },
  failure: { color: color.red },
  pending: { color: color.yellow },
  skipped: { color: color.dim },
  neutral: { color: color.dim },
});

const styles = stylex.create({
  statusGlyph: { flexShrink: 0 },
  truncate: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  title: { color: color.fg },
  chevron: {
    display: "grid",
    flexShrink: 0,
    color: color.faint,
    transitionProperty: "rotate",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.standard,
  },
  // Ends at the close button, as the scripts flap's status does, so the
  // runs above line their times up with it.
  status: {
    flexGrow: 1,
    flexShrink: 0,
    textAlign: "end",
    fontSize: text.label,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  // Negative margins keep the touch target from growing the row.
  close: {
    marginBlock: { default: `-${space.s6}`, [media.phone]: `-${space.s12}` },
    marginInlineEnd: {
      default: `-${space.s4}`,
      [media.phone]: `-${space.s12}`,
    },
  },
  failure: { overflowWrap: "anywhere" },
  pill: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s6,
    borderRadius: radius.pill,
    ["cornerShape"]: "round",
    backgroundColor: color.hover,
    paddingInline: space.s8,
    paddingBlock: space.s2,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
    textDecorationLine: "none",
  },
  pillLink: {
    color: {
      default: color.dim,
      ":hover": { default: null, [media.hover]: color.fg },
    },
  },
  pillGlyph: { flexShrink: 0, scale: "75% 75%" },
  group: {
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
    gap: space.s10,
  },
  runs: {
    display: "flex",
    maxHeight: buildsFlap.runsHeight,
    flexDirection: "column",
    gap: space.s10,
    overflowY: "auto",
  },
  runList: {
    margin: 0,
    display: "flex",
    listStyleType: "none",
    flexDirection: "column",
    gap: space.s8,
    padding: 0,
  },
  summary: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
  },
  runTitle: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.fg,
  },
  runLink: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.fg,
    textDecorationLine: {
      default: "none",
      ":hover": {
        default: null,
        [media.hover]: "underline",
      },
    },
  },
  run: {
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
    gap: space.s2,
  },
  // The Button's icon gap, so run titles line up with the toggle's title.
  runHead: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s6,
  },
  runStatus: {
    marginLeft: "auto",
    flexShrink: 0,
    fontSize: text.label,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  rollout: {
    display: "flex",
    minWidth: 0,
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s12,
    rowGap: space.s6,
  },
  rolloutName: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.fg,
  },
  rolloutTargets: {
    marginLeft: "auto",
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s6,
  },
  groupSeparated: {
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderColor: color.line,
    paddingTop: space.s10,
  },
  chevronClosed: {
    rotate: "-90deg",
  },
});
