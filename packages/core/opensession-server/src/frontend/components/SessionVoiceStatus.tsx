import * as stylex from "@stylexjs/stylex";
import { Button } from "../ui/button";
import { InlineAlert } from "../ui/state";
import { color, space, text, weight } from "../ui/tokens.stylex";
import { SessionVoiceOrb } from "./SessionVoiceOrb";
import { SessionVoicePauseButton } from "./SessionVoicePauseButton";
import type { SessionVoiceLevels } from "../lib/session-voice-audio";
import {
  SESSION_VOICE_STATUS,
  type SessionVoiceState,
} from "../lib/session-voice-client";

const styles = stylex.create({
  status: {
    paddingInline: space.s12,
    paddingBlock: space.s8,
    fontSize: text.meta,
    color: color.dim,
  },
  line: { display: "flex", alignItems: "center", gap: space.s12 },
  text: { minWidth: 0, flex: 1 },
  state: { fontWeight: weight.medium, color: color.fg },
  dismiss: { flexShrink: 0 },
});

export function SessionVoiceStatus({
  state,
  levels,
  error,
  onTogglePause,
  onDismiss,
}: {
  state: SessionVoiceState;
  levels: SessionVoiceLevels;
  error: string | null;
  onTogglePause: () => void;
  onDismiss: () => void;
}) {
  return (
    <div {...stylex.props(styles.status)}>
      <div {...stylex.props(styles.line)}>
        <SessionVoiceOrb
          levels={levels}
          active={state !== "idle" && state !== "error" && state !== "paused"}
          connecting={state === "connecting"}
        />
        <div {...stylex.props(styles.text)} role={error ? undefined : "status"}>
          {error ? (
            <InlineAlert appearance="plain">{error}</InlineAlert>
          ) : (
            <>
              <p {...stylex.props(styles.state)}>
                {SESSION_VOICE_STATUS[state]}
              </p>
              <p>
                {state === "paused"
                  ? "Microphone and replies muted"
                  : "Voice conversation about this thread"}
              </p>
            </>
          )}
        </div>
        {/* Audio routing for the call sits beside the composer's hang-up
            button, not here: this row only offers what acts on this call. */}
        {!error && state !== "idle" && (
          <SessionVoicePauseButton state={state} onToggle={onTogglePause} />
        )}
        {error && (
          <Button
            size="sm"
            variant="ghost"
            xstyle={styles.dismiss}
            onClick={onDismiss}
          >
            Dismiss
          </Button>
        )}
      </div>
    </div>
  );
}
