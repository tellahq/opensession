import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ScriptRunWire } from "@tellahq/opensession-protocol/session";
import * as stylex from "@stylexjs/stylex";
import { BASE_PATH } from "../lib/base";
import { checkToneClass, type CheckVisual } from "../lib/pr-checks";
import { scriptRunsScale } from "../lib/script-runs.stylex";
import { elapsedSince, formatDuration, clockOptions } from "../lib/time";
import { hiddenScriptRunIds, hideScriptRun } from "../lib/hidden-script-runs";
import { useSessionSocket } from "../hooks/useSessionSocket";
import { Button } from "../ui/button";
import { composerFlap } from "../ui/composer-flap";
import { useConfirm } from "../ui/confirm";
import { InlineAlert } from "../ui/state";
import { sx } from "../ui/sx";
import {
  color,
  font,
  leading,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";
import { Tooltip } from "../ui/tooltip";
import { CheckStatusIcon } from "./CheckStatusIcon";
import { IconChevronDown, IconX } from "./icons";

/** An ended run stays on screen this long, so its outcome is seen. */
const ENDED_VISIBLE_MS = 5 * 60_000;
const OUTPUT_POLL_MS = 3_000;

/**
 * Script runs of this session (start_script, run_with_credential): long
 * scripts and migrations Open Session supervises. A run is status, like a
 * build, so it sits on a flap behind the composer with the builds and
 * workers, one line per run, its output unfolding on request. Runs keep
 * going through server restarts, so the flap is fed from the server's
 * registry, not from the turn: it loads the list on mount and follows
 * `script_runs` frames. Returns null when there is nothing to show, so the
 * phone composer can still rest as a pill.
 */
export function useScriptRunsFlap(sessionId: string): ReactNode {
  const { addHandler } = useSessionSocket();
  const [runs, setRuns] = useState<ScriptRunWire[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [hidden, setHidden] = useState(() => hiddenScriptRunIds());

  useEffect(() => {
    let live = true;
    setRuns([]);
    fetch(`${BASE_PATH}/api/scripts?sessionId=${encodeURIComponent(sessionId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (live && body?.runs) setRuns(body.runs);
      })
      .catch(() => {});
    const off = addHandler((message) => {
      if (message.type === "script_runs" && message.sessionId === sessionId)
        setRuns(message.runs);
    });
    return () => {
      live = false;
      off();
    };
  }, [sessionId, addHandler]);

  // Oldest first, and running runs last: the flap's bottom is the
  // composer, so what is still going stays next to it.
  const visible = runs
    .filter(
      (run) =>
        !hidden.has(run.id) &&
        (run.state === "running" ||
          (run.endedAt && now - Date.parse(run.endedAt) < ENDED_VISIBLE_MS)),
    )
    .sort(
      (a, b) =>
        Number(a.state === "running") - Number(b.state === "running") ||
        a.startedAt.localeCompare(b.startedAt),
    );
  const anyRunning = visible.some((run) => run.state === "running");

  // One clock for every row: elapsed time while running, and ended rows
  // leaving after their window.
  useEffect(() => {
    if (!visible.length) return;
    const timer = setInterval(
      () => setNow(Date.now()),
      anyRunning ? 1_000 : 30_000,
    );
    return () => clearInterval(timer);
  }, [visible.length, anyRunning]);

  if (!visible.length) return null;
  return (
    <section
      {...stylex.props(composerFlap.flap)}
      aria-label={`${visible.length} ${visible.length === 1 ? "script" : "scripts"}`}
    >
      {visible.map((run, i) => (
        <ScriptRunRow
          key={run.id}
          run={run}
          now={now}
          separated={i > 0}
          onHide={() => {
            hideScriptRun(run.id);
            setHidden((prev) => new Set(prev).add(run.id));
          }}
        />
      ))}
    </section>
  );
}

/** What the row says about a run, and its check glyph. */
interface RunOutcome {
  text: string;
  visual: CheckVisual;
}

function outcome(run: ScriptRunWire): RunOutcome {
  const took = run.endedAt
    ? formatDuration(Date.parse(run.endedAt) - Date.parse(run.startedAt))
    : null;
  const after = took ? ` · ${took}` : "";
  switch (run.state) {
    case "running":
      return { text: run.stopping ? "Stopping" : "", visual: "pending" };
    case "exited":
      return run.exitCode === 0
        ? { text: `Finished${after}`, visual: "success" }
        : {
            text: `Exit ${run.exitCode ?? "?"}${after}`,
            visual: "failure",
          };
    case "failed":
      return { text: "Couldn't run", visual: "failure" };
    case "timed_out":
      return { text: `Timed out${after}`, visual: "failure" };
    case "stopped":
      return { text: `Stopped${after}`, visual: "neutral" };
    case "revoked":
      return { text: "Credential revoked", visual: "failure" };
    case "lost":
      return { text: "Lost", visual: "failure" };
  }
}

function ScriptRunRow({
  run,
  now,
  separated,
  onHide,
}: {
  run: ScriptRunWire;
  now: number;
  /** A hairline above it, so an opened run's output reads as its own. */
  separated: boolean;
  onHide: () => void;
}) {
  const [confirm, confirmDialog] = useConfirm();
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const running = run.state === "running";
  const { text, visual } = outcome(run);
  // A running row counts up; the word is only for a run that is stopping.
  // The status stays short so it never squeezes the title away; a reason
  // the run failed waits in the opened row.
  const status = running
    ? [text, elapsedSince(Date.parse(run.startedAt), now)]
        .filter(Boolean)
        .join(" · ")
    : text;

  async function stop(): Promise<boolean> {
    setError(null);
    const res = await fetch(
      `${BASE_PATH}/api/scripts/${encodeURIComponent(run.id)}/stop`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId: run.sessionId }),
      },
    ).catch(() => null);
    if (!res?.ok) {
      const body = await res?.json().catch(() => null);
      setError(body?.error ? `Couldn't stop: ${body.error}` : "Couldn't stop.");
      return false;
    }
    return true;
  }

  function askStop() {
    confirm({
      title: "Stop this script?",
      description:
        "It's asked to stop now and killed after 10 seconds. Work it already did stays done.",
      confirmLabel: "Stop",
      destructive: true,
      onConfirm: () => void stop(),
    });
  }

  // An ended row closes at once. A running one asks first, since closing
  // it could mean either "out of my way" or "I'm done with this script".
  function close() {
    if (running && !run.stopping)
      confirm({
        title: "Hide this script?",
        description:
          "It's still running. Hide it and let it finish, or stop it too.",
        alternative: { label: "Hide", onClick: onHide },
        confirmLabel: "Hide and stop",
        destructive: true,
        onConfirm: () => void stop().then((ok) => ok && onHide()),
      });
    else onHide();
  }

  return (
    // The summary row comes last so the output unfolds above it: the flap's
    // bottom is pinned to the composer, so the toggle stays where it was
    // clicked (as on the builds flap).
    <div {...stylex.props(styles.stack, separated && styles.separated)}>
      {open && (
        <ScriptRunDetail
          run={run}
          onStop={running && !run.stopping ? askStop : null}
        />
      )}
      <div {...stylex.props(styles.row)}>
        <span {...sx(styles.fixed, checkToneClass(visual))}>
          <CheckStatusIcon kind={visual} />
        </span>
        <Button
          variant="quiet"
          size="sm"
          // The title is the toggle, its chevron trailing as on a work
          // fold. Negative margins keep the touch target from growing the
          // row.
          xstyle={styles.toggle}
          aria-expanded={open}
          aria-label={`${open ? "Hide" : "Show"} output of ${run.title}`}
          onClick={() => setOpen((value) => !value)}
          trailing={
            <span
              {...stylex.props(styles.chevron)}
              style={open ? undefined : { rotate: "-90deg" }}
            >
              <IconChevronDown size={20} />
            </span>
          }
        >
          <span {...stylex.props(styles.truncate, styles.title)}>
            {run.title}
          </span>
        </Button>
        <span {...stylex.props(styles.truncate, styles.status)} title={status}>
          {status}
        </span>
        <Tooltip label="Close" side="top">
          <Button
            variant="quiet"
            size="sm"
            xstyle={styles.close}
            icon={<IconX size={20} />}
            aria-label="Close"
            onClick={close}
          />
        </Tooltip>
      </div>
      {error && <InlineAlert appearance="plain">{error}</InlineAlert>}
      {confirmDialog}
    </div>
  );
}

/** What an opened row shows: credential use, the end of the log, and the
 *  command with its deadline and a stop. */
function ScriptRunDetail({
  run,
  onStop,
}: {
  run: ScriptRunWire;
  onStop: (() => void) | null;
}) {
  const stopsBy = new Date(run.deadline).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    ...clockOptions(),
  });
  return (
    <div {...stylex.props(styles.stack)}>
      {run.error && run.state !== "running" && (
        <InlineAlert appearance="plain">{run.error}</InlineAlert>
      )}
      {run.credentials?.map((credential) => (
        <CredentialCalls key={credential.grantId} credential={credential} />
      ))}
      <ScriptOutput run={run} />
      <div {...stylex.props(styles.row)}>
        <span {...stylex.props(styles.truncate, styles.command)}>
          <span {...stylex.props(styles.mono)}>{run.command}</span>
          {onStop && ` · stops by ${stopsBy}`}
        </span>
        {onStop && (
          <Button variant="soft" size="sm" onClick={onStop}>
            Stop
          </Button>
        )}
      </div>
    </div>
  );
}

function CredentialCalls({
  credential,
}: {
  credential: NonNullable<ScriptRunWire["credentials"]>[number];
}) {
  const percent = credential.maxCalls
    ? Math.min(100, Math.floor((credential.calls / credential.maxCalls) * 100))
    : 0;
  return (
    <div {...stylex.props(styles.credential)}>
      <div {...stylex.props(styles.credentialLine)}>
        <span {...stylex.props(styles.truncate)}>{credential.service}</span>
        <span {...stylex.props(styles.fixed, styles.numbers)}>
          {credential.calls.toLocaleString()} of{" "}
          {credential.maxCalls.toLocaleString()} calls
          {credential.denied
            ? ` · ${credential.denied.toLocaleString()} refused`
            : ""}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={`${credential.service} calls`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        {...stylex.props(styles.meter)}
      >
        <div
          {...stylex.props(styles.meterFill)}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

/** The end of the log, refreshed while the run is going. Mounted only while
 *  the row is open. */
function ScriptOutput({ run }: { run: ScriptRunWire }) {
  const [output, setOutput] = useState<string | null>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const running = run.state === "running";

  useEffect(() => {
    let live = true;
    const load = () =>
      fetch(
        `${BASE_PATH}/api/scripts/${encodeURIComponent(run.id)}?sessionId=${encodeURIComponent(run.sessionId)}`,
      )
        .then((res) => (res.ok ? res.json() : null))
        .then((body) => {
          if (live && body?.run) setOutput(body.run.outputTail ?? "");
        })
        .catch(() => {});
    void load();
    if (!running) return () => void (live = false);
    const timer = setInterval(load, OUTPUT_POLL_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [run.id, run.sessionId, running]);

  // Follow the end, like a terminal.
  useEffect(() => {
    const pre = preRef.current;
    if (pre) pre.scrollTop = pre.scrollHeight;
  }, [output]);

  return (
    <pre ref={preRef} {...stylex.props(styles.output)}>
      {output === null ? "Loading…" : output.trim() ? output : "No output yet."}
    </pre>
  );
}

const styles = stylex.create({
  stack: {
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
    gap: space.s8,
  },
  row: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
  },
  fixed: { flexShrink: 0 },
  separated: {
    borderTopWidth: stroke.hairline,
    borderTopStyle: "solid",
    borderTopColor: color.line,
    paddingTop: space.s10,
  },
  truncate: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  // The title is the toggle: hung past its own padding so the words keep
  // the row's line, and its touch target doesn't grow the row.
  toggle: {
    minWidth: 0,
    flexShrink: 1,
    marginInlineStart: `calc(-1 * ${space.s6})`,
    marginBlock: {
      default: `calc(-1 * ${space.s6})`,
      [media.phone]: `calc(-1 * ${space.s12})`,
    },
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
  // Ends at the close button, as a build's summary does, so stacked runs
  // line their times up.
  status: {
    flexGrow: 1,
    flexShrink: 0,
    textAlign: "end",
    fontSize: text.label,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  close: {
    marginBlock: {
      default: `calc(-1 * ${space.s6})`,
      [media.phone]: `calc(-1 * ${space.s12})`,
    },
    marginInlineEnd: {
      default: `calc(-1 * ${space.s4})`,
      [media.phone]: `calc(-1 * ${space.s12})`,
    },
  },
  command: {
    flex: 1,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  mono: { fontFamily: font.mono },
  credential: {
    display: "flex",
    flexDirection: "column",
    gap: space.s6,
  },
  credentialLine: {
    display: "flex",
    minWidth: 0,
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: space.s12,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  numbers: { fontVariantNumeric: "tabular-nums" },
  meter: {
    height: space.s4,
    overflow: "hidden",
    borderRadius: radius.pill,
    backgroundColor: tint.fg8,
  },
  meterFill: {
    height: "100%",
    borderRadius: radius.pill,
    backgroundColor: color.fg,
    transitionProperty: { default: "width", [media.reducedMotion]: "none" },
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.long,
  },
  // The log tail: a code well that follows its end.
  output: {
    margin: 0,
    maxHeight: {
      default: scriptRunsScale.outputMax,
      [media.phone]: scriptRunsScale.outputMaxPhone,
    },
    overflow: "auto",
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
    borderRadius: radius.control,
    backgroundColor: color.codeWell,
    padding: space.s12,
    fontFamily: font.mono,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.codeWellInk,
  },
});
