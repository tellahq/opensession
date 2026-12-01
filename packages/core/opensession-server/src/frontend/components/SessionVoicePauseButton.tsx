import * as stylex from "@stylexjs/stylex";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import { IconPause, IconPlay } from "./icons";
import type { SessionVoiceState } from "../lib/session-voice-client";

const styles = stylex.create({
  button: { flexShrink: 0 },
});

export function SessionVoicePauseButton({
  state,
  onToggle,
}: {
  state: SessionVoiceState;
  onToggle: () => void;
}) {
  const paused = state === "paused";
  return (
    <Tooltip
      label={
        paused
          ? "Resume microphone and replies"
          : "Pause microphone and replies"
      }
    >
      <Button
        variant="ghost"
        size="xl"
        xstyle={styles.button}
        icon={paused ? <IconPlay size={20} /> : <IconPause size={20} />}
        aria-label={paused ? "Resume voice call" : "Pause voice call"}
        disabled={state === "connecting"}
        onClick={onToggle}
      />
    </Tooltip>
  );
}
