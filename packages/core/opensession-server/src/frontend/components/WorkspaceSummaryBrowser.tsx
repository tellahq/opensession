import * as stylex from "@stylexjs/stylex";
import { color, space, text, weight } from "../ui/tokens.stylex";
import { wsFrameMarker, wsGroupMarker } from "../lib/workspace.stylex";
import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import { wideSidePanelWidth } from "../hooks/useSidePanel";
import {
  getKeptFrame,
  hideKeptFrameThumb,
  showKeptFrameThumb,
  subscribeKeptFrames,
} from "../lib/kept-frames";
import type { PanelBrowserFrame } from "../lib/panel-browser-frame";
import { wsSummary } from "../lib/workspace-summary-classes";
import { addressHost } from "../lib/preview-url";
import { MediaButton } from "../ui/media-button";

/**
 * The side panel's Browser page, live and small, while the panel is not
 * showing it. It is the same kept page the Browser tab shows (see
 * lib/kept-frames.ts), laid over this tile, so it costs no second load and
 * opening the tab finds it exactly where the thumbnail was.
 */
export function WorkspaceSummaryBrowser({
  frame,
  onOpen,
}: {
  frame: PanelBrowserFrame;
  onOpen: () => void;
}) {
  const [tile, setTile] = useState<HTMLSpanElement | null>(null);
  const { key } = frame;
  const { url, name, title, allow, sandbox } = frame.spec;
  const read = () => getKeptFrame(key);
  const kept = useSyncExternalStore(subscribeKeptFrames, read, read);
  useLayoutEffect(() => {
    if (!tile) return;
    showKeptFrameThumb(key, { url, name, title, allow, sandbox }, tile);
    return () => hideKeptFrameThumb(key, tile);
  }, [key, tile, url, name, title, allow, sandbox]);
  // Laid out at the width the tab opens at, so opening it changes nothing
  // but the size.
  const [pageWidth] = useState(wideSidePanelWidth);

  const address = kept ? (kept.location ?? kept.address) : url;
  const host = addressHost(address);

  return (
    <>
      <div {...stylex.props(wsSummary.section)}>Browser</div>
      <MediaButton
        {...stylex.props(wsSummary.frame, styles.frame, wsFrameMarker)}
        onClick={onOpen}
        title={address}
        aria-label={`Open ${host} in the Browser tab`}
      >
        <span {...stylex.props(wsSummary.frameBody, styles.frameBody)}>
          <span
            ref={setTile}
            data-kept-frame-width={pageWidth}
            {...stylex.props(wsSummary.frameMedia)}
          >
            {/* Under the page, which covers it once it has loaded and carries
              the same address on top. */}
            <span {...stylex.props(styles.loading)}>Loading…</span>
            <span {...stylex.props(wsSummary.frameHost)}>{host}</span>
          </span>
        </span>
      </MediaButton>
    </>
  );
}

const styles = stylex.create({
  // The whole card's width, on the rows' 16px rail.
  frame: {
    marginInline: space.s16,
    width: `calc(100% - ${space.s32})`,
    // Last in the card, the page stands as far from its bottom as from its
    // sides: this 8px plus the card's own 8px.
    marginBottom: {
      default: null,
      [stylex.when.ancestor(":last-child", wsGroupMarker)]: space.s8,
    },
  },
  frameBody: { paddingTop: space.s4 },
  loading: {
    display: "grid",
    height: "100%",
    width: "100%",
    placeItems: "center",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
});
