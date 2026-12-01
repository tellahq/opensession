import * as stylex from "@stylexjs/stylex";
import {
  color,
  controlHeight,
  geometry,
  layer,
  leading,
  opacity,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { Dot } from "../ui/status";
import { ApiError } from "../lib/api/request";
import {
  openSandboxDesktop,
  sandboxAction,
  type SandboxDesktopLink,
} from "../lib/api/sandboxes";
import { errorMessage } from "../lib/error-message";
import { Button } from "../ui/button";
import { PageLoader } from "../ui/page-loader";
import { IconArrowUpRight, IconBox, IconRestore } from "./icons";
import { VncDesktop } from "./VncDesktop";

/** Re-mint this long before a signed desktop URL expires (Daytona: 1h). */
const REMINT_LEAD_MS = 60_000;

type DesktopState =
  | { phase: "loading" }
  | { phase: "ready"; link: SandboxDesktopLink }
  | { phase: "asleep" }
  | { phase: "error"; message: string };

/**
 * The Sandbox desktop as a center pane: the same live screen the agent drives
 * through `opensession-desktop`, embedded so a person can watch or take over
 * without leaving the session. The URL is minted per mount and never stored.
 */
export function SandboxDesktopPane({ sessionId }: { sessionId: string }) {
  const [state, setState] = useState<DesktopState>({ phase: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [frameLoading, setFrameLoading] = useState(true);
  const [waking, setWaking] = useState(false);

  const reload = useCallback(() => {
    setState({ phase: "loading" });
    setFrameLoading(true);
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    openSandboxDesktop(sessionId)
      .then((link) => {
        if (!cancelled) setState({ phase: "ready", link });
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        if (cause instanceof ApiError && cause.status === 409)
          setState({ phase: "asleep" });
        else
          setState({
            phase: "error",
            message: errorMessage(cause, "Could not open the desktop"),
          });
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, attempt]);

  // A signed URL stops working after its TTL; fetch a fresh one just before.
  const expiresAt = state.phase === "ready" ? state.link.expiresAt : undefined;
  useEffect(() => {
    if (!expiresAt) return;
    const delay = Math.max(1_000, expiresAt - REMINT_LEAD_MS - Date.now());
    const timer = setTimeout(reload, delay);
    return () => clearTimeout(timer);
  }, [expiresAt, reload]);

  function wake() {
    setWaking(true);
    sandboxAction(sessionId, "resume")
      .then(reload)
      .catch((cause: unknown) => {
        setState({
          phase: "error",
          message: errorMessage(cause, "Could not wake the sandbox"),
        });
      })
      .finally(() => setWaking(false));
  }

  const url = state.phase === "ready" ? state.link.url : null;
  const vnc = state.phase === "ready" ? state.link.vnc : null;
  const live = Boolean(url || vnc);

  return (
    <div {...stylex.props(styles.pane)}>
      <div {...stylex.props(styles.toolbar)}>
        <Dot tone={live ? "green" : "line"} />
        <div {...stylex.props(styles.heading)}>
          <IconBox size={20} {...stylex.props(styles.glyph)} />
          <span {...stylex.props(styles.title)}>
            Sandbox desktop
            {state.phase === "asleep" ? " · asleep" : ""}
          </span>
        </div>
        <Button
          variant="ghost"
          size="md"
          icon={<IconRestore size={20} />}
          onClick={reload}
          disabled={state.phase === "loading"}
          aria-label="Reload the desktop"
          title="Reload"
        />
        {vnc ? null : (
          <Button
            variant="ghost"
            size="md"
            icon={<IconArrowUpRight size={20} />}
            disabled={!url}
            onClick={() => {
              if (url) window.open(url, `desktop-${sessionId}`, "noopener");
            }}
            aria-label="Open the desktop in a separate browser window"
            title="Open in browser"
          />
        )}
      </div>
      <div {...stylex.props(styles.stage)}>
        {state.phase === "loading" || (url && frameLoading) ? (
          <div
            role="status"
            aria-label="Loading the desktop"
            {...stylex.props(styles.loading)}
          >
            <PageLoader {...stylex.props(styles.loader)} />
          </div>
        ) : null}
        {state.phase === "asleep" ? (
          <DesktopNotice
            title="The sandbox is asleep"
            detail="Wake it to see its desktop. It sleeps again between turns."
            action={
              <Button
                variant="default"
                size="md"
                onClick={wake}
                disabled={waking}
              >
                {waking ? "Waking…" : "Wake sandbox"}
              </Button>
            }
          />
        ) : state.phase === "error" ? (
          <DesktopNotice
            title="Desktop unavailable"
            detail={state.message}
            action={
              <Button variant="default" size="md" onClick={reload}>
                Try again
              </Button>
            }
          />
        ) : vnc ? (
          <VncDesktop
            key={`${vnc.streamPath}#${attempt}`}
            streamPath={vnc.streamPath}
            password={vnc.password}
            onRetry={reload}
          />
        ) : url ? (
          <iframe
            key={`${url}#${attempt}`}
            {...stylex.props(styles.frame)}
            src={url}
            title="Sandbox desktop"
            onLoad={() => setFrameLoading(false)}
            allow="clipboard-read; clipboard-write; fullscreen; autoplay"
            sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-downloads"
          />
        ) : null}
      </div>
    </div>
  );
}

function DesktopNotice({
  title,
  detail,
  action,
}: {
  title: string;
  detail: string;
  action: ReactNode;
}) {
  return (
    <div {...stylex.props(styles.notice)}>
      <IconBox size={40} {...stylex.props(styles.noticeGlyph)} />
      <div {...stylex.props(styles.noticeText)}>
        <div {...stylex.props(styles.noticeTitle)}>{title}</div>
        <div {...stylex.props(styles.noticeDetail)}>{detail}</div>
      </div>
      {action}
    </div>
  );
}

const styles = stylex.create({
  loader: { color: color.dim },
  pane: {
    display: "flex",
    height: "100%",
    minHeight: 0,
    flexDirection: "column",
    backgroundColor: color.panel,
  },
  toolbar: {
    display: "flex",
    minHeight: controlHeight.touch,
    alignItems: "center",
    gap: space.s8,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderColor: color.divider,
    paddingInline: space.s12,
    paddingBlock: space.s6,
  },
  heading: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    alignItems: "center",
    gap: space.s8,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  glyph: {
    flexShrink: 0,
    opacity: opacity.glyphMuted,
  },
  title: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  stage: {
    position: "relative",
    minHeight: 0,
    flex: 1,
    backgroundColor: color.page,
  },
  loading: {
    pointerEvents: "none",
    position: "absolute",
    inset: 0,
    zIndex: layer.sticky,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.panel,
  },
  frame: {
    display: "block",
    height: "100%",
    width: "100%",
    borderStyle: "solid",
    borderWidth: 0,
    backgroundColor: color.page,
  },
  notice: {
    display: "flex",
    height: "100%",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: space.s16,
    padding: space.s32,
    textAlign: "center",
  },
  noticeGlyph: {
    color: color.dim,
  },
  noticeText: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: space.s4,
  },
  noticeTitle: {
    fontSize: text.body,
    lineHeight: leading.body,
    fontWeight: weight.medium,
    color: color.fg,
  },
  noticeDetail: {
    maxWidth: geometry.dialogSm,
    fontSize: text.label,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
});
