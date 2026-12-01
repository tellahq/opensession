import * as stylex from "@stylexjs/stylex";
import { healthMedia, healthScale } from "../lib/pages.stylex";
import {
  color,
  controlHeight,
  leading,
  media,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { useEffect, useState } from "react";
import type { ServerResourceSample } from "../../shared/server-resources";
import { useServerResources } from "../hooks/useServerResources";
import {
  formatResourceBytes,
  formatResourcePercent,
  RESOURCE_METRICS,
  resourceChart,
  resourcePercent,
  type ResourceMetric,
} from "../lib/server-resource-chart";
import { Button } from "../ui/button";
import { Popover } from "../ui/popover";
import { IconServer, IconX } from "./icons";
import { FrontendFpsCounter } from "./FrontendFpsCounter";
import {
  getServerHealthMonitorPref,
  onServerHealthMonitorChanged,
} from "../lib/server-health-pref";

function ResourceGraph({
  samples,
  metric,
  className,
}: {
  samples: ServerResourceSample[];
  metric: ResourceMetric;
  className?: string;
}) {
  const { path, last } = resourceChart(samples, metric);
  return (
    <svg
      viewBox="0 0 100 30"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M1,29 H99"
        {...stylex.props(styles.resourceGraphGlyph)}
        fill="none"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {last && <circle cx={last.x} cy={last.y} r="0.9" fill="currentColor" />}
    </svg>
  );
}

/** Desktop sidebar only. Phones keep the top bar clear of host metrics.
 * Hidden unless enabled in Settings, Storage; unmounting also stops polling. */
export function ServerHealthMonitor() {
  const [enabled, setEnabled] = useState(getServerHealthMonitorPref);
  useEffect(
    () =>
      onServerHealthMonitorChanged(() =>
        setEnabled(getServerHealthMonitorPref()),
      ),
    [],
  );
  return enabled ? <ServerHealthPopover /> : null;
}

function ServerHealthPopover() {
  const state = useServerResources();
  const samples = state.kind === "ready" ? state.data.samples : [];
  const latest = samples.at(-1);
  const status =
    state.kind === "loading"
      ? "Connecting…"
      : state.kind === "unavailable"
        ? "Metrics unavailable. Retrying…"
        : "Updates every 2 seconds";
  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label="Server health"
        render={
          <Button
            variant="ghost"
            size="sm"
            // ui-audit-keep: a two-line metric readout, not a label, so it keeps its own tight inset and height.
            // Keyed on its own attribute so it outranks Button's resting size.
            data-health-trigger=""
            className={stylex.props(styles.trigger).className}
          />
        }
      >
        {/* The sidebar slot measures space left after traffic lights and navigation. */}
        <span {...stylex.props(styles.serverHealthPopoverText)}>
          {latest?.cpu != null ? (
            <ResourceGraph
              samples={samples}
              metric="cpu"
              className={stylex.props(styles.graphGlyph).className}
            />
          ) : (
            <IconServer size={20} />
          )}
        </span>
        <span {...stylex.props(styles.serverHealthPopoverRow)}>
          {RESOURCE_METRICS.map(({ key, shortLabel }) => (
            <span key={key} {...stylex.props(styles.serverHealthPopoverStack)}>
              <span {...stylex.props(styles.serverHealthPopoverStack2)}>
                <span {...stylex.props(styles.serverHealthPopoverMuted)}>
                  {shortLabel}
                </span>
                <span {...stylex.props(styles.serverHealthPopoverMuted2)}>
                  {formatResourcePercent(resourcePercent(latest, key))}
                </span>
              </span>
              {/* The fixed band holds the line, positioned out of the flex
                  column: as a flex item the SVG could grow to its own
                  proportions, pushing each line to a different height. */}
              <span {...stylex.props(styles.sparkBand)}>
                <ResourceGraph
                  samples={samples}
                  metric={key}
                  className={stylex.props(styles.sparkLine).className}
                />
              </span>
            </span>
          ))}
        </span>
        <FrontendFpsCounter />
      </Popover.Trigger>
      <Popover.Popup
        side="bottom"
        align="end"
        initialFocus
        xstyle={styles.popup}
      >
        <div {...stylex.props(styles.serverHealthPopoverRow2)}>
          <div>
            <h2 {...stylex.props(styles.serverHealthPopoverHeading)}>
              Server health
            </h2>
            <p {...stylex.props(styles.serverHealthPopoverMeta)} role="status">
              {status}
            </p>
          </div>
          <Popover.Close
            render={
              <Button
                variant="quiet"
                aria-label="Close server health"
                icon={<IconX size={20} />}
              />
            }
          />
        </div>
        <div {...stylex.props(styles.metrics)}>
          {RESOURCE_METRICS.map(({ key, label }) => {
            const value = resourcePercent(latest, key);
            const capacity = key === "cpu" ? null : latest?.[key];
            return (
              <section key={key} aria-label={label}>
                <div {...stylex.props(styles.serverHealthPopoverRow3)}>
                  <h3 {...stylex.props(styles.serverHealthPopoverHeading2)}>
                    {label}
                  </h3>
                  <span {...stylex.props(styles.serverHealthPopoverText2)}>
                    {formatResourcePercent(value)}
                  </span>
                </div>
                <ResourceGraph
                  samples={samples}
                  metric={key}
                  className={
                    stylex.props(
                      styles.graphLarge,
                      value !== null && value >= 90
                        ? styles.graphHigh
                        : styles.graphRest,
                    ).className
                  }
                />
                <p {...stylex.props(styles.serverHealthPopoverMeta2)}>
                  {value === null
                    ? state.kind === "loading" ||
                      (state.kind === "ready" && key === "cpu")
                      ? "Collecting samples…"
                      : "Unavailable"
                    : capacity
                      ? `${formatResourceBytes(capacity.usedBytes)} of ${formatResourceBytes(capacity.totalBytes)} used${key === "disk" ? " · System disk" : ""}`
                      : "Across all server cores"}
                </p>
              </section>
            );
          })}
        </div>
        <div {...stylex.props(styles.serverHealthPopoverRow4)}>
          <span>2 minutes ago</span>
          <span>Now · 0–100%</span>
        </div>
        <p {...stylex.props(styles.serverHealthPopoverMeta3)}>
          Host resources, not this browser.
        </p>
      </Popover.Popup>
    </Popover.Root>
  );
}

