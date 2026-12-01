import * as stylex from "@stylexjs/stylex";
import {
  color,
  corner,
  font,
  leading,
  opacity,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { runtimePopover } from "../lib/workspace.stylex";
import React, { use, useCallback, useEffect, useState } from "react";
import { NavigationContext } from "../hooks/useNavigation";
import { ListRow } from "../ui/list-row";
import { Popover } from "../ui/popover";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Dot, type DotTone } from "../ui/status";
import {
  fetchSessionSandbox,
  openSandboxDesktop,
  sandboxAction,
  type SessionSandboxStatus,
} from "../lib/api/sandboxes";
import { IconBox, IconConnections } from "./icons";
import { errorMessage } from "../lib/error-message";
import { ApiError } from "../lib/api/request";
import { sandboxProviderLabel } from "../lib/ready-sandbox-providers";
import { sandboxSleepSummary, sleepsInLabel } from "../lib/sandbox-sleep";
import { InlineAlert } from "../ui/state";

type SandboxRef = {
  provider: string;
  sandboxId?: string;
  workspace?: "bind" | "volume";
  lifecycle?: NonNullable<SessionSandboxStatus["lifecycle"]>;
};

type RunnerRef = {
  id: string;
  name: string;
  workspacePath: string;
  lifecycle?: "preparing" | "awake" | "offline" | "needs_attention";
  lastLifecycleError?: string;
};

/** Live sandbox status + lifecycle controls. The compact trigger remains the
 * old provider badge; opening it resolves provider state without polling every
 * session row in the background. */
