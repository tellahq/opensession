import * as stylex from "@stylexjs/stylex";
import { color, text } from "../ui/tokens.stylex";
import { useEffect } from "react";
import type { PreviewPortalRecipe, PreviewStatus } from "../lib/api";
import { portalTargetFor, type PortalTarget } from "../lib/portals";
import { Button } from "../ui/button";
import { Menu } from "../ui/menu";
import { SpinnerHalo } from "../ui/spinner";
import { toast } from "../ui/toast";
import { Tooltip } from "../ui/tooltip";
import { IconPlayOutline } from "./icons";

/** The recipes the button can start, each with its open target once live. */
export function launchablePortals(
  sessionId: string,
  status: PreviewStatus | null,
): { recipe: PreviewPortalRecipe; target: PortalTarget | null }[] {
  const services = status?.services ?? [];
  return (status?.portalRecipes ?? [])
    .filter((recipe) => recipe.command || recipe.skill)
    .map((recipe) => {
      const service = recipe.serviceKey
        ? services.find((candidate) => candidate.key === recipe.serviceKey)
        : null;
      return {
        recipe,
        target: service ? portalTargetFor(sessionId, service) : null,
      };
    });
}

/**
 * The session header's play button: starts the repository's declared Portal
 * (or wakes it) and opens it in the Portal pane. Several declared Portals get
 * a menu. Hidden when the repository declares none.
 */
export function PortalLaunchButton({
  sessionId,
  status,
  launching,
  onLaunchingChange,
  onStart,
  onOpen,
}: {
  sessionId: string;
  status: PreviewStatus | null;
  launching: string | null;
  onLaunchingChange: (recipeId: string | null) => void;
  onStart: (recipe: PreviewPortalRecipe) => Promise<void>;
  onOpen: (target: PortalTarget) => void;
}) {
  const portals = launchablePortals(sessionId, status);
  const pending = portals.find((portal) => portal.recipe.id === launching);
  const pendingService = pending?.recipe.serviceKey
    ? status?.services.find(
        (service) => service.key === pending.recipe.serviceKey,
      )
    : null;

  // Open the Portal the moment the status poll reports it live, or give up
  // with a toast when its service fails.
  useEffect(() => {
    if (!launching) return;
    if (pending?.target) {
      onLaunchingChange(null);
      onOpen(pending.target);
    } else if (pendingService?.state === "failed") {
      onLaunchingChange(null);
      toast(`${pending?.recipe.name ?? "Portal"} failed to start`, {
        variant: "error",
      });
    }
  }, [launching, pending, pendingService, onLaunchingChange, onOpen]);

  if (!portals.length) return null;

  function launch(portal: (typeof portals)[number]) {
    if (portal.target) {
      onOpen(portal.target);
      return;
    }
    if (launching) return;
    const { recipe } = portal;
    // A skill-only recipe asks the agent to start it; nothing to wait on here.
    if (!recipe.command) {
      void onStart(recipe).catch(showError);
      return;
    }
    onLaunchingChange(recipe.id);
    void onStart(recipe).catch((cause) => {
      onLaunchingChange(null);
      showError(cause);
    });
  }

  const busy = launching != null;
  // Green while a Portal runs: the glyph carries it, so the Button keeps
  // its own ghost look.
  const running = portals.some((portal) => portal.target);
  // Starting keeps the play glyph and turns a hairline arc around it, the
  // same halo the preview globe wears while a deploy builds.
  const icon = (
    <SpinnerHalo spinning={busy}>
      <IconPlayOutline size={20} {...stylex.props(running && styles.running)} />
    </SpinnerHalo>
  );
  const label = busy
    ? `Starting ${pending?.recipe.name ?? "Portal"}`
    : portals.length === 1
      ? portals[0].target
        ? `Open ${portals[0].recipe.name}`
        : `Start ${portals[0].recipe.name}`
      : "Start a Portal";

  if (portals.length === 1)
    return (
      <Tooltip label={label}>
        <Button
          variant="ghost"
          size="md"
          icon={icon}
          aria-label={label}
          aria-busy={busy || undefined}
          onClick={() => launch(portals[0])}
        />
      </Tooltip>
    );

  return (
    <Menu.Root>
      <Tooltip label={label}>
        <Menu.Trigger
          render={<Button variant="ghost" size="md" icon={icon} />}
          aria-label={label}
          aria-busy={busy || undefined}
        />
      </Tooltip>
      <Menu.Popup align="end" sideOffset={6}>
        {portals.map((portal) => (
          <Menu.Item
            key={portal.recipe.id}
            disabled={!portal.target && busy}
            onClick={() => launch(portal)}
          >
            <span {...stylex.props(styles.name)}>{portal.recipe.name}</span>
            <span {...stylex.props(styles.action)}>
              {portal.target
                ? "Open"
                : launching === portal.recipe.id
                  ? "Starting"
                  : "Start"}
            </span>
          </Menu.Item>
        ))}
      </Menu.Popup>
    </Menu.Root>
  );
}

function showError(cause: unknown) {
  toast(cause instanceof Error ? cause.message : String(cause), {
    variant: "error",
  });
}

const styles = stylex.create({
  running: { color: color.green },
  name: {
    minWidth: 0,
    flexGrow: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  action: {
    flexShrink: 0,
    fontSize: text.label,
    color: color.faint,
  },
});
