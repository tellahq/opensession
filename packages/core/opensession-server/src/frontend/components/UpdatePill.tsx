import * as stylex from "@stylexjs/stylex";
import { os1Shell } from "../lib/os1-shell";
import React, { useEffect, useState } from "react";
import { z } from "zod";
import type { WSServerMessage } from "../lib/types";
import { PRODUCT_NAME } from "../lib/brand";
import { subscribeFrontendVersion } from "../lib/frontend-version";
import { onShellUpdated } from "../lib/push";
import { PERSISTENT_NOTICE_CARD } from "../lib/notification-classes";
import { chordFromEvent, glyphsFor } from "../lib/shortcuts";
import { Button } from "../ui/button";
import {
  color,
  leading,
  media,
  motion,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { SELECTABLE } from "../ui/dialog-styles";
import { sx } from "../ui/sx";
import { updateToastScale } from "../lib/sidebar.stylex";

/** The update control slides up into place as it appears (the same motion
 *  as base-keyframes.css's `update-toast-in`). */
const toastIn = stylex.keyframes({
  from: { opacity: 0, transform: updateToastScale.from },
  to: { opacity: 1, transform: updateToastScale.to },
});

const pillStyles = stylex.create({
  // Motion the Button sets none of, so a separate class is safe.
  enter: {
    animationName: { default: toastIn, [media.reducedMotion]: "none" },
    animationDuration: motion.long,
    animationTimingFunction: motion.ease,
  },
  // In the phone app header's brand row it sits after the title.
  afterTitle: {
    order: {
      default: null,
      [media.phone]: { default: null, ":is(.app-brand *)": 3 },
    },
  },
  copy: {
    display: "flex",
    minWidth: 0,
    flex: "1 1 0%",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: space.s2,
  },
  line: {
    maxWidth: "100%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontWeight: weight.medium,
    lineHeight: leading.tight,
  },
  title: { fontSize: text.label, color: color.fg },
  detail: { fontSize: text.meta, color: color.dim },
  actions: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
  },
});
import { Tooltip } from "../ui/tooltip";
import { IconArrowDownCircle } from "./icons";

const styles = stylex.create({
  // The minibar's column gap is 4px; the update icon keeps a little more
  // room from the account avatar under it.
  icon: { marginBottom: space.s6 },
});

interface Props {
  addHandler: (handler: (msg: WSServerMessage) => void) => () => void;
  // "card" is the standalone notice card. "pill" is the compact topbar
  // variant that sits next to the brand logo on phones. "footer" is the
  // desktop one: a small accent button beside Settings at the bottom of the
  // sidebar, so the nudge lives in the chrome rather than floating over it.
  // "icon" is the new layout's: one round accent button in the minibar, above
  // your account, with the words in its tooltip.
  variant?: "card" | "pill" | "footer" | "icon";
}

/** Grace before a forced update reloads a VISIBLE tab (hidden tabs reload
 *  immediately) — long enough to finish a thought, short enough that a
 *  protocol-break deploy converges in under a minute. */
const FORCE_GRACE_MS = 20_000;

/** The minibar button's shortcut: the reload chord, which already refreshes a
 *  browser tab onto the new bundle. A staged shell update takes it over so it
 *  relaunches and installs instead. */
const UPDATE_CHORD = "mod+r";

const shellUpdateStateSchema = z.object({
  state: z.enum(["idle", "available", "downloaded"]),
  version: z.string().nullable().optional(),
});

type ShellUpdateState = z.infer<typeof shellUpdateStateSchema>;

type ShellUpdates = {
  onState: (cb: (state: ShellUpdateState) => void) => (() => void) | undefined;
  install: () => void;
};

/** The mac shell's updater bridge — absent in a browser. `onState` replays the
 *  current state on subscribe, so a reload re-surfaces a staged update. */
function os1Updates(): ShellUpdates | undefined {
  const updates = os1Shell()?.updates;
  if (
    !(updates instanceof Object) ||
    !("onState" in updates) ||
    !(updates.onState instanceof Function) ||
    !("install" in updates) ||
    !(updates.install instanceof Function)
  )
    return undefined;

  const onState = updates.onState.bind(updates);
  const install = updates.install.bind(updates);
  return {
    onState: (callback) => {
      const handleState = (
        value: Parameters<typeof shellUpdateStateSchema.safeParse>[0],
      ) => {
        const state = shellUpdateStateSchema.safeParse(value);
        if (state.success) callback(state.data);
      };
      const unsubscribe = onState(handleState);
      return unsubscribe instanceof Function ? () => unsubscribe() : undefined;
    },
    install: () => install(),
  };
}