export function SandboxBadge({
  sessionId,
  sandbox,
  runner,
}: {
  sessionId: string;
  sandbox?: SandboxRef;
  runner?: RunnerRef;
}) {
  const [open, setOpen] = useState(false);
  // Null outside the app shell (a bare badge in a test); then the desktop
  // falls back to a browser tab.
  const navigation = use(NavigationContext);
  const [status, setStatus] = useState<SessionSandboxStatus | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    await (async () => {
      setStatus(await fetchSessionSandbox(sessionId));
      setError(null);
    })().catch(async (cause) => {
      setError(errorMessage(cause, "Sandbox status unavailable"));
    });
  }, [sessionId]);

  useEffect(() => {
    if (runner) return;
    if (!open) return;
    void load();
    const timer = setInterval(() => void load(), 5000);
    return () => clearInterval(timer);
  }, [open, load, runner]);

  if (runner) {
    const label =
      runner.lifecycle === "awake"
        ? "Ready"
        : runner.lifecycle === "offline"
          ? "Offline"
          : runner.lifecycle === "needs_attention"
            ? "Needs attention"
            : "Preparing";
    const dot: DotTone =
      runner.lifecycle === "awake"
        ? "green"
        : runner.lifecycle === "offline" ||
            runner.lifecycle === "needs_attention"
          ? "faint"
          : "yellow";
    // The state dot leads the runner glyph inside the Button's icon slot.
    const runnerGlyph = (
      <span {...stylex.props(styles.glyph)}>
        <Dot tone={dot} />
        <IconConnections size={20} />
      </span>
    );
    return (
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger
          render={
            <Button
              variant="default"
              size="md"
              iconTone="full"
              icon={runnerGlyph}
              aria-label={`Runner · ${runner.name} · ${label}`}
            >
              {runner.name}
            </Button>
          }
        />
        <Popover.Popup
          side="bottom"
          align="start"
          initialFocus
          xstyle={[styles.popup]}
        >
          <div {...stylex.props(styles.summary)}>
            <div {...stylex.props(styles.heading)}>
              <Dot tone={dot} />
              <span>{label}</span>
              <span {...stylex.props(styles.runtime)}>Runtime</span>
            </div>
            <div {...stylex.props(styles.detail)}>Runner · trusted machine</div>
            <div {...stylex.props(styles.path)} title={runner.workspacePath}>
              {runner.workspacePath}
            </div>
          </div>
          {runner.lastLifecycleError ? (
            <InlineAlert appearance="plain" {...stylex.props(styles.alert)}>
              {runner.lastLifecycleError}
            </InlineAlert>
          ) : null}
        </Popover.Popup>
      </Popover.Root>
    );
  }

  // On this machine there is nothing to show; the move into a Sandbox
  // lives in the session's ⋯ menu.
  if (!sandbox?.provider || sandbox.provider === "local") return null;
  const state = status?.status || (sandbox.sandboxId ? "running" : "gone");
  // Before the popover has fetched anything, the session row's recorded
  // lifecycle is the truth: a Sandbox with no id yet is Preparing, not gone.
  const lifecycle =
    status?.lifecycle ||
    sandbox.lifecycle ||
    (state === "running"
      ? "awake"
      : state === "stopped"
        ? "sleeping"
        : "needs_attention");
  const lifecycleLabel: Record<typeof lifecycle, string> = {
    preparing: "Preparing",
    awake: "Awake",
    sleeping: "Sleeping",
    waking: "Waking",
    needs_attention: "Needs attention",
  };
  const dot: DotTone =
    lifecycle === "awake"
      ? "green"
      : lifecycle === "sleeping" || lifecycle === "waking"
        ? "yellow"
        : "faint";

  const checkpointAge = (() => {
    const at = status?.checkpoint?.at;
    if (!at) return null;
    const minutes = Math.max(
      0,
      Math.round((Date.now() - Date.parse(at)) / 60_000),
    );
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 48) return `${hours} h ago`;
    return `${Math.round(hours / 24)} d ago`;
  })();

  const sleepsIn = sleepsInLabel(status?.sleepsAt);

  async function act(action: "pause" | "resume" | "recreate" | "checkpoint") {
    if (
      action === "recreate" &&
      !window.confirm(
        "Rebuild this sandbox on a fresh machine? Its current files are checkpointed first and restored on the new one.",
      )
    )
      return;
    setWorking(action);
    setError(null);
    await (async () => {
      setStatus(await sandboxAction(sessionId, action));
    })()
      .catch(async (cause) => {
        // 428 on rebuild: the Sandbox is reachable but its files cannot be
        // checkpointed. Only an explicit second answer throws them away.
        if (
          action === "recreate" &&
          cause instanceof ApiError &&
          cause.status === 428
        ) {
          if (!window.confirm(cause.message)) return;
          try {
            setStatus(
              await sandboxAction(sessionId, action, { discard: true }),
            );
          } catch (again) {
            setError(errorMessage(again, "Could not rebuild sandbox"));
          }
          return;
        }
        setError(errorMessage(cause, `Could not ${action} sandbox`));
      })
      .finally(async () => {
        setWorking(null);
      });
  }

  async function openDesktop() {
    // Inside the app the desktop is a view tab next to Review and Terminal.
    if (navigation) {
      setOpen(false);
      navigation.openDesktop();
      return;
    }
    // Without a workspace to host the tab, open the desktop in a browser tab
    // inside the click so popup blockers allow it, then point it at the
    // minted URL once the provider answers.
    const tab = window.open("", "_blank");
    setWorking("desktop");
    setError(null);
    await (async () => {
      const desktop = await openSandboxDesktop(sessionId);
      if (!desktop.url)
        throw new Error("Open the session to watch this desktop");
      if (tab) {
        tab.opener = null;
        tab.location.href = desktop.url;
      } else {
        window.location.assign(desktop.url);
      }
    })()
      .catch(async (cause) => {
        tab?.close();
        setError(errorMessage(cause, "Could not open the desktop"));
      })
      .finally(async () => {
        setWorking(null);
      });
  }

  // The state dot leads the sandbox glyph inside the Button's icon slot.
  const sandboxGlyph = (
    <span {...stylex.props(styles.glyph)}>
      <Dot tone={dot} />
      <IconBox size={20} />
    </span>
  );
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        render={
          <Button
            variant="default"
            size="md"
            iconTone="full"
            icon={sandboxGlyph}
            data-testid="sandbox-badge"
            aria-label={`${sandboxProviderLabel(sandbox.provider)} Sandbox · ${lifecycleLabel[lifecycle]}`}
          >
            {sandboxProviderLabel(sandbox.provider)}
          </Button>
        }
      />
      <Popover.Popup
        side="bottom"
        align="start"
        initialFocus
        xstyle={[styles.popup]}
      >
        <div {...stylex.props(styles.summary)}>
          <div {...stylex.props(styles.heading)}>
            <Dot tone={dot} />
            <span>{lifecycleLabel[lifecycle]}</span>
            <span {...stylex.props(styles.runtime)}>Runtime</span>
          </div>
          <div {...stylex.props(styles.detail)}>
            {sandboxSleepSummary(sandbox.provider)}
          </div>
          {(lifecycle === "preparing" || lifecycle === "waking") &&
          status?.lifecycleNote ? (
            <div {...stylex.props(styles.note)}>{status.lifecycleNote}</div>
          ) : null}
          {lifecycle === "awake" && sleepsIn ? (
            <div {...stylex.props(styles.note)}>{sleepsIn}</div>
          ) : null}
          {lifecycle === "awake" && status ? (
            <div {...stylex.props(styles.note)}>
              {status.agentConnected
                ? "Connected through the Sandbox agent"
                : `Commands go through the ${sandboxProviderLabel(sandbox.provider)} API`}
            </div>
          ) : null}
          {status?.cwd ? (
            <div {...stylex.props(styles.path)} title={status.cwd}>
              {status.cwd}
            </div>
          ) : null}
          {status ? (
            <div
              {...stylex.props(styles.note)}
              title={
                status.checkpoint
                  ? `Checkpoint ${status.checkpoint.commit.slice(0, 12)} on ${status.checkpoint.branch}, saved to origin`
                  : undefined
              }
            >
              {checkpointAge
                ? `Checkpoint saved ${checkpointAge}`
                : "No checkpoint yet"}
            </div>
          ) : null}
        </div>
        {lifecycle === "awake" && status?.canDesktop ? (
          <ListRow
            align="center"
            {...stylex.props(styles.action)}
            disabled={Boolean(working)}
            onClick={() => void openDesktop()}
          >
            {working === "desktop" ? "Opening desktop…" : "Open desktop"}
          </ListRow>
        ) : null}
        {lifecycle === "awake" && status?.canPause ? (
          <ListRow
            align="center"
            {...stylex.props(styles.action)}
            disabled={Boolean(working || status.busy)}
            onClick={() => void act("pause")}
          >
            {working === "pause" ? "Sleeping…" : "Sleep sandbox"}
          </ListRow>
        ) : null}
        {(lifecycle === "sleeping" || lifecycle === "needs_attention") &&
        status?.canResume ? (
          <ListRow
            align="center"
            {...stylex.props(styles.action)}
            disabled={Boolean(working)}
            onClick={() => void act("resume")}
          >
            {working === "resume" ? "Waking…" : "Wake sandbox"}
          </ListRow>
        ) : null}
        {lifecycle === "awake" ? (
          <ListRow
            align="center"
            {...stylex.props(styles.action)}
            disabled={Boolean(working || status?.busy)}
            onClick={() => void act("checkpoint")}
          >
            {working === "checkpoint" ? "Saving…" : "Save checkpoint now"}
          </ListRow>
        ) : null}
        {status?.materialized !== false || state !== "gone" ? (
          <ListRow
            align="center"
            {...stylex.props(
              styles.action,
              !status?.checkpoint && styles.destructive,
            )}
            disabled={Boolean(working || status?.busy)}
            onClick={() => void act("recreate")}
          >
            {working === "recreate" ? "Rebuilding…" : "Rebuild sandbox"}
          </ListRow>
        ) : null}
        {status?.logs?.setup || status?.logs?.resume ? (
          <details {...stylex.props(styles.logs)}>
            <summary {...stylex.props(styles.logsSummary)}>
              Lifecycle logs
            </summary>
            <pre {...stylex.props(styles.logsBody)}>
              {status.logs.setup ? `setup\n${status.logs.setup}` : ""}
              {status.logs.resume ? `\nresume\n${status.logs.resume}` : ""}
            </pre>
          </details>
        ) : null}
        {status?.lastLifecycleError || error ? (
          <InlineAlert appearance="plain" {...stylex.props(styles.alert)}>
            {status?.lastLifecycleError || error}
          </InlineAlert>
        ) : null}
      </Popover.Popup>
    </Popover.Root>
  );
}

