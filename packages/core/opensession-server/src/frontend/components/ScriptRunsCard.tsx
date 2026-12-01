import { useEffect, useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import type { ScriptRunWire } from "@tellahq/opensession-protocol/session";
import { BASE_PATH } from "../lib/base";
import { elapsedSince, formatDuration, clockOptions } from "../lib/time";
import { useSessionSocket } from "../hooks/useSessionSocket";
import { Button } from "../ui/button";
import { useConfirm } from "../ui/confirm";
import { Disclosure } from "../ui/disclosure";
import { Tooltip } from "../ui/tooltip";
import { IconX } from "./icons";
import { hiddenScriptRunIds, hideScriptRun } from "../lib/hidden-script-runs";
import { Dot, type DotTone, PulseDot } from "../ui/status";
import { InlineAlert } from "../ui/state";
import { scriptCardStyles } from "../lib/script-card-classes";
import { SELECTABLE } from "../ui/dialog-styles";
import {
  color,
  font,
  media,
  motion,
  radius,
  space,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";

/** An ended run stays on screen this long, so its outcome is seen. */
const ENDED_VISIBLE_MS = 5 * 60_000;
const OUTPUT_POLL_MS = 3_000;

/**
 * Script runs of this session (start_script, run_with_credential): long
 * scripts and migrations Open Session supervises. They keep running through
 * server restarts, so the card is fed from the server's registry, not from
 * the turn: it loads the list on mount and follows `script_runs` frames.
 */
export function ScriptRunsCard({ sessionId }: { sessionId: string }) {
  const { addHandler } = useSessionSocket();
  const [runs, setRuns] = useState<ScriptRunWire[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [hidden, setHidden] = useState(() => hiddenScriptRunIds());

  useEffect(() => {
    let live = true;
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

  // Oldest first, and running runs last: the card sits at the end of the
  // transcript, so what is still going stays next to the composer.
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
    <div {...stylex.props(styles.stack)}>
      {visible.map((run) => (
        <ScriptRunRow
          key={run.id}
          run={run}
          now={now}
          onHide={() => {
            hideScriptRun(run.id);
            setHidden((prev) => new Set(prev).add(run.id));
          }}
        />
      ))}
    </div>
  );
}

/** What the card says about a run, and the colour of its dot. */
interface RunOutcome {
  text: string;
  tone: Tone;
}

function outcome(run: ScriptRunWire): RunOutcome {
  const took = run.endedAt
    ? formatDuration(Date.parse(run.endedAt) - Date.parse(run.startedAt))
    : null;
  const after = took ? ` after ${took}` : "";
  switch (run.state) {
    case "running":
      return { text: run.stopping ? "Stopping" : "Running", tone: "running" };
    case "exited":
      return run.exitCode === 0
        ? { text: `Finished${after}`, tone: "ok" }
        : {
            text: `Exited with code ${run.exitCode ?? "?"}${after}`,
            tone: "bad",
          };
    case "failed":
      return { text: "Couldn't run", tone: "bad" };
    case "timed_out":
      return { text: `Hit its time limit${after}`, tone: "bad" };
    case "stopped":
      return { text: `Stopped${after}`, tone: "quiet" };
    case "revoked":
      return { text: "Stopped: its credential was revoked", tone: "bad" };
    case "lost":
      return { text: "Lost track of it", tone: "bad" };
  }
}

type Tone = "running" | "ok" | "bad" | "quiet";

const DOT: Record<Exclude<Tone, "running">, DotTone> = {
  ok: "green",
  bad: "red",
  quiet: "faint",
};

function ScriptRunRow({
  run,
  now,
  onHide,
}: {
  run: ScriptRunWire;
  now: number;
  onHide: () => void;
}) {
  const [confirm, confirmDialog] = useConfirm();
  const [error, setError] = useState<string | null>(null);
  const { text, tone } = outcome(run);
  const running = run.state === "running";
  const deadline = new Date(run.deadline);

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

  // An ended card closes at once. A running one asks first, since closing
  // it could mean either "out of my way" or "I'm done with this script".
  function close() {
    if (running && !run.stopping)
      confirm({
        title: "Close this card?",
        description:
          "The script is still running. Hide the card and let it finish, or stop it too.",
        alternative: { label: "Hide", onClick: onHide },
        confirmLabel: "Hide and stop",
        destructive: true,
        onConfirm: () => void stop().then((ok) => ok && onHide()),
      });
    else onHide();
  }

  return (
    <section
      {...stylex.props(scriptCardStyles.shell)}
      aria-label={`Script: ${run.title}`}
    >
      <div {...stylex.props(styles.head)}>
        {tone === "running" ? <PulseDot /> : <Dot tone={DOT[tone]} />}
        <span {...stylex.props(styles.title)}>{run.title}</span>
        {running && (
          <span {...stylex.props(styles.elapsed)}>
            {elapsedSince(Date.parse(run.startedAt), now)}
          </span>
        )}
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

      {/* `selectable`: supporting copy stays selectable (base.css). */}
      <p className={`${SELECTABLE} ${stylex.props(styles.summary).className}`}>
        {text}
        {running &&
          !run.stopping &&
          ` · stops by ${deadline.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", ...clockOptions() })}`}
        {run.error && !running ? ` · ${run.error}` : ""}
      </p>

      {run.credentials?.map((credential) => (
        <CredentialCalls key={credential.grantId} credential={credential} />
      ))}

      <Disclosure
        title="Output"
        actions={
          running && !run.stopping ? (
            <Button
              variant="soft"
              size="sm"
              onClick={() =>
                confirm({
                  title: "Stop this script?",
                  description:
                    "It's asked to stop now and killed after 10 seconds. Work it already did stays done.",
                  confirmLabel: "Stop",
                  destructive: true,
                  onConfirm: () => void stop(),
                })
              }
            >
              Stop
            </Button>
          ) : undefined
        }
      >
        <ScriptOutput run={run} />
      </Disclosure>

      {error && <InlineAlert appearance="plain">{error}</InlineAlert>}
      {confirmDialog}
    </section>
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
    <div {...stylex.props(styles.calls)}>
      <div {...stylex.props(styles.callsHead)}>
        <span {...stylex.props(styles.service)}>{credential.service}</span>
        <span {...stylex.props(styles.count)}>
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
        {...stylex.props(styles.track)}
      >
        <div {...stylex.props(styles.fill)} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

/** The end of the log, refreshed while the run is going. Mounted only while
 *  the disclosure is open. */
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
    <div {...stylex.props(styles.output)}>
      <pre ref={preRef} {...stylex.props(scriptCardStyles.output)}>
        {output === null
          ? "Loading…"
          : output.trim()
            ? output
            : "No output yet."}
      </pre>
      <span {...stylex.props(styles.command)}>
        <span {...stylex.props(styles.mono)}>{run.command}</span>
      </span>
    </div>
  );
}

const styles = stylex.create({
  stack: { display: "flex", flexDirection: "column" },
  head: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s10,
  },
  title: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
  elapsed: {
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
    fontVariantNumeric: "tabular-nums",
  },
  /** Keeps the close target from growing the header row. */
  close: { marginBlock: `-${space.s4}`, marginInlineEnd: `-${space.s6}` },
  summary: {
    margin: 0,
    fontSize: text.label,
    fontWeight: weight.regular,
    overflowWrap: "anywhere",
    color: color.dim,
  },
  calls: { display: "flex", flexDirection: "column", gap: space.s6 },
  callsHead: {
    display: "flex",
    minWidth: 0,
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: space.s12,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  service: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  count: { flexShrink: 0, fontVariantNumeric: "tabular-nums" },
  track: {
    height: space.s4,
    overflow: "hidden",
    borderRadius: radius.pill,
    backgroundColor: tint.fg8,
  },
  fill: {
    height: "100%",
    borderRadius: radius.pill,
    backgroundColor: color.fg,
    transitionProperty: { default: "width", [media.reducedMotion]: "none" },
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.long,
  },
  output: { display: "flex", flexDirection: "column", gap: space.s8 },
  command: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    overflowWrap: "anywhere",
    color: color.faint,
  },
  mono: { fontFamily: font.mono },
});
