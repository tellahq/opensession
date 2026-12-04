import React, {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { AnimatePresence } from "motion/react";
import * as stylex from "@stylexjs/stylex";
import type { RunActivity } from "@tellahq/opensession-protocol/events";
import { LiveTurnStore } from "../lib/live-turn-store";
import * as transcriptMotionScenarios from "../lib/transcript-motion-scenarios";
import type {
  TranscriptMotionScenario,
  TranscriptMotionScenarioEvent,
} from "../lib/transcript-motion-scenarios";
import { VIEWER_MESSAGES } from "../lib/session-viewer-classes";
import { useSessionScroll } from "../hooks/useSessionScroll";
import { Button } from "../ui/button";
import { motionLabScale } from "../lib/transcript.stylex";
import {
  color,
  controlHeight,
  corner,
  geometry,
  media,
  radius,
  shadow,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { SessionTranscript } from "./SessionTranscript";
import { BusyInline } from "./session-viewer/busy-indicators";
import { LiveRunStatusContext } from "./session-viewer/live-run-status";

interface TranscriptMotionStyle extends React.CSSProperties {
  "--session-under": string;
  "--pane-header-h": string;
  "--strip-clearance": string;
}

type TranscriptMotionControl = {
  paused: boolean;
  followLatest: () => void;
  step?: () => boolean;
  /** Grow a loaded entry in place, wherever the reader is. Lets a driver
   * exercise growth above the reader inside their own row, in the row above,
   * or during a fling, none of which a keyed prepend covers. */
  grow?: (entryId: string) => boolean;
  /** Put the status row in a phase the engine would report (compacting, a
   * retry wait), which no scripted scenario reaches on its own. */
  setActivity: (activity: RunActivity | null) => void;
  /** Drop the streamed bubble, so the live work fold is the transcript's
   * last row, as in a turn that is running tools without writing. */
  clearStream: () => void;
};

declare global {
  interface Window {
    __transcriptMotionControl?: TranscriptMotionControl;
  }
}

export function TranscriptMotionLab({
  initialSeed,
  speed,
  profile,
}: {
  initialSeed: number;
  speed: number;
  profile: "motion" | "stream" | "hydration" | "progress";
}) {
  const [seed, setSeed] = useState(initialSeed);
  const [run, setRun] = useState(0);
  const [status, setStatus] = useState<"running" | "settling" | "done">(
    "running",
  );
  const scenario =
    profile === "stream"
      ? transcriptMotionScenarios.makeTranscriptStreamPerformanceScenario()
      : profile === "hydration"
        ? transcriptMotionScenarios.makeTranscriptHydrationScenario()
        : profile === "progress"
          ? transcriptMotionScenarios.makeTranscriptProgressScenario()
          : transcriptMotionScenarios.makeTranscriptMotionScenario(seed);

  useEffect(() => {
    const splash = document.getElementById("splash");
    if (!splash) return;
    splash.classList.add("splash-hide");
    const removal = window.setTimeout(() => splash.remove(), 400);
    return () => window.clearTimeout(removal);
  }, []);

  return (
    <main
      {...stylex.props(styles.page)}
      data-transcript-motion-state={status}
      data-transcript-motion-seed={seed}
      data-transcript-motion-speed={speed}
      data-transcript-motion-profile={profile}
      data-transcript-motion-events={scenario.events.length}
    >
      <header {...stylex.props(styles.header)}>
        <div {...stylex.props(styles.heading)}>
          <h1 {...stylex.props(styles.truncate, styles.title)}>
            {profile === "progress"
              ? "Open Session · Progress updates"
              : "Transcript motion lab"}
          </h1>
          <p {...stylex.props(styles.truncate, styles.subtitle)}>
            No network ·{" "}
            {profile === "stream"
              ? "10k · 100 deltas/s"
              : profile === "hydration"
                ? "incremental history"
                : profile === "progress"
                  ? "synthetic transcript"
                  : `seed ${seed}`}{" "}
            · {speed}×
          </p>
        </div>
        <div {...stylex.props(styles.actions)}>
          <Button
            variant="soft"
            onClick={() => {
              setStatus("running");
              setRun((value) => value + 1);
            }}
          >
            Replay
          </Button>
          {profile === "motion" && (
            <Button
              variant="soft"
              onClick={() => {
                setStatus("running");
                setSeed((value) => value + 1);
                setRun((value) => value + 1);
              }}
            >
              Next seed
            </Button>
          )}
        </div>
      </header>
      <TranscriptMotionPlayer
        key={`${seed}:${run}`}
        scenario={scenario}
        speed={speed}
        manual={profile === "hydration"}
        onStatusChange={setStatus}
      />
    </main>
  );
}

function TranscriptMotionPlayer({
  scenario,
  speed,
  manual,
  onStatusChange,
}: {
  scenario: TranscriptMotionScenario;
  speed: number;
  manual: boolean;
  onStatusChange: (status: "running" | "settling" | "done") => void;
}) {
  const [state, setState] = useState(scenario.initial);
  const [eventIndex, setEventIndex] = useState(0);
  const [liveTurnStore] = useState(() => new LiveTurnStore());
  const busyRef = useRef(state.busy);
  const controlRef = useRef<TranscriptMotionControl | null>(null);
  const [busySince] = useState(() => Date.now());
  const settleTimer = useRef<number | undefined>(undefined);
  const {
    setContainerRef,
    spacerRef,
    beginTurn,
    endTurn,
    shouldMaintainEnd,
    relayout,
    onScroll,
    scrollToLatest,
  } = useSessionScroll(true);

  const applyEvent = useEffectEvent((event: TranscriptMotionScenarioEvent) => {
    switch (event.kind) {
      case "begin-turn":
        beginTurn();
        break;
      case "stream-start":
        liveTurnStore.start("Fixture", `fixture-run-${scenario.seed}`);
        break;
      case "stream-append":
        liveTurnStore.append(event.text, event.blockId);
        break;
      case "stream-land":
        liveTurnStore.land([{ id: event.id, content: event.content }]);
        break;
      case "stream-finish":
        liveTurnStore.finish();
        break;
    }
    setState((current) =>
      transcriptMotionScenarios.applyTranscriptMotionEvent(current, event),
    );
  });

  useEffect(() => {
    const control: TranscriptMotionControl = {
      paused: controlRef.current?.paused ?? false,
      followLatest: () => scrollToLatest("auto"),
      setActivity: (activity) => liveTurnStore.setActivity(activity),
      clearStream: () => liveTurnStore.clear(),
      step: manual
        ? () => {
            const event = scenario.events[eventIndex];
            if (!event) return false;
            applyEvent(event);
            const next = eventIndex + 1;
            setEventIndex(next);
            if (next === scenario.events.length) onStatusChange("done");
            return true;
          }
        : undefined,
      grow: manual
        ? (entryId) => {
            if (
              !scenario.initial.transcriptIndex?.some(
                (entry) => entry.id === entryId,
              )
            )
              return false;
            setState((current) =>
              transcriptMotionScenarios.growTranscriptMotionEntry(
                current,
                entryId,
              ),
            );
            return true;
          }
        : undefined,
    };
    controlRef.current = control;
    window.__transcriptMotionControl = control;
    return () => {
      if (window.__transcriptMotionControl === control)
        delete window.__transcriptMotionControl;
    };
  }, [
    eventIndex,
    liveTurnStore,
    manual,
    onStatusChange,
    scenario,
    scrollToLatest,
  ]);

  useEffect(() => {
    if (manual) return () => liveTurnStore.clear();
    let frame = 0;
    let next = 0;
    let elapsed = 0;
    let previousAt = performance.now();
    const tick = (now: number) => {
      if (!window.__transcriptMotionControl?.paused)
        elapsed += (now - previousAt) * speed;
      previousAt = now;
      while (
        next < scenario.events.length &&
        (scenario.events[next]?.atMs ?? Number.POSITIVE_INFINITY) <= elapsed
      ) {
        const event = scenario.events[next];
        if (event) applyEvent(event);
        next = next + 1;
        setEventIndex(next);
      }
      if (next < scenario.events.length) {
        frame = requestAnimationFrame(tick);
        return;
      }
      onStatusChange("settling");
      settleTimer.current = window.setTimeout(
        () => onStatusChange("done"),
        600,
      );
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      if (settleTimer.current !== undefined)
        window.clearTimeout(settleTimer.current);
      liveTurnStore.clear();
    };
  }, [manual, scenario, speed, liveTurnStore, onStatusChange]);

  useLayoutEffect(() => {
    if (busyRef.current && !state.busy) endTurn();
    busyRef.current = state.busy;
    relayout();
  }, [state, endTurn, relayout]);

  const style: TranscriptMotionStyle = {
    "--session-under": "0px",
    "--pane-header-h": "0px",
    "--strip-clearance": "0px",
  };

  return (
    <section
      {...stylex.props(styles.stage)}
      data-transcript-motion-event={eventIndex}
      style={style}
    >
      <div
        ref={setContainerRef}
        onScroll={onScroll}
        className={VIEWER_MESSAGES}
        data-transcript-motion-scroller
      >
        <LiveRunStatusContext.Provider
          value={{
            store: liveTurnStore,
            since: state.busy ? busySince : null,
            stoppingSince: null,
          }}
        >
          <SessionTranscript
            entries={state.entries}
            optimisticEntries={state.optimisticEntries}
            transcriptIndex={state.transcriptIndex}
            live={state.busy}
            sessionId=""
            liveTurnStore={liveTurnStore}
            shouldMaintainEnd={shouldMaintainEnd}
            onLayout={relayout}
          />
        </LiveRunStatusContext.Provider>
        <AnimatePresence initial={false}>
          {state.busy && (
            <BusyInline
              key="busy"
              since={busySince}
              stoppingSince={null}
              liveTurnStore={liveTurnStore}
              onLayout={relayout}
            />
          )}
        </AnimatePresence>
        <div ref={spacerRef} aria-hidden="true" />
      </div>
      <div {...stylex.props(styles.composerBand)}>
        <div {...stylex.props(styles.composer)}>Synthetic composer</div>
      </div>
    </section>
  );
}

const styles = stylex.create({
  page: {
    display: "flex",
    height: geometry.fullHeight,
    minHeight: 0,
    flexDirection: "column",
    backgroundColor: color.page,
    color: color.fg,
  },
  header: {
    display: "flex",
    minHeight: motionLabScale.header,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s16,
    paddingInline: { default: space.s16, [media.desktop]: space.s24 },
  },
  heading: { minWidth: 0 },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  title: { fontSize: text.itemTitle, fontWeight: weight.strong },
  subtitle: { fontSize: text.label, color: color.faint },
  actions: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
  },
  stage: { display: "flex", minHeight: 0, flex: 1, flexDirection: "column" },
  composerBand: {
    marginInline: "auto",
    display: "flex",
    minHeight: motionLabScale.composerBand,
    width: "100%",
    maxWidth: geometry.sessionColumn,
    flexShrink: 0,
    alignItems: "center",
    paddingInline: space.s16,
  },
  composer: {
    display: "flex",
    minHeight: controlHeight.touch,
    width: "100%",
    alignItems: "center",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    paddingInline: space.s14,
    fontSize: text.body,
    color: color.faint,
    boxShadow: shadow.xs,
  },
});