const styles = stylex.create({
  popup: { width: runtimePopover.width, padding: space.s10 },
  alert: { paddingInline: space.s8, paddingBlock: space.s6 },
  // The popover's actions are popup rows, so they are ListRows: the label
  // centred, dimmed while another action runs.
  action: {
    fontSize: text.label,
    pointerEvents: { default: null, ":disabled": "none" },
    opacity: { default: null, ":disabled": opacity.glyphResting },
  },
  destructive: { color: color.red },
  glyph: {
    display: "flex",
    alignItems: "center",
    gap: space.s6,
  },
  summary: {
    paddingInline: space.s8,
    paddingTop: space.s4,
    paddingBottom: space.s8,
  },
  heading: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    fontSize: text.label,
    lineHeight: leading.small,
    fontWeight: weight.strong,
    color: color.fg,
  },
  runtime: {
    marginLeft: "auto",
    fontWeight: weight.medium,
    color: color.faint,
  },
  detail: {
    marginTop: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  path: {
    marginTop: space.s4,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: font.mono,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  note: {
    marginTop: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  logs: {
    marginTop: space.s4,
    borderRadius: radius.md,
    backgroundColor: color.page,
    paddingInline: space.s10,
    paddingBlock: space.s8,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
    ["cornerShape"]: corner.squircle,
  },
  logsSummary: {
    cursor: "pointer",
    fontWeight: weight.strong,
    color: color.fg,
  },
  logsBody: {
    marginTop: space.s8,
    maxHeight: runtimePopover.logsHeight,
    overflow: "auto",
    fontFamily: font.mono,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    whiteSpace: "pre-wrap",
  },
});
