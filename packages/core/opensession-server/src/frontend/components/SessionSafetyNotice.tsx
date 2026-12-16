import { useState } from "react";
import type { SessionSafetyState } from "../lib/types";
import * as stylex from "@stylexjs/stylex";
import { Button } from "../ui/button";
import {
  color,
  corner,
  geometry,
  leading,
  media,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";

const styles = stylex.create({
  card: {
    marginInline: "auto",
    marginBlock: { default: space.s16, [media.phone]: space.s12 },
    width: "100%",
    maxWidth: geometry.sessionColumn,
    borderRadius: { default: radius.card, [media.phone]: radius.card },
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.yellowSoft,
    padding: space.s16,
    color: color.fg,
  },
  title: { margin: 0, fontSize: text.body, fontWeight: weight.strong },
  explanation: {
    marginTop: space.s4,
    textWrap: "pretty",
    fontSize: text.body,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  error: {
    marginTop: space.s12,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.red,
  },
  actions: {
    marginTop: space.s16,
    display: "flex",
    flexWrap: "wrap",
    flexDirection: { default: "row", [media.phone]: "column" },
    alignItems: { default: "center", [media.phone]: "stretch" },
    gap: space.s8,
  },
});

export function SessionSafetyNotice({
  safety,
  onContinue,
  onRepair,
}: {
  safety: SessionSafetyState;
  onContinue: () => void;
  onRepair?: () => Promise<void>;
}) {
  const [repairing, setRepairing] = useState(false);
  const [repairError, setRepairError] = useState<string | null>(null);

  return (
    <section
      aria-labelledby="session-safety-title"
      {...stylex.props(styles.card)}
    >
      <h2 id="session-safety-title" {...stylex.props(styles.title)}>
        Paused for safety
      </h2>
      <p {...stylex.props(styles.explanation)}>{safety.explanation}</p>
      {repairError && (
        <p
          role="alert"
          // `selectable`: base.css lets a reader copy an error out.
          className={`selectable ${stylex.props(styles.error).className}`}
        >
          {repairError}
        </p>
      )}
      <div {...stylex.props(styles.actions)}>
        {onRepair && safety.repairAvailable ? (
          <>
            <Button
              variant="primary"
              size="lg"
              disabled={repairing}
              onClick={() => {
                setRepairing(true);
                setRepairError(null);
                void onRepair()
                  .catch((error) =>
                    setRepairError(
                      error instanceof Error
                        ? error.message
                        : "This session could not be recovered safely.",
                    ),
                  )
                  .finally(() => setRepairing(false));
              }}
            >
              {repairing ? "Recovering" : "Continue in this session"}
            </Button>
            <Button size="lg" disabled={repairing} onClick={onContinue}>
              Continue in a new session
            </Button>
          </>
        ) : (
          <Button variant="primary" size="lg" onClick={onContinue}>
            Continue in a new session
          </Button>
        )}
      </div>
    </section>
  );
}
