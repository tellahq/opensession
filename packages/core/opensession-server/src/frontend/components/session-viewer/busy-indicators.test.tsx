import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "bun:test";
import { LiveTurnStore } from "../../lib/live-turn-store";
import { BusyInline, TranscriptSyncing } from "./busy-indicators";

describe("BusyInline", () => {
  // The engine's phase reaches the row through useSyncExternalStore, which a
  // static render reads as no phase; busy-activity.test.ts covers the words.
  test("is the dot and the elapsed time, the phase only for screen readers", () => {
    const html = renderToStaticMarkup(
      <BusyInline
        since={Date.now() - 24_000}
        stoppingSince={null}
        liveTurnStore={new LiveTurnStore()}
      />,
    );
    expect(html).toMatch(
      /<span role="status" aria-live="polite" class="[^"]*"><span class="visually-hidden__a11y\.visuallyHidden">Working<\/span><\/span>/,
    );
    expect(html).not.toContain("data-text-shimmer");
    expect(html).toMatch(/>24s<\/span>/);
  });

  test("counts from the first second", () => {
    const html = renderToStaticMarkup(
      <BusyInline
        since={Date.now()}
        stoppingSince={null}
        liveTurnStore={new LiveTurnStore()}
      />,
    );
    expect(html).toMatch(/>0s<\/span>/);
  });
});

describe("TranscriptSyncing", () => {
  test("floats a grey busy dot over the bottom edge, announced but not a row", async () => {
    const html = renderToStaticMarkup(<TranscriptSyncing />);

    // A sibling overlay of the scroller: absolute, spanning the pane, and
    // never a hit target. A transcript row here would read as part of the
    // conversation and move the rows under it.
    expect(html).toContain('role="status"');
    expect(html).toContain("session-viewer-classes__styles.syncSpot");
    const viewer = await Bun.file(
      new URL("../../lib/session-viewer-classes.ts", import.meta.url),
    ).text();
    const spot = viewer.slice(viewer.indexOf("  syncSpot: {"));
    expect(spot).toMatch(
      /^  syncSpot: \{\s*pointerEvents: "none",\s*position: "absolute",\s*insetInline: 0,/,
    );
    // Clear of the composer's overlap and any action band, not the bare edge.
    expect(spot).toContain("bottom: transcript.syncSpotBottom");
    const tokens = await Bun.file(
      new URL("../../lib/viewer.stylex.ts", import.meta.url),
    ).text();
    expect(tokens).toContain(
      "calc(var(--session-under, 0px) + var(--suggestions-under, 0px) + 8px)",
    );
    // The working dot's shape in grey, not a spinner.
    expect(html).toContain("data-pulse");
    expect(html).toContain("status__styles.quiet");
    expect(html).not.toContain("data-progress");
    expect(html).toContain("Checking for new messages");
    expect(html).not.toContain("Loading transcript");
  });
});

describe("BusyInline beside a live work heading", () => {
  test("steps aside while the heading carries the dot and the time", () => {
    const store = new LiveTurnStore();
    const release = store.claimWorkHeading();
    const yielded = renderToStaticMarkup(
      <BusyInline
        since={Date.now()}
        stoppingSince={null}
        liveTurnStore={store}
      />,
    );
    expect(yielded).toBe("");
    // A stop has words only the busy row says.
    const stopping = renderToStaticMarkup(
      <BusyInline
        since={Date.now()}
        stoppingSince={Date.now()}
        liveTurnStore={store}
      />,
    );
    expect(stopping).toContain("Stopping");
    release();
  });
});
