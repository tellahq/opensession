import type { SessionSpeed } from "@tellahq/opensession-protocol/session";
import { AnimatePresence, motion } from "motion/react";
import type { ModelOption, ProviderAccountOption } from "../../lib/api";
import * as stylex from "@stylexjs/stylex";
import { paletteStyles } from "../../lib/palette-classes";
import type { SessionUsage } from "../../lib/types";
import { media, space } from "../../ui/tokens.stylex";
import { composerChipMotion } from "../../ui/motion";
import { ModelEffortSelect } from "../ModelEffortSelect";

import { useUsageBarPref } from "../../lib/usage-bar-pref";
import { UsageRing } from "./UsageRing";

const styles = stylex.create({
  /** The one flexible item in the row, and the wrapper it has to be granted to:
   *  the model pill sits inside a Motion layout box, and pinning the shrink on
   *  the pill itself left the WRAPPER rigid: the row stayed wider than the
   *  composer and pushed the send button off its right edge on phones. It
   *  follows the "+" in source order, on every width. */
  select: { display: "inline-flex", minWidth: 0, flexShrink: 1 },
  /** The pill's toolbar-only metrics: it may shrink to a 32px stub here (the
   *  new-session footer lets it go to 0 instead), and phones tighten its
   *  padding. No width cap: the toolbar pins every other child at
   *  flex-shrink 0, so the pill already gives way exactly when the row would
   *  otherwise clip the send. A fixed cap on top of that truncated the model
   *  name while the row still had room to spare. */
  toolbarPill: {
    flexShrink: 1,
    minWidth: space.s32,
    maxWidth: "none",
    paddingInline: { default: space.s12, [media.phone]: space.s8 },
  },
});

interface ModelRowProps {
  minimized: boolean;
  models: ModelOption[];
  defaultModel: string;
  model: string;
  onModelChange: (model: string) => void;
  preferredDefaultModel: string;
  preferredDefaultEffort: string;
  onSetAsDefault: (model: string, effort?: string) => void;
  modelDisabled?: boolean;
  modelTitle?: string;
  effort?: string;
  onEffortChange?: (effort: string) => void;
  autoFallback?: boolean;
  onAutoFallbackChange?: (enabled: boolean) => void;
  speed?: SessionSpeed;
  onSpeedChange?: (speed: SessionSpeed) => void;
  accounts?: ProviderAccountOption[];
  accountId?: string;
  onAccountChange?: (accountId: string) => void;
  usage?: SessionUsage;
  disabled?: boolean;
  effortDownLabel: string | null;
  effortUpLabel: string | null;
  onOpenChange: (open: boolean) => void;
}

export function ModelRow({
  minimized,
  models,
  defaultModel,
  model,
  onModelChange,
  preferredDefaultModel,
  preferredDefaultEffort,
  onSetAsDefault,
  modelDisabled,
  modelTitle,
  effort,
  onEffortChange,
  autoFallback,
  onAutoFallbackChange,
  speed,
  onSpeedChange,
  accounts,
  accountId,
  onAccountChange,
  usage,
  disabled,
  effortDownLabel,
  effortUpLabel,
  onOpenChange,
}: ModelRowProps) {
  // With the usage bar hidden, its readouts fold down to a ring after the
  // pill. It rides in the pill's box so phones reorder the two together.
  const usageBarOn = useUsageBarPref();
  const showRing = !usageBarOn && !!usage && usage.turns > 0;
  return (
    <AnimatePresence initial={false}>
      {!minimized && (
        <motion.div
          key="model-effort"
          layout="position"
          // Measured only when the pill morphs, like its siblings in the
          // toolbar. Measured every render, it slid in from its old spot
          // whenever the composer moved for another reason (the side panel
          // or sidebar closing), crossing the + on the way.
          layoutDependency={minimized}
          {...composerChipMotion}
          {...stylex.props(styles.select)}
        >
          <ModelEffortSelect
            selection={{
              models,
              defaultModel,
              model,
              preferredDefaultModel,
              preferredDefaultEffort,
              modelDisabled,
              modelTitle,
              effort,
              autoFallback,
              speed,
              accounts,
              accountId,
              usage,
            }}
            appearance={{
              xstyle: [paletteStyles.pill, styles.toolbarPill],
              // The pill is where the effort chords are worth naming: they
              // step what it displays. Appended to the native title the
              // trigger already carries, so a reader who hovers the thing
              // they would otherwise click finds them. Not on a disabled
              // pill, where the title explains why nothing steps.
              title:
                (modelTitle || "Model and reasoning effort for this session") +
                (effortDownLabel && effortUpLabel && !disabled
                  ? `\n${effortDownLabel} / ${effortUpLabel} steps the effort`
                  : ""),
              showUsage: true,
              disabled,
            }}
            actions={{
              changeModel: onModelChange,
              setAsDefault: onSetAsDefault,
              changeEffort: onEffortChange,
              changeAutoFallback: onAutoFallbackChange,
              changeSpeed: onSpeedChange,
              changeAccount: onAccountChange,
              changeOpen: onOpenChange,
            }}
          />
          {showRing && (
            <UsageRing
              usage={usage}
              models={models}
              model={model}
              defaultModel={defaultModel}
              accounts={accounts}
              accountId={accountId}
              onOpenChange={onOpenChange}
            />
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
