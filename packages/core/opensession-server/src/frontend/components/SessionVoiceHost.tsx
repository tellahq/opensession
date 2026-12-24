import * as stylex from "@stylexjs/stylex";
import { useEffect, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useWebSocket } from "../hooks/useWebSocket";
import { sessionVoice } from "../lib/session-voice-runtime";
import { SESSION_VOICE_STATUS } from "../lib/session-voice-client";
import { getCurrentUser, useCurrentUser } from "./UserPicker";
import { SessionVoiceOrb } from "./SessionVoiceOrb";
import { SessionVoicePauseButton } from "./SessionVoicePauseButton";
import { Button } from "../ui/button";
import { InlineAlert } from "../ui/state";
import { composerChipMotion } from "../ui/motion";
import { IconCall, IconChevronRight } from "./icons";
import {
  blur,
  color,
  corner,
  layer,
  media,
  radius,
  shadow,
  space,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";
import { voice } from "../lib/viewer.stylex";

const styles = stylex.create({
  /** The floating call dock: bottom right on desktop, across the bottom on a
   *  phone, clear of the composer. */
  dock: {
    position: "fixed",
    zIndex: layer.voice,
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    borderRadius: radius.card,
    ["cornerShape"]: corner.squircle,
    backgroundColor: tint.panel95,
    padding: space.s12,
    WebkitBackdropFilter: blur.xl,
    backdropFilter: blur.xl,
    boxShadow: shadow.lg,
    right: { default: null, [media.desktop]: space.s24 },
    bottom: {
      default: null,
      [media.desktop]: voice.dockClearance,
      [media.phone]: voice.dockClearancePhone,
    },
    width: { default: null, [media.desktop]: voice.dockWidth },
    insetInline: { default: null, [media.phone]: space.s12 },
  },
  text: { minWidth: 0, flex: 1 },
  state: { fontSize: text.meta, fontWeight: weight.medium, color: color.dim },
  error: { marginTop: space.s4 },
  back: { marginInlineStart: `calc(-1 * ${space.s12})`, maxWidth: "100%" },
  title: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: color.fg,
  },
  end: { flexShrink: 0 },
});

/** A dedicated, presence-free watch. The routed viewer's unwatch cannot retire
 * this subscription when the user navigates to a different session. */
function SessionVoiceWatch({ sessionId }: { sessionId: string }) {
  const { connected, send, addHandler } = useWebSocket(false);
  useEffect(() => {
    if (!connected) return;
    const unsubscribe = addHandler(sessionVoice.receive);
    send({
      type: "watch",
      sessionId,
      user: getCurrentUser(),
      supportsSeq: true,
      supportsChangeSeq: true,
    });
    return () => {
      unsubscribe();
      send({ type: "unwatch", sessionId });
    };
  }, [sessionId, connected, send, addHandler]);
  return null;
}

/** Mounted once at the app root, not beneath a session route. */
export function SessionVoiceHost({
  onOpenSession,
}: {
  onOpenSession: (id: string) => void;
}) {
  const call = useSyncExternalStore(
    sessionVoice.subscribe,
    sessionVoice.getSnapshot,
  );
  const user = useCurrentUser();
  useEffect(() => () => sessionVoice.stop(), [user]);
  const showPanel = !call.sourceVisible && (call.active || !!call.error);
  return (
    <>
      {call.active && call.sessionId && (
        <SessionVoiceWatch key={call.sessionId} sessionId={call.sessionId} />
      )}
      <AnimatePresence>
        {showPanel && (
          <motion.aside
            {...composerChipMotion}
            exit={{ opacity: 0 }}
            {...stylex.props(styles.dock)}
            aria-label="Voice conversation"
          >
            <SessionVoiceOrb
              levels={sessionVoice.levels}
              active={call.active && call.state !== "paused"}
              connecting={call.state === "connecting"}
              large
            />
            <div {...stylex.props(styles.text)}>
              <p {...stylex.props(styles.state)} role="status">
                {SESSION_VOICE_STATUS[call.state]}
              </p>
              {call.error ? (
                <InlineAlert appearance="plain" xstyle={styles.error}>
                  {call.error}
                </InlineAlert>
              ) : null}
              <Button
                variant="ghost"
                size="sm"
                xstyle={styles.back}
                trailing={<IconChevronRight size={20} />}
                aria-label="Return to thread"
                title={call.title}
                onClick={() => call.sessionId && onOpenSession(call.sessionId)}
              >
                <span {...stylex.props(styles.title)}>{call.title}</span>
              </Button>
            </div>
            {call.active && (
              <SessionVoicePauseButton
                state={call.state}
                onToggle={sessionVoice.togglePause}
              />
            )}
            {call.active ? (
              <Button
                variant="danger"
                size="xl"
                icon={<IconCall size={20} />}
                xstyle={styles.end}
                aria-label="End voice call"
                title="End voice call"
                onClick={sessionVoice.stop}
              />
            ) : (
              <Button
                variant="ghost"
                size="sm"
                onClick={sessionVoice.dismissError}
              >
                Dismiss
              </Button>
            )}
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}
