import { useSyncExternalStore, type Ref, type RefObject } from "react";
import { sessionVoice } from "../../lib/session-voice-runtime";
import { motion } from "motion/react";
import { composerMorph } from "../../ui/motion";
import * as stylex from "@stylexjs/stylex";
import { media, space } from "../../ui/tokens.stylex";
import { VoiceInput, type VoiceInputControl } from "../VoiceInput";

const styles = stylex.create({
  // The installed phone app leaves dictation to the browser view, where its
  // recording APIs are reliable; the composer there still shows model
  // selection once it expands.
  wrap: {
    display: {
      default: "inline-flex",
      [media.standalonePhone]: {
        default: "inline-flex",
        ":is(.app *)": "none",
      },
    },
    flexShrink: 0,
    alignItems: "center",
  },
  /** In the resting pill the mic follows the field. */
  minimized: { order: 3 },
  /** Phone dictation: the live pill fills the toolbar row. */
  wide: { minWidth: 0, flexGrow: 1, flexBasis: space.s0 },
});

interface VoiceControlProps {
  minimized: boolean;
  shortcutActive: boolean;
  focused: boolean;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  controlRef: Ref<VoiceInputControl>;
  onText: (text: string) => void;
  onTextSend: (text: string) => void;
  onActiveChange: (active: boolean) => void;
  disabled?: boolean;
  /** Phone dictation: the live pill fills the toolbar row. */
  wide?: boolean;
}

export function VoiceControl({
  minimized,
  shortcutActive,
  focused,
  textareaRef,
  controlRef,
  onText,
  onTextSend,
  onActiveChange,
  disabled,
  wide,
}: VoiceControlProps) {
  const callActive = useSyncExternalStore(
    sessionVoice.subscribe,
    sessionVoice.isActive,
  );
  return (
    <motion.div
      layout="position"
      transition={composerMorph}
      layoutDependency={minimized}
      className={
        stylex.props(
          styles.wrap,
          minimized && styles.minimized,
          wide && styles.wide,
        ).className
      }
    >
      {/* The mic is one of the resting pill's circles, so it takes the
          round variant with the "+". Recording swaps it for a compact live
          pill in the same place; the draft above stays visible. */}
      <VoiceInput
        // Expanded, the toolbar's glyphs keep their 22px on a phone too.
        phoneGlyph={minimized ? "sm" : "md"}
        shortcutActive={shortcutActive || focused}
        onText={onText}
        onTextSend={onTextSend}
        editTargetRef={textareaRef}
        controlRef={controlRef}
        onActiveChange={onActiveChange}
        disabled={disabled || callActive}
        wide={wide}
      />
    </motion.div>
  );
}
