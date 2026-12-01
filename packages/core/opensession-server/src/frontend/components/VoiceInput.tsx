import React, {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { motion } from "motion/react";
import { transcribeClip } from "../lib/api";
import { IconMic, IconStopSquare, IconX } from "./icons";
import { Tooltip } from "../ui/tooltip";
import { Spinner } from "../ui/spinner";
import { PRODUCT_NAME } from "../lib/brand";
import * as stylex from "@stylexjs/stylex";
import { composerSx } from "../lib/composer-styles";
import { voice } from "../lib/composer.stylex";
import {
  color,
  controlHeight,
  corner,
  media,
  radius,
  shadow,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";
import { duration, ease } from "../ui/motion";
import { PaletteIconButton } from "../ui/palette-icon-button";
import { Button } from "../ui/button";
import { useShortcutKeys } from "../hooks/useShortcutBindings";
import { matchesShortcut } from "../lib/shortcuts";
import { effectiveSendKey, isSendCombo } from "../lib/send-key";
import { getSendKeyPref, onSendKeyChanged } from "../lib/send-key-pref";
import {
  startBrowserDictation,
  type BrowserDictation,
} from "../lib/browser-dictation";
import { errorMessage } from "../lib/error-message";
import { DictationAudio } from "../lib/dictation-audio";
import { os1Shell } from "../lib/os1-shell";

type Phase = "idle" | "requesting" | "recording" | "transcribing";

/** What a host can ask of a live dictation: its own send control stops the
 *  clip and sends the transcript, as the send key does. */
export interface VoiceInputControl {
  /** Stops and sends. False when nothing is recording. */
  send: () => boolean;
}

/** Dictation is capped. This is a session input, not a memo recorder. */
const MAX_SECONDS = 120;
/** Bars in the inline meter. Few enough to keep the pill compact. */
const BAR_COUNT = 9;
/** Bars in the row-wide meter. Enough for any phone width; the row clips
 *  the oldest on the left. */
const WIDE_BAR_COUNT = 64;

const styles = stylex.create({
  /* While live, the mic becomes a solid red pill beside the host's send
     control: discard ×, the meter, then stop (keeps the text). The microphone
     is picked in Settings, not here. The field stays visible and editable
     above: the transcript is appended to the draft when the clip ends. */
  live: {
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
  },
  /** A phone has no room beside the model pill, so there the row takes the
   *  whole toolbar instead (the host hides its other controls). */
  liveWide: {
    display: "flex",
    minWidth: 0,
    flex: "1 1 0%",
    alignItems: "center",
    gap: space.s4,
  },
  /* Red is the recording light. White on --red clears 4.5:1 in both themes,
     the same pairing as the danger-strong button. */
  recordPill: {
    display: "inline-flex",
    height: { default: controlHeight.xl, [media.phone]: controlHeight.touch },
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
    borderRadius: radius.pill,
    ["cornerShape"]: "round",
    backgroundColor: color.red,
    backgroundImage: shadow.plateSheen,
    paddingInline: space.s4,
    color: color.onRed,
  },
  recordPillWide: { minWidth: 0, flex: "1 1 0%" },
  /* The meter: oldest samples on the left, the newest by the stop button. */
  meter: {
    display: "flex",
    height: space.s20,
    alignItems: "center",
    gap: space.s4,
    paddingInline: space.s4,
  },
  meterWide: {
    minWidth: 0,
    flex: "1 1 0%",
    justifyContent: "flex-end",
    overflow: "hidden",
  },
  /* Waveform bars. Bars without a sample yet are a 4px dot; live ones get
     their height inline from the level meter. */
  bar: {
    width: space.s4,
    height: space.s4,
    flexShrink: 0,
    borderRadius: radius.pill,
    ["cornerShape"]: "round",
    backgroundColor: tint.white70,
  },
  barLive: {
    backgroundColor: color.onRed,
    transitionProperty: "height",
    transitionDuration: voice.meter,
    transitionTimingFunction: "linear",
  },
  spinnerSlot: {
    display: "inline-flex",
    width: { default: controlHeight.md, [media.phone]: controlHeight.lg },
    height: { default: controlHeight.md, [media.phone]: controlHeight.lg },
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  /** The idle mic's glyph on a phone: 20px, or 22px where the host's other
   *  glyphs keep theirs (an expanded composer). */
  glyphSm: {
    width: { default: null, [media.phone]: space.s20 },
    height: { default: null, [media.phone]: space.s20 },
  },
  /** Errors show as a small bubble above the control. */
  error: {
    position: "absolute",
    bottom: `calc(100% + ${space.s8})`,
    right: 0,
    zIndex: voice.errorLayer,
    whiteSpace: "nowrap",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: tint.red40,
    backgroundColor: color.redSoft,
    paddingInline: space.s10,
    paddingBlock: space.s6,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.red,
  },
});

/* The × and stop inside the red pill: full white glyphs on a white wash (the
   media variant; the overlay's 60% ink is too faint on red), drawn as circles
   so the wash sits concentric with the pill's round ends. Inline, because
   Button owns its corner and an icon-only one is a squircle on a desktop. */
// SAFETY: `corner-shape` is a real CSS property React passes through
// unchanged; only its typings predate it.
const PILL_BUTTON = {
  borderRadius: "calc(infinity * 1px)",
  ["cornerShape"]: "round",
} as React.CSSProperties;

/** The pill arrives through a short blur rather than sliding. */
const PILL_MOTION = {
  initial: { opacity: 0, filter: "blur(4px)" },
  animate: { opacity: 1, filter: "blur(0px)" },
  transition: { type: "tween", duration: duration.base, ease },
} as const;

/**
 * Dictation control shared by the session Composer and the New-session
 * palette. Idle it's a mic button; tapping it swaps the mic for a compact
 * live red pill (discard · meter · stop) and leaves
 * the field above it visible. Stop puts
 * the browser's final text in the draft through `onText`; the send key, or
 * the host's send control through `controlRef`, hands it to `onTextSend`
 * instead. Escape discards the clip. Browsers without live speech
 * recognition keep the /api/transcribe fallback.
 */
export function VoiceInput({
  onText,
  onTextSend,
  disabled,
  className,
  phoneGlyph = "sm",
  touch = false,
  editTargetRef,
  onActiveChange,
  shortcutActive = false,
  controlRef,
  wide = false,
}: {
  onText: (text: string) => void;
  /** Take the text and send it straight away. Without one, the send key only
   *  stops the clip. */
  onTextSend?: (text: string) => void;
  disabled?: boolean;
  /** Placement for the idle mic, a PaletteIconButton like its neighbours. */
  className?: string;
  /** The idle mic's glyph on a phone: `sm` (20px), or `md` (22px) beside a
   *  host's 22px glyphs. */
  phoneGlyph?: "sm" | "md";
  /** The idle mic is a 44px target on a phone (a row of touch targets). */
  touch?: boolean;
  /** The draft field to restore after keeping, cancelling, or an error. */
  editTargetRef?: React.RefObject<HTMLElement | null>;
  /** Lets a host swap its send control while dictation is live. */
  onActiveChange?: (active: boolean) => void;
  /** Lets this visible Composer claim the app-wide dictate shortcut. */
  shortcutActive?: boolean;
  /** Lets the host's own send control stop and send. */
  controlRef?: React.Ref<VoiceInputControl>;
  /** Fill the host's row while live: a phone has no room for the compact
   *  pill beside its other controls. */
  wide?: boolean;
}) {
  const dictateKeys = useShortcutKeys("composer-dictate");
  const [storedSendKey, setStoredSendKey] = useState(getSendKeyPref);
  useEffect(
    () => onSendKeyChanged(() => setStoredSendKey(getSendKeyPref())),
    [],
  );
  const sendKey = effectiveSendKey(storedSendKey);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [levels, setLevels] = useState<number[]>([]);
  const recRef = useRef<MediaRecorder | null>(null);
  const speechRef = useRef<BrowserDictation | null>(null);
  const speechResultRef = useRef<Promise<string> | null>(null);
  /** Invalidates an unresolved permission request when recording is cancelled
   *  or the control unmounts. A late stream is stopped instead of recording. */
  const requestRef = useRef(0);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const callbacksRef = useRef({ onText, onTextSend });
  const activeChangeRef = useRef(onActiveChange);
  useLayoutEffect(() => {
    callbacksRef.current = { onText, onTextSend };
    activeChangeRef.current = onActiveChange;
  }, [onText, onTextSend, onActiveChange]);
  const chunksRef = useRef<BlobPart[]>([]);
  const captureRef = useRef<DictationAudio | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const acceptRef = useRef(false);
  /** Which control ended the clip: send sends the result, stop keeps it. */
  const sendRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const idleButtonRef = useRef<HTMLButtonElement | null>(null);

  function cleanup() {
    timersRef.current.forEach((t) => clearInterval(t));
    timersRef.current = [];
    const recorder = recRef.current;
    recRef.current = null;
    if (recorder) {
      recorder.onstop = recorder.ondataavailable = recorder.onerror = null;
      if (recorder.state !== "inactive") recorder.stop();
    }
    captureRef.current?.stop();
    captureRef.current = null;
    void audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
  }

  function restoreEditorFocus() {
    requestAnimationFrame(() =>
      returnFocusRef.current?.focus({ preventScroll: true }),
    );
  }

  function failRecording(message: string, request: number) {
    if (request !== requestRef.current) return;
    requestRef.current++;
    speechRef.current?.cancel();
    speechRef.current = null;
    speechResultRef.current = null;
    cleanup();
    setError(message);
    setPhase("idle");
    restoreEditorFocus();
  }

  function finishCancellation() {
    setPhase("idle");
    restoreEditorFocus();
  }

  function stop(accept: boolean, send = false) {
    if (phase === "requesting") {
      requestRef.current++;
      cleanup();
      finishCancellation();
      return true;
    }
    const rec = recRef.current;
    if (!rec || rec.state === "inactive") return false;
    acceptRef.current = accept;
    sendRef.current = accept && send;
    const speech = speechRef.current;
    speechRef.current = null;
    if (accept) {
      setPhase("transcribing");
      speechResultRef.current = speech?.finish() ?? null;
    } else {
      speech?.cancel();
      speechResultRef.current = null;
    }
    rec.stop();
    return true;
  }
  useImperativeHandle(controlRef, () => ({ send: () => stop(true, true) }));

  async function finish(
    blob: Blob,
    request: number,
    browserResult: Promise<string> | null,
  ) {
    let restoreFocus = false;
    await (async () => {
      // A live browser result avoids uploading and reprocessing the complete
      // clip. The existing server transcription remains the fallback, so an
      // unsupported browser or a speech-service outage behaves as before.
      const liveText = (await browserResult?.catch(() => ""))?.trim() || "";
      const text = liveText || (await transcribeClip(blob));
      if (request !== requestRef.current) return;
      const callbacks = callbacksRef.current;
      if (!text) {
        setError("Heard nothing. Try again.");
        restoreFocus = true;
      } else if (sendRef.current && callbacks.onTextSend) {
        callbacks.onTextSend(text);
      } else {
        callbacks.onText(text);
        restoreFocus = true;
      }
    })()
      .catch((error) => {
        if (request !== requestRef.current) return;
        setError(errorMessage(error, "Transcription failed"));
        restoreFocus = true;
      })
      .finally(() => {
        if (request === requestRef.current) {
          sendRef.current = false;
          setPhase("idle");
          if (restoreFocus) restoreEditorFocus();
        }
      });
  }

  const start = async () => {
    setError(null);
    // getUserMedia only exists in secure contexts. Over plain http (the
    // :3850 hostname) the mic simply isn't there.
    if (
      (!os1Shell()?.voiceAudio && !navigator.mediaDevices?.getUserMedia) ||
      typeof MediaRecorder === "undefined"
    ) {
      setError(`Mic needs HTTPS. Open ${PRODUCT_NAME} at its ts.net URL.`);
      return;
    }
    // Take over the field in the same gesture that asked for the mic. Waiting
    // for a permission round trip first made the button appear unresponsive.
    const request = ++requestRef.current;
    speechRef.current?.cancel();
    speechRef.current = null;
    speechResultRef.current = null;
    setPhase("requesting");
    // The field stays visible and editable while recording; the transcript
    // is appended to it when the clip ends, and the caret returns there.
    returnFocusRef.current =
      editTargetRef?.current ??
      (document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null);

    const capture = new DictationAudio((message) =>
      failRecording(message, request),
    );
    captureRef.current = capture;
    try {
      const stream = await capture.start();
      if (request !== requestRef.current) {
        capture.stop();
        return;
      }
      // Chrome/Firefox record webm/opus; iOS Safari only does mp4/AAC. The
      // server transcodes whatever container we send.
      const mime =
        ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((m) =>
          MediaRecorder.isTypeSupported?.(m),
        ) || "";
      const rec = new MediaRecorder(
        stream,
        mime ? { mimeType: mime } : undefined,
      );
      recRef.current = rec;
      chunksRef.current = [];
      acceptRef.current = false;
      sendRef.current = false;
      rec.ondataavailable = (e) => {
        if (e.data.size) chunksRef.current.push(e.data);
      };
      rec.onerror = () =>
        failRecording("Recording failed. Try again.", request);
      rec.onstop = () => {
        if (request !== requestRef.current) return;
        const accepted = acceptRef.current;
        const browserResult = speechResultRef.current;
        speechResultRef.current = null;
        const blob = new Blob(chunksRef.current, {
          type: rec.mimeType || mime || "audio/webm",
        });
        cleanup();
        if (accepted) void finish(blob, request, browserResult);
        else finishCancellation();
      };

      // Live level meter for the waveform is progressive enhancement. Recording
      // works fine without it.
      await (async () => {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        const options: AudioContextOptions & { sinkId: { type: "none" } } = {
          sinkId: { type: "none" },
        };
        const ctx: AudioContext = new Ctx(options);
        audioCtxRef.current = ctx;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        ctx.createMediaStreamSource(stream).connect(analyser);
        const buf = new Uint8Array(analyser.fftSize);
        timersRef.current.push(
          window.setInterval(() => {
            analyser.getByteTimeDomainData(buf);
            let sum = 0;
            for (let i = 0; i < buf.length; i++) {
              const v = (buf[i] - 128) / 128;
              sum += v * v;
            }
            const rms = Math.sqrt(sum / buf.length);
            setLevels((prev) => [
              ...prev.slice(-(WIDE_BAR_COUNT - 1)),
              Math.min(1, rms * 4),
            ]);
          }, 90),
        );
      })().catch(() => {
        // No waveform, no problem.
      });

      // Cancellation or unmount can happen while the optional meter starts.
      if (request !== requestRef.current) return;
      const startedAt = Date.now();
      setLevels([]);
      timersRef.current.push(
        window.setInterval(() => {
          if (Date.now() - startedAt >= MAX_SECONDS * 1000) stop(true);
        }, 1000),
      );
      rec.start(250);
      // Browser speech recognition streams partial text while the clip is still
      // being recorded. The audio blob remains the accuracy-preserving fallback
      // when the browser service is absent or fails.
      speechRef.current = startBrowserDictation(() => {}, stream);
      setPhase("recording");
    } catch (error) {
      capture.stop();
      failRecording(
        error instanceof Error && error.name === "NotAllowedError"
          ? "Microphone permission denied"
          : errorMessage(error, "Could not start dictation. Try again."),
        request,
      );
    }
  };

  useEffect(
    () => () => {
      requestRef.current++;
      speechRef.current?.cancel();
      speechRef.current = null;
      cleanup();
    },
    [],
  );

  const cancelHiddenCapture = useEffectEvent(() => {
    if (!captureRef.current) return;
    requestRef.current++;
    speechRef.current?.cancel();
    speechRef.current = null;
    speechResultRef.current = null;
    cleanup();
    setPhase("idle");
  });
  useEffect(() => {
    const onHidden = () => {
      if (document.hidden) cancelHiddenCapture();
    };
    window.addEventListener("pagehide", cancelHiddenCapture);
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      window.removeEventListener("pagehide", cancelHiddenCapture);
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, []);

  const active = phase !== "idle";
  // The shortcut listener reads the live start closure through an effect
  // event, so the subscription keys stay the enablement state.
  const startFromShortcut = useEffectEvent(function onKeyDown(
    event: KeyboardEvent,
  ) {
    if (
      event.defaultPrevented ||
      event.repeat ||
      disabled ||
      phase !== "idle" ||
      !matchesShortcut(event, "composer-dictate")
    )
      return;
    const button = idleButtonRef.current;
    const editorFocused = document.activeElement === editTargetRef?.current;
    if (!button || (!shortcutActive && !editorFocused)) return;
    if (button.closest("[inert], [hidden], [aria-hidden='true']")) return;
    const rect = button.getBoundingClientRect();
    const hit = document.elementFromPoint(
      rect.left + rect.width / 2,
      rect.top + rect.height / 2,
    );
    if (!hit || (hit !== button && !button.contains(hit))) return;
    event.preventDefault();
    void start();
  });
  useEffect(() => {
    window.addEventListener("keydown", startFromShortcut);
    return () => window.removeEventListener("keydown", startFromShortcut);
  }, [disabled, editTargetRef, phase, shortcutActive]);
  // Capture phase, ahead of the field's own handlers: while a clip records,
  // the send key sends the clip (with the draft) and Escape discards it.
  const keysWhileRecording = useEffectEvent(function onKeyDown(
    event: KeyboardEvent,
  ) {
    if (event.defaultPrevented || event.repeat) return;
    const cancel = event.key === "Escape";
    if (!cancel && !(onTextSend && isSendCombo(event, sendKey))) return;
    event.preventDefault();
    event.stopPropagation();
    stop(!cancel, !cancel);
  });
  useEffect(() => {
    if (phase !== "recording" && phase !== "requesting") return;
    window.addEventListener("keydown", keysWhileRecording, true);
    return () =>
      window.removeEventListener("keydown", keysWhileRecording, true);
  }, [phase]);
  useEffect(() => {
    activeChangeRef.current?.(active);
    return () => {
      if (active) activeChangeRef.current?.(false);
    };
  }, [active]);
  // Errors show as a small bubble above the control; clear themselves.
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 5000);
    return () => clearTimeout(t);
  }, [error]);

  const recording = phase === "recording";
  const bars = wide ? WIDE_BAR_COUNT : BAR_COUNT;
  return (
    <>
      {phase === "idle" ? (
        <Tooltip label="Dictate" shortcut={dictateKeys ?? undefined}>
          <PaletteIconButton
            ref={idleButtonRef}
            touch={touch}
            className={className}
            onClick={start}
            disabled={disabled}
            aria-label="Dictate"
          >
            <IconMic
              size={22}
              className={
                phoneGlyph === "sm"
                  ? stylex.props(styles.glyphSm).className
                  : undefined
              }
            />
          </PaletteIconButton>
        </Tooltip>
      ) : (
        <motion.div
          {...stylex.props(wide ? styles.liveWide : styles.live)}
          {...PILL_MOTION}
        >
          <span
            {...stylex.props(composerSx.srOnly)}
            role="status"
            aria-live="polite"
          >
            {phase === "requesting"
              ? "Starting dictation"
              : phase === "transcribing"
                ? "Transcribing"
                : "Recording"}
          </span>
          <div
            {...stylex.props(styles.recordPill, wide && styles.recordPillWide)}
          >
            <Tooltip label="Discard" shortcut={["Esc"]}>
              <Button
                variant="media"
                icon={<IconX size={20} />}
                // ui-audit-keep: a circle inside the round record pill, concentric with it.
                style={PILL_BUTTON}
                onClick={() => stop(false)}
                disabled={phase === "transcribing"}
                aria-label="Discard dictation"
              />
            </Tooltip>
            {/* Oldest samples on the left, the newest by the stop button. */}
            <span
              {...stylex.props(styles.meter, wide && styles.meterWide)}
              aria-hidden="true"
            >
              {Array.from({ length: bars }, (_, i) => {
                const l = recording
                  ? levels[levels.length - bars + i]
                  : undefined;
                return (
                  <span
                    key={i}
                    {...stylex.props(
                      styles.bar,
                      l !== undefined && styles.barLive,
                    )}
                    style={
                      l === undefined
                        ? undefined
                        : { height: `${15 + l * 85}%` }
                    }
                  />
                );
              })}
            </span>
            {phase === "transcribing" ? (
              <span {...stylex.props(styles.spinnerSlot)}>
                <Spinner size="md" />
              </span>
            ) : (
              <Tooltip label="Stop">
                <Button
                  variant="media"
                  icon={<IconStopSquare size={24} />}
                  // ui-audit-keep: a circle inside the round record pill, concentric with it.
                  style={PILL_BUTTON}
                  onClick={() => stop(true)}
                  disabled={!recording}
                  aria-label="Stop dictating"
                />
              </Tooltip>
            )}
          </div>
        </motion.div>
      )}
      {error && phase === "idle" && (
        <div role="alert" {...stylex.props(styles.error)}>
          {error}
        </div>
      )}
    </>
  );
}
