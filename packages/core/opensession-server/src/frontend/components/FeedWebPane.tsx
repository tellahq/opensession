import * as stylex from "@stylexjs/stylex";
import {
  color,
  leading,
  media,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import React from "react";
import type { ExternalRef } from "../lib/types";
import { feedForRefKind } from "../lib/feeds-meta";

/**
 * The generic web panel for feed-item workspaces (the feeds design): a
 * full-width iframe of the item's embeddable page with escape-hatch links to
 * the real thing. Rendered as the feed view-tab of feed-backed workspaces
 * (and by WorkspacePane on their session-less route).
 *
 * Per-kind knowledge (which URL embeds, which links to offer) comes entirely
 * from the feed descriptors' `panel` templates (lib/feeds-meta.ts) — provider
 * pages that block framing declare an embeddable page as the
 * `embedUrlTemplate` and offer the rest as header links.
 */

export interface RefWebPanel {
  /** Tab label ("Video", "Conversation"). */
  label: string;
  /** Custom component key (e.g. "slack-channel") — rendered by the panel
   *  registry in SessionViewer/WorkspacePane instead of an iframe. */
  component?: string;
  /** The item id the panel is about (channel id, video id). */
  refId: string;
  /** The iframe-able URL (web panels). */
  embedUrl?: string;
  /** External links rendered in the pane header. */
  links: { label: string; href: string }[];
}

function fillTemplate(template: string, id: string): string {
  return template.replaceAll("{id}", encodeURIComponent(id));
}

/**
 * The web panel spec for a ref, or null when the kind has none. Driven by
 * the feed descriptors' `panel` templates (lib/feeds-meta.ts — config and
 * code feeds alike declare them); a kind whose descriptor hasn't loaded yet
 * (cold meta cache on first paint) has no panel until the meta fetch lands.
 */
export function refWebPanel(ref: ExternalRef): RefWebPanel | null {
  const feed = feedForRefKind(ref.kind);
  if (feed?.panel && (feed.panel.embedUrlTemplate || feed.panel.component)) {
    const panel: RefWebPanel = {
      label: feed.panel.label,
      refId: ref.id,
      links: (feed.panel.links || []).map((l) => ({
        label: l.label,
        href: fillTemplate(l.hrefTemplate, ref.id),
      })),
    };
    if (feed.panel.component) panel.component = feed.panel.component;
    if (feed.panel.embedUrlTemplate) {
      panel.embedUrl = fillTemplate(feed.panel.embedUrlTemplate, ref.id);
    }
    return panel;
  }
  return null;
}

export function FeedWebPane({
  panel,
  title,
}: {
  panel: RefWebPanel;
  title?: string;
}) {
  return (
    <div {...stylex.props(styles.pane)}>
      <div {...stylex.props(styles.header)}>
        <span {...stylex.props(styles.title)}>{title || panel.label}</span>
        {panel.links.map((l) => (
          <a
            key={l.href}
            href={l.href}
            target="_blank"
            rel="noreferrer"
            {...stylex.props(styles.link)}
          >
            {l.label} ↗
          </a>
        ))}
      </div>
      <iframe
        src={panel.embedUrl || "about:blank"}
        title={title || panel.label}
        {...stylex.props(styles.frame)}
        allow="fullscreen; autoplay; clipboard-write"
      />
    </div>
  );
}

const styles = stylex.create({
  pane: {
    display: "flex",
    height: "100%",
    minHeight: 0,
    flexDirection: "column",
  },
  header: {
    display: "flex",
    alignItems: "center",
    gap: space.s12,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderColor: color.divider,
    paddingInline: space.s12,
    paddingBlock: space.s8,
  },
  title: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  link: {
    fontSize: text.label,
    lineHeight: leading.small,
    fontWeight: weight.medium,
    whiteSpace: "nowrap",
    color: {
      default: color.dim,
      ":hover": {
        default: null,
        [media.hover]: color.fg,
      },
    },
  },
  frame: {
    minHeight: 0,
    width: "100%",
    flex: 1,
    borderStyle: "solid",
    borderWidth: 0,
    backgroundColor: color.mask,
  },
});