const styles = stylex.create({
  trigger: {
    flexShrink: 0,
    gap: { default: null, ":is([data-health-trigger])": space.s6 },
    minHeight: {
      default: null,
      ":is([data-health-trigger])": {
        default: controlHeight.md,
        [media.phone]: controlHeight.md,
      },
    },
    paddingInline: {
      default: null,
      ":is([data-health-trigger])": {
        default: space.s4,
        [healthMedia.compact]: space.s0,
      },
    },
    fontWeight: { default: null, ":is([data-health-trigger])": weight.regular },
    WebkitAppRegion: "no-drag",
    appRegion: "no-drag",
  },
  graphGlyph: {
    height: controlHeight.xs,
    width: controlHeight.xs,
    color: color.dim,
  },
  sparkBand: {
    position: "relative",
    display: "block",
    height: space.s4,
    width: "100%",
    overflow: "hidden",
    color: color.dim,
  },
  sparkLine: { position: "absolute", inset: 0, width: "100%", height: "100%" },
  graphLarge: {
    marginBlock: space.s8,
    height: healthScale.graphHeight,
    width: "100%",
  },
  graphHigh: { color: color.yellow },
  graphRest: { color: color.accent },
  popup: {
    maxHeight: "var(--available-height)",
    width: healthScale.popupWidth,
    maxWidth: healthScale.popupMaxWidth,
    overflowY: "auto",
    padding: space.s16,
    transitionProperty: { default: null, [media.reducedMotion]: "none" },
  },
  metrics: { display: "flex", flexDirection: "column", gap: space.s16 },
  resourceGraphGlyph: {
    stroke: color.line,
  },
  serverHealthPopoverText: {
    display: {
      default: "none",
      [healthMedia.roomy]: {
        default: null,
        [healthMedia.compact]: "flex",
      },
    },
  },
  serverHealthPopoverRow: {
    display: {
      default: "flex",
      [healthMedia.compact]: "none",
    },
    gap: space.s6,
  },
  serverHealthPopoverStack: {
    display: "flex",
    width: controlHeight.lg,
    flexDirection: "column",
    gap: space.s2,
  },
  serverHealthPopoverStack2: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: space.s2,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.none,
  },
  serverHealthPopoverMuted: {
    color: color.faint,
  },
  serverHealthPopoverMuted2: {
    color: color.dim,
    fontVariantNumeric: "tabular-nums",
  },
  serverHealthPopoverRow2: {
    marginBottom: space.s16,
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s12,
  },
  serverHealthPopoverHeading: {
    margin: 0,
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  serverHealthPopoverMeta: {
    margin: 0,
    marginTop: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  serverHealthPopoverRow3: {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    fontSize: text.label,
    fontWeight: weight.regular,
  },
  serverHealthPopoverHeading2: {
    margin: 0,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  serverHealthPopoverText2: {
    color: color.fg,
    fontVariantNumeric: "tabular-nums",
  },
  serverHealthPopoverMeta2: {
    margin: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  serverHealthPopoverRow4: {
    marginTop: space.s16,
    display: "flex",
    justifyContent: "space-between",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  serverHealthPopoverMeta3: {
    margin: 0,
    marginTop: space.s8,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
});