/**
 * The one "a new version is available" nudge, for both kinds of update:
 *
 *  - The **web bundle**, from the server's `frontend_updated` broadcast after
 *    an in-process rebuild (no restart, so running sessions are untouched) —
 *    a page refresh picks it up.
 *  - The **mac shell binary**, from the Squirrel updater behind
 *    `window.os1.updates` (packages/clients/mac/src/preload.js) — a relaunch installs it.
 *    We stay quiet through its "available" (still downloading) state: there is
 *    nothing to act on until it reports "downloaded".
 *
 * A staged shell update wins, because relaunching also loads the newest
 * frontend — so there is never more than one update message on screen.
 *
 * Acting is normally optional — new page loads already get the new build; this
 * just nudges already-open tabs — so it's non-blocking (it never covers the
 * composer). Desktop shows a button in the sidebar's account footer; phones
 * show a compact pill in the top bar, right after the brand logo.
 *
 * `force: true` broadcasts (POST /api/admin/frontend-reload — sent before a
 * server-side protocol change that old bundles can't follow) auto-reload
 * instead: hidden tabs immediately, visible tabs after a counted-down grace
 * shown on the pill/toast, or the moment the tab is hidden mid-countdown.
 */
export function UpdatePill({ addHandler, variant = "card" }: Props) {
  const [show, setShow] = useState(false);
  const [by, setBy] = useState<string | null>(null);
  const [forceAt, setForceAt] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [shellVersion, setShellVersion] = useState<string | null>(null);
  const [shellReady, setShellReady] = useState(false);

  function refresh() {
    if (refreshing) return;
    setRefreshing(true);
    if (shellReady) {
      os1Updates()?.install();
      return;
    }
    // Let feedback paint before a potentially slow network-first navigation.
    setTimeout(() => location.reload(), 50);
  }

  useEffect(
    () =>
      addHandler((msg) => {
        if (msg.type !== "frontend_updated") return;
        setShow(true);
        if (msg.by) setBy(msg.by);
        if (msg.force) {
          if (document.hidden) {
            location.reload();
            return;
          }
          // Repeat broadcasts keep the EARLIEST deadline (no countdown resets).
          setForceAt((prev) => prev ?? Date.now() + FORCE_GRACE_MS);
        }
      }),
    [addHandler],
  );

  // Backstop for a window that missed the broadcast (an Electron renderer
  // asleep through the rebuild, a socket that reconnected across it): poll the
  // build version and nudge. Never forces — same non-blocking nudge as above.
  useEffect(() => subscribeFrontendVersion(() => setShow(true)), []);

  // A launch the service worker answered from its shell cache because the
  // server was slow: the late answer named a newer bundle, so this page is
  // already behind. Same nudge, never forced (sw.js shellNavigate).
  useEffect(() => onShellUpdated(() => setShow(true)), []);

  useEffect(() => {
    const updates = os1Updates();
    if (!updates?.onState) return;
    return updates.onState((s) => {
      setShellReady(s.state === "downloaded");
      setShellVersion(s.version ?? null);
    });
  }, []);

  useEffect(() => {
    if (forceAt == null) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((forceAt - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left <= 0) location.reload();
    };
    tick();
    const iv = setInterval(tick, 500);
    // A tab backgrounded mid-countdown reloads right away — nobody's looking.
    const onVis = () => {
      if (document.hidden) location.reload();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [forceAt]);

  // ⌘R is what the minibar button advertises. For a new web bundle the
  // browser's own reload already does the right thing; a staged shell update
  // needs the relaunch, so take the chord over for it. Forced reloads keep the
  // plain reload, as the button does.
  const shellRelaunch = variant === "icon" && shellReady && forceAt == null;
  useEffect(() => {
    if (!shellRelaunch) return;
    const onKey = (e: KeyboardEvent) => {
      if (chordFromEvent(e) !== UPDATE_CHORD) return;
      e.preventDefault();
      setRefreshing(true);
      os1Updates()?.install();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shellRelaunch]);

  if (!show && !shellReady) return null;

  const forced = secondsLeft != null;
  // A staged shell update replaces the refresh with a relaunch, which installs
  // the binary AND loads the newest frontend. Forced reloads still win: they
  // exist because the open bundle can no longer talk to the server.
  const restart = shellReady && !forced;
  const action = refreshing
    ? restart
      ? "Restarting…"
      : "Refreshing…"
    : forced
      ? "Refresh now"
      : restart
        ? "Restart"
        : "Refresh";
  const detail = restart ? shellVersion : by;

  if (variant === "icon") {
    const label = refreshing
      ? restart
        ? "Relaunching…"
        : "Refreshing…"
      : forced
        ? `Updating in ${secondsLeft}s`
        : restart
          ? "Relaunch to update"
          : "Refresh to update";
    const hint = refreshing
      ? label
      : forced
        ? `Updating in ${secondsLeft}s. Click to refresh now.`
        : restart
          ? `${PRODUCT_NAME} ${shellVersion ?? "update"} is ready. Relaunch to install it.`
          : `New update available${by ? ` (${by})` : ""}. Click to refresh.`;
    return (
      <Tooltip
        label={label}
        side="right"
        shortcut={refreshing ? undefined : glyphsFor(UPDATE_CHORD)}
      >
        <Button
          variant="primary"
          size="md"
          icon={
            // An arrow in a ring, the mark of an update rather than a
            // direction. The arrow drops out of the ring and lands again
            // each time the pointer enters; the ring clips it.
            <IconArrowDownCircle
              size={22}
              arrowClassName="motion-safe:[button:hover:not(:disabled)_&]:animate-arrow-drop"
            />
          }
          onClick={refresh}
          disabled={refreshing}
          aria-label={hint}
          xstyle={styles.icon}
        />
      </Tooltip>
    );
  }

  if (variant === "footer") {
    const label = refreshing
      ? restart
        ? "Restarting…"
        : "Refreshing…"
      : forced
        ? `Update ${secondsLeft}s`
        : "Update";
    const hint = forced
      ? `Updating in ${secondsLeft}s. Click to refresh now.`
      : restart
        ? `${PRODUCT_NAME} ${shellVersion ?? "update"} is ready. Restart to install it.`
        : `New update available${by ? ` (${by})` : ""}. Click to refresh.`;
    return (
      <Tooltip label={hint} side="top" multiline>
        <Button
          variant="primary"
          size="sm"
          className={stylex.props(pillStyles.enter).className}
          onClick={refresh}
          disabled={refreshing}
          role="status"
          aria-live="polite"
          aria-label={hint}
        >
          {label}
        </Button>
      </Tooltip>
    );
  }

  if (variant === "pill") {
    return (
      <Button
        variant="primary"
        size="sm"
        className={
          stylex.props(pillStyles.enter, pillStyles.afterTitle).className
        }
        onClick={refresh}
        disabled={refreshing}
        role="status"
        aria-live="polite"
        title={
          forced
            ? `Updating in ${secondsLeft}s. Tap to refresh now.`
            : restart
              ? `${PRODUCT_NAME} ${shellVersion ?? "update"} is ready. Tap to restart and install it.`
              : `A new update is available${by ? ` (${by})` : ""}. Tap to refresh.`
        }
      >
        {refreshing
          ? restart
            ? "Restarting…"
            : "Refreshing…"
          : forced
            ? `Update ${secondsLeft}s`
            : "Update"}
      </Button>
    );
  }

  return (
    <div className={PERSISTENT_NOTICE_CARD} role="status" aria-live="polite">
      <div {...stylex.props(pillStyles.copy)}>
        <span {...sx([pillStyles.line, pillStyles.title], SELECTABLE)}>
          {forced
            ? `Updating in ${secondsLeft}s…`
            : restart
              ? "Update ready"
              : "New update available"}
        </span>
        {detail && (
          <Tooltip label={detail} side="top" multiline>
            <span {...stylex.props(pillStyles.line, pillStyles.detail)}>
              {detail}
            </span>
          </Tooltip>
        )}
      </div>
      <div {...stylex.props(pillStyles.actions)}>
        <Button
          variant="primary"
          size="sm"
          onClick={refresh}
          disabled={refreshing}
        >
          {action}
        </Button>
      </div>
    </div>
  );
}
