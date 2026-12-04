import { focusStyles } from "../ui/focus-styles";
import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import {
  color,
  controlHeight,
  corner,
  media,
  motion,
  opacity,
  radius,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";
import { section } from "../ui/section";
import { sandboxSleepKeeps, sleepsInLabel } from "../lib/sandbox-sleep";
import { useState } from "react";
import type {
  PreviewPortalRecipe,
  PreviewService,
  PreviewStatus,
} from "../lib/api";
import { portalTargetFor, type PortalTarget } from "../lib/portals";

import { cn } from "../ui/cn";
import { Button } from "../ui/button";
import { ListRow } from "../ui/list-row";
import { InlineAlert } from "../ui/state";
import { Dot } from "../ui/status";
import { Spinner } from "../ui/spinner";
import { IconArrowUpRight, IconPin } from "./icons";
import { PanelPageHeader } from "./PanelPageHeader";

/** A plain divided list. Portal rows do not need a shared grey plate around
 * them: the panel itself is already their surface. */

/** What a service row says on its right: where it is, in one word. */
function statusLabel(
  service: PreviewService,
  target: PortalTarget | null,
  active: boolean,
): string {
  if (service.state === "sleeping") return "Sleeping · opens on demand";
  if (service.state === "waking") return "Waking";
  if (target) return active ? "Open" : "Running";
  if (service.running) {
    if (service.state === "starting") return "Starting";
    return "Unavailable";
  }
  return service.state === "failed" ? "Failed" : `Port ${service.port}`;
}

function providerName(id: string): string {
  if (id === "daytona") return "Daytona";
  if (id === "box") return "Boat";
  if (id === "tart") return "Mac VM";
  if (id === "usecomputer") return "use.computer";
  if (id === "modal") return "Modal";
  return id;
}

/** One line on where a host session's Portals run when the project sends
 * them to a Sandbox of their own, and how that machine is doing. */
function portalSandboxNote(
  portalSandbox: NonNullable<PreviewStatus["portalSandbox"]>,
): string {
  const name = providerName(portalSandbox.provider);
  switch (portalSandbox.lifecycle) {
    case "preparing":
      return portalSandbox.note
        ? `${portalSandbox.note.replace(/\.$/, "")}. The ${name} Sandbox starts once there is room.`
        : `Preparing a ${name} Sandbox for this project's Portals…`;
    case "waking":
      return `Waking the ${name} Sandbox that runs this project's Portals…`;
    case "sleeping":
      return `Portals run in a ${name} Sandbox, asleep now. Starting one wakes it.`;
    case "needs_attention":
      return `The ${name} Sandbox for this project's Portals needs attention${portalSandbox.error ? `: ${portalSandbox.error}` : "."} Start a Portal to try again.`;
    default:
      return `Portals run in a ${name} Sandbox, refreshed after every turn.`;
  }
}

function DiscoveringRow() {
  return (
    <div {...stylex.props(styles.discovering)}>
      <Spinner />
      Discovering services…
    </div>
  );
}

/**
 * The portals page: the panel one level deeper, opened from the Portals item
 * in the panel's tab strip. The recipes this repository can start, every
 * discovered service, and the restart and stop controls for the ones we manage.
 */
export function PortalsPage({
  sessionId,
  status,
  activePortal,
  onBack,
  hideHeader = false,
  onOpenPortal,
  onPinPortal,
  onStartPortal,
  onPortalAction,
  xstyle,
}: {
  sessionId: string;
  status: PreviewStatus | null;
  activePortal?: PortalTarget | null;
  onBack: () => void;
  hideHeader?: boolean;
  /** Placement of the page's body in its host. */
  xstyle?: StyleXStyles;
  onOpenPortal?: (target: PortalTarget) => void;
  onPinPortal?: (target: PortalTarget) => void;
  onStartPortal?: (recipe: PreviewPortalRecipe) => Promise<void>;
  onPortalAction?: (name: string, action: "stop" | "restart") => Promise<void>;
}) {
  const [requestedId, setRequestedId] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const services = status?.services ?? [];
  const recipes = status?.portalRecipes ?? [];
  const liveCount = services.filter((service) =>
    portalTargetFor(sessionId, service),
  ).length;

  return (
    <>
      {!hideHeader && (
        <PanelPageHeader
          title="Portals"
          onBack={onBack}
          trailing={
            liveCount > 0 && (
              <span {...stylex.props(styles.liveCount)}>{liveCount} live</span>
            )
          }
        />
      )}
      <div {...stylex.props(styles.body, xstyle)}>
        {error ? <InlineAlert>{error}</InlineAlert> : null}
        {!status ? (
          <DiscoveringRow />
        ) : (
          <>
            {status.portalSandbox ? (
              <div {...stylex.props(styles.sandboxNote)}>
                {portalSandboxNote(status.portalSandbox)}
                {status.portalSandbox.lifecycle === "awake" ? (
                  <div {...stylex.props(styles.sandboxDetail)}>
                    {[
                      sleepsInLabel(status.portalSandbox.sleepsAt),
                      sandboxSleepKeeps(status.portalSandbox.provider).memory
                        ? null
                        : "Dev servers start again when it wakes.",
                    ]
                      .filter(Boolean)
                      .join(". ")}
                  </div>
                ) : null}
              </div>
            ) : null}
            {recipes.length ? (
              <div {...stylex.props(section.panelStack)}>
                <div {...stylex.props(section.label, section.panelLabel)}>
                  Start a portal
                </div>
                <div {...stylex.props(styles.list)}>
                  {recipes.map((recipe) => {
                    const service = recipe.serviceKey
                      ? services.find(
                          (candidate) => candidate.key === recipe.serviceKey,
                        )
                      : null;
                    const target = service
                      ? portalTargetFor(sessionId, service)
                      : null;
                    return (
                      <ListRow
                        key={recipe.id}
                        disabled={
                          !target && (!onStartPortal || requestedId != null)
                        }
                        onClick={() => {
                          if (target) {
                            onOpenPortal?.(target);
                            return;
                          }
                          if (!onStartPortal) return;
                          setError(null);
                          setRequestedId(recipe.id);
                          void onStartPortal(recipe)
                            .catch((cause) =>
                              setError(
                                cause instanceof Error
                                  ? cause.message
                                  : String(cause),
                              ),
                            )
                            .finally(() => setRequestedId(null));
                        }}
                        align="center"
                        {...stylex.props(styles.divided, styles.recipe)}
                      >
                        <span {...stylex.props(styles.recipeText)}>
                          <span {...stylex.props(styles.recipeName)}>
                            {recipe.name}
                          </span>
                          {recipe.description ? (
                            <span {...stylex.props(styles.recipeDescription)}>
                              {recipe.description}
                            </span>
                          ) : null}
                        </span>
                        <span {...stylex.props(styles.recipeAction)}>
                          {target
                            ? "Open"
                            : requestedId === recipe.id
                              ? "Starting…"
                              : "Start"}
                        </span>
                      </ListRow>
                    );
                  })}
                </div>
              </div>
            ) : null}
            <div {...stylex.props(section.panelStack)}>
              {recipes.length > 0 && (
                <div {...stylex.props(section.label, section.panelLabel)}>
                  Services
                </div>
              )}
              <div {...stylex.props(styles.list)}>
                {services.length ? (
                  services.map((service) => {
                    const target = portalTargetFor(sessionId, service);
                    const active =
                      !!target &&
                      activePortal?.sessionId === sessionId &&
                      activePortal.key === service.key;
                    return (
                      <div
                        key={service.key}
                        {...stylex.props(
                          styles.divided,
                          styles.service,
                          active ? styles.serviceActive : styles.serviceIdle,
                        )}
                      >
                        {/* The row paints the hover, so the whole service
                            (actions included) lights as one. */}
                        <ListRow
                          disabled={!target}
                          onClick={() => target && onOpenPortal?.(target)}
                          variant="bare"
                          {...stylex.props(
                            styles.serviceMain,
                            focusStyles.ringInset,
                          )}
                        >
                          <Dot tone={service.running ? "green" : "line"} />
                          <span {...stylex.props(styles.serviceText)}>
                            <span {...stylex.props(styles.serviceName)}>
                              {service.name}
                            </span>
                            <span {...stylex.props(styles.serviceStatus)}>
                              {statusLabel(service, target, active)}
                            </span>
                          </span>
                        </ListRow>
                        {target && onPinPortal ? (
                          <Button
                            variant="quiet"
                            icon={<IconPin size={20} />}
                            onClick={() => onPinPortal(target)}
                            aria-label={`Pin ${service.name} beside the conversation`}
                            title="Pin beside conversation"
                          />
                        ) : null}
                        {target ? (
                          <Button
                            variant="quiet"
                            icon={<IconArrowUpRight size={20} />}
                            render={
                              <a
                                href={target.url}
                                target="_blank"
                                rel="noopener"
                              />
                            }
                            aria-label={`Open ${service.name} in a separate browser window`}
                            title="Open in browser"
                          />
                        ) : null}
                        {service.managed && onPortalAction ? (
                          <div {...stylex.props(styles.serviceActions)}>
                            <Button
                              type="button"
                              disabled={working === service.name}
                              onClick={() => {
                                setError(null);
                                setWorking(service.name);
                                void onPortalAction(service.name, "restart")
                                  .catch((cause) =>
                                    setError(
                                      cause instanceof Error
                                        ? cause.message
                                        : String(cause),
                                    ),
                                  )
                                  .finally(() => setWorking(null));
                              }}
                              variant="quiet"
                              size="sm"
                            >
                              Restart
                            </Button>
                            <Button
                              type="button"
                              disabled={
                                working === service.name || !service.running
                              }
                              onClick={() => {
                                setError(null);
                                setWorking(service.name);
                                void onPortalAction(service.name, "stop")
                                  .catch((cause) =>
                                    setError(
                                      cause instanceof Error
                                        ? cause.message
                                        : String(cause),
                                    ),
                                  )
                                  .finally(() => setWorking(null));
                              }}
                              variant="danger"
                              size="sm"
                            >
                              Stop
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    );
                  })
                ) : (
                  <div {...stylex.props(styles.divided, styles.empty)}>
                    {status.sandboxLifecycle === "waking" ||
                    status.sandboxLifecycle === "preparing"
                      ? "Waking the Sandbox…"
                      : "No Portals are running. Start one above, or ask the agent to expose a service."}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}

const styles = stylex.create({
  list: { display: "grid" },
  /** A rule between the list's rows. */
  divided: {
    borderBottomStyle: { default: null, ":not(:last-child)": "solid" },
    borderBottomWidth: { default: null, ":not(:last-child)": stroke.hairline },
    borderColor: tint.line70,
  },
  recipe: {
    cursor: { default: null, ":disabled": "default" },
    opacity: { default: null, ":disabled": opacity.disabled },
  },
  // The service's own row: a plain list row that leaves the hover to the
  // service around it, so the whole service (actions included) lights as one.
  serviceMain: {
    display: "flex",
    flex: "1",
    minWidth: 0,
    alignItems: "center",
    gap: space.s10,
    textAlign: "left",
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s8,
    paddingBlock: space.s6,
    cursor: { default: null, ":disabled": "default" },
  },
  discovering: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s8,
    paddingBlock: space.s4,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  liveCount: {
    flexShrink: 0,
    paddingInline: space.s4,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  body: {
    display: "grid",
    gap: space.s16,
    paddingInline: space.s8,
    paddingTop: space.s8,
    paddingBottom: space.s24,
  },
  sandboxNote: {
    paddingInline: space.s8,
    fontSize: text.label,
    color: color.dim,
  },
  sandboxDetail: {
    marginTop: space.s2,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  recipeText: {
    minWidth: 0,
    flex: 1,
  },
  recipeName: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  recipeDescription: {
    marginTop: space.s2,
    overflow: "hidden",
    display: "block",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 2,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  recipeAction: {
    flexShrink: 0,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.faint,
  },
  service: {
    display: "flex",
    minHeight: controlHeight.touch,
    minWidth: 0,
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s4,
    borderRadius: radius.control,
    paddingRight: space.s4,
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
    ["cornerShape"]: corner.squircle,
  },
  serviceText: {
    minWidth: 0,
    flex: 1,
  },
  serviceName: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    color: color.fg,
  },
  serviceStatus: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
  serviceActions: {
    display: "flex",
    flexBasis: "100%",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: space.s4,
    paddingBottom: space.s4,
  },
  empty: {
    paddingInline: space.s8,
    paddingBlock: space.s6,
    fontSize: text.label,
    color: color.dim,
  },
  serviceActive: {
    backgroundColor: color.hover,
  },
  serviceIdle: {
    backgroundColor: {
      default: null,
      ":hover": {
        default: null,
        [media.hover]: color.hover,
      },
    },
  },
});
