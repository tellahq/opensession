import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HoldToConfirmButton } from "./hold-to-confirm-button";
import { ShipButton } from "./ship-button";

describe("direct ship", () => {
  test("every presentation names the hold and disables the action while busy", () => {
    for (const variant of ["split", "default", "primary"] as const) {
      const props = { variant, target: "main", onShip: () => {} };
      const idle = renderToStaticMarkup(<ShipButton {...props} />);
      expect(idle).toContain('aria-label="Hold to ship"');
      expect(idle).toContain("Hold to ship to main");
      expect(idle).not.toContain("disabled=");
      const busy = renderToStaticMarkup(<ShipButton {...props} busy />);
      expect(busy).toContain('aria-label="Shipping…"');
      expect(busy).toContain("disabled=");
    }
  });
});

describe("HoldToConfirmButton", () => {
  test("renders idle label and busy state cleanly", () => {
    const idle = renderToStaticMarkup(
      <HoldToConfirmButton
        label="Hold to merge anyway"
        busyLabel="Merging…"
        onConfirm={() => {}}
      />,
    );
    expect(idle).toContain("Hold to merge anyway");
    expect(idle).toContain("scaleX(0)");

    const busy = renderToStaticMarkup(
      <HoldToConfirmButton
        label="Hold to merge anyway"
        busyLabel="Merging…"
        busy
        onConfirm={() => {}}
      />,
    );
    expect(busy).toContain("Merging…");
    expect(busy).toContain("disabled");
  });
});
