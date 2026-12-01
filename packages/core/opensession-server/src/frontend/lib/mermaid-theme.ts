/**
 * Mermaid's look, taken from the app instead of mermaid's own palettes. The
 * stock themes draw lavender boxes with purple edges in light and grey boxes
 * with white edges in dark, in their own font, which reads as a pasted-in
 * picture next to the transcript around it.
 *
 * Mermaid derives a theme from concrete colours (it runs colour math on
 * them), so the tokens are read off the page once per render and passed in as
 * values rather than as `var(--…)` references. Pure past `readDiagramTokens`,
 * so the mapping is testable without a DOM.
 */

import type { MermaidConfig } from "mermaid";

export interface DiagramTokens {
  dark: boolean;
  /** The well the diagram is drawn on (`--diagram-canvas`). */
  canvas: string;
  /** Node fill: one step up from the canvas. */
  node: string;
  /** Group (subgraph) fill: a tray the boxes sit in. */
  group: string;
  fg: string;
  dim: string;
  /** Connectors and arrowheads. */
  edge: string;
  /** Node and group outlines. */
  line: string;
  font: string;
  /** Categorical palette, for pie slices. */
  palette: string[];
}

const FALLBACK: DiagramTokens = {
  dark: true,
  canvas: "#0c0c10",
  node: "#1d1d21",
  group: "#141418",
  fg: "#e9e9e9",
  dim: "#a2a2a2",
  edge: "#8e8e94",
  line: "#46464c",
  font: "sans-serif",
  palette: [],
};

export function readDiagramTokens(): DiagramTokens {
  const root = getComputedStyle(document.documentElement);
  const token = (name: string, fallback: string) =>
    root.getPropertyValue(name).trim() || fallback;
  return {
    dark: document.documentElement.dataset.theme !== "light",
    canvas: token("--diagram-canvas", FALLBACK.canvas),
    node: token("--diagram-node", FALLBACK.node),
    group: token("--diagram-group", FALLBACK.group),
    fg: token("--text", FALLBACK.fg),
    dim: token("--text-dim", FALLBACK.dim),
    edge: token("--diagram-edge", FALLBACK.edge),
    line: token("--diagram-line", FALLBACK.line),
    font: getComputedStyle(document.body).fontFamily || FALLBACK.font,
    palette: Array.from({ length: 8 }, (_, i) =>
      token(`--chart-${i + 1}`, ""),
    ).filter(Boolean),
  };
}

/** A stable key for the render cache: the same source drawn under other
 * tokens is a different picture. */
export function diagramTokensKey(t: DiagramTokens): string {
  return JSON.stringify(t);
}

export function mermaidThemeConfig(t: DiagramTokens): MermaidConfig {
  const pie = Object.fromEntries(t.palette.map((c, i) => [`pie${i + 1}`, c]));
  return {
    // `base` is the one theme mermaid means to be recoloured. The classic
    // look keeps arrowheads small and draws no shadows; corners come from
    // `radius` and the rules below.
    theme: "base",
    look: "classic",
    themeVariables: {
      darkMode: t.dark,
      fontFamily: t.font,
      fontSize: "14px",
      background: t.canvas,
      radius: 12,
      strokeWidth: 1,

      primaryColor: t.node,
      secondaryColor: t.node,
      tertiaryColor: t.canvas,
      mainBkg: t.node,
      nodeBkg: t.node,
      primaryTextColor: t.fg,
      secondaryTextColor: t.fg,
      tertiaryTextColor: t.fg,
      nodeTextColor: t.fg,
      textColor: t.fg,
      titleColor: t.fg,
      primaryBorderColor: t.line,
      secondaryBorderColor: t.line,
      tertiaryBorderColor: t.line,
      nodeBorder: t.line,
      border1: t.line,
      border2: t.line,

      lineColor: t.edge,
      arrowheadColor: t.edge,
      defaultLinkColor: t.edge,
      edgeLabelBackground: t.canvas,

      // A group is a tray on its own fill, not a second outline around boxes
      // that already have one.
      clusterBkg: t.group,
      clusterBorder: t.group,

      noteBkgColor: t.node,
      noteTextColor: t.dim,
      noteBorderColor: t.line,

      actorBkg: t.node,
      actorBorder: t.line,
      actorTextColor: t.fg,
      actorLineColor: t.line,
      signalColor: t.edge,
      // A message is the content of a sequence diagram, not its metadata.
      signalTextColor: t.fg,
      labelBoxBkgColor: t.node,
      labelBoxBorderColor: t.line,
      labelTextColor: t.fg,
      loopTextColor: t.dim,
      activationBkgColor: t.node,
      activationBorderColor: t.line,
      sequenceNumberColor: t.canvas,

      // Slices at full strength, so they match their legend swatches and the
      // same hues in a vega chart, parted by a canvas-coloured gap instead of
      // mermaid's black outline. Text at the sizes the rest of a diagram uses.
      ...pie,
      pieOpacity: "1",
      pieStrokeColor: t.canvas,
      pieStrokeWidth: "2px",
      pieOuterStrokeWidth: "0px",
      pieTitleTextSize: "15px",
      pieTitleTextColor: t.fg,
      pieSectionTextSize: "13px",
      pieSectionTextColor: t.canvas,
      pieLegendTextSize: "13px",
      pieLegendTextColor: t.dim,
    },
    // Mermaid's square box is a sharp rectangle, which no surface in the app
    // is; it keeps a small corner so a `(rounded)` node, drawn at `radius`
    // above, still reads as the rounder one. Groups take the corner a card
    // does. Edge and group labels are secondary ink, as metadata is
    // everywhere else in the app.
    themeCSS: `
      .node rect.label-container:not([rx]),
      rect.actor, rect.note, rect.labelBox { rx: 6px; ry: 6px; }
      .cluster rect { rx: 12px; ry: 12px; }
      .flowchart-link { stroke-width: 1.25px; }
      .node polygon { stroke-linejoin: round; }
      .legend rect { rx: 4px; ry: 4px; }
      .edgeLabel, .edgeLabel p, .edgeLabel span { color: ${t.dim}; }
      .cluster-label, .cluster-label p, .cluster-label span { color: ${t.dim}; }
    `,
    // Sequence diagrams copy this over their own actor, message and note
    // sizes, so it is the one place their text size can be set.
    fontSize: 14,
    flowchart: {
      nodeSpacing: 32,
      rankSpacing: 44,
      padding: 14,
      // Room between a group's title and the first box inside it.
      subGraphTitleMargin: { top: 4, bottom: 10 },
    },
    // A ring rather than a full disc, with each percentage centred in it.
    pie: { donutHole: 0.56, textPosition: 0.78 },
    sequence: {
      // Participants once, at the top: the repeat along the bottom only
      // doubles the diagram's ink.
      mirrorActors: false,
      width: 120,
      height: 44,
      actorMargin: 40,
      boxMargin: 8,
      noteMargin: 8,
      messageMargin: 36,
    },
  };
}
