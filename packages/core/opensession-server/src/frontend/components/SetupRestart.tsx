import * as stylex from "@stylexjs/stylex";
import React from "react";
import type { SetupController } from "../hooks/useSetupStatus";
import { Button } from "../ui/button";
import { LoadingState } from "../ui/state";
import { restartVeil } from "../lib/onboarding.stylex";
import {
  blur,
  color,
  corner,
  layer,
  radius,
  shadow,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";
import { Code } from "./setup-shared";

// The "changes saved — restart to apply" banner, and the veil it puts over the
// page while the server is down. Any page that can save a credential or an
// enable flag renders one, so the offer to apply the change is always where
// the change was made. The parent must be `relative` — the veil is absolute.

export function SetupRestart({ setup }: { setup: SetupController }) {
  // First-run setup applies live-readable settings as it progresses. Do not
  // interrupt /welcome with a restart prompt between steps.
  if (
    typeof window !== "undefined" &&
    /\/welcome\/?$/.test(window.location.pathname)
  ) {
    return null;
  }
  const { restartNeeded, restartState, restartServer } = setup;
  return (
    <>
      {restartNeeded && restartState !== "working" && (
        <div {...stylex.props(styles.banner)}>
          <div {...stylex.props(styles.copy)}>
            <div {...stylex.props(styles.title)}>
              Changes saved. Restart to apply.
            </div>
            <div {...stylex.props(styles.detail)}>
              {restartState === "failed" ? (
                <>
                  Still not back. Check <Code>opensession logs</Code>.
                </>
              ) : (
                "The server reads credentials and enable flags on boot. Restarts take a few seconds; running engine turns keep going."
              )}
            </div>
          </div>
          {restartState === "failed" ? (
            <Button onClick={() => restartServer(false)}>Check again</Button>
          ) : (
            <Button variant="primary" onClick={() => restartServer()}>
              Restart server
            </Button>
          )}
        </div>
      )}
      {restartState === "working" && (
        <div {...stylex.props(styles.veil)}>
          <div {...stylex.props(styles.veilStatus)}>
            <LoadingState>Restarting…</LoadingState>
          </div>
        </div>
      )}
    </>
  );
}

const styles = stylex.create({
  banner: {
    position: "sticky",
    bottom: space.s12,
    zIndex: layer.float,
    marginTop: space.s32,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s16,
    rowGap: space.s8,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.line,
    backgroundColor: color.panel,
    paddingInline: space.s16,
    paddingBlock: space.s12,
    boxShadow: shadow.lg,
  },
  copy: { minWidth: 0, flex: 1 },
  title: { fontSize: text.label, fontWeight: weight.medium, color: color.fg },
  detail: {
    marginTop: space.s2,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  veil: {
    position: "absolute",
    inset: 0,
    zIndex: layer.shellOverlay,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: tint.page75,
    WebkitBackdropFilter: blur.veil,
    backdropFilter: blur.veil,
  },
  veilStatus: {
    position: "sticky",
    top: restartVeil.statusTop,
    paddingBottom: space.s32,
  },
});
