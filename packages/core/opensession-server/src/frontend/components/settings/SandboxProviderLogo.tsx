import type { ReactNode } from "react";
import type { SandboxConnectionInfo } from "../../lib/api";
import * as stylex from "@stylexjs/stylex";
import { color, controlHeight, corner, radius } from "../../ui/tokens.stylex";
import { settingsSize } from "../../lib/settings.stylex";
import type { StyleXStyles } from "@stylexjs/stylex";

type SandboxProvider = SandboxConnectionInfo["provider"];

// Provider-owned marks, bundled locally so Settings never makes a third-party
// request: Daytona's official favicon and Boat's mark (boat.dev/icon.svg).
const DAYTONA_FAVICON =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAMAAAADACAMAAABlApw1AAAAHlBMVEUKCgr////k5OSEhIQpKSnIyMhBQUFmZmakpKQZGRlC6tY/AAAACXBIWXMAAAsTAAALEwEAmpwYAAAEZ0lEQVR42u3d627bMAwFYFqMHfX9X3jp0rRObEmkTIokIP0dhp2vaXwRjzBYgi+YgAmYgAmYgAmYgAmYgAmYgECAtKXQgHSDWwoMeOQHSQFY5JcUgEl+QQHY5JcTgFF+MQFY5ZcSgFl+IQHY5ZcRgGF+EQFY5pcQgGl+AQHY5gfYIgAq+UN8Apr5RwBU8w8A6ObXByjnVwfUrj8RnoXU8ysD9PPrAlb9/KqA9Us/vyZgSH5FwJj8HYB0XIb5OwDbMdFql18LMCy/EmBcfh3AwPwqgJH5NQBD8ysAxuaXBwzOLw4YnV8aMDy/MGB8flmAQX5RgEV+SYBJfkFALX++XVvrAED155/h2hoAqOS/p8U/oJb/8XfcAxr53QOwkT8w4Jk/7q/QT/6wX+JX/iXoZfQ3fwTAieAvfwjAQbDLHwPwIdjnDwJ4E7zljwLYCd7zhwH8Cj7yxwH8CD7zWwIS8rdVDvkNAWkD5G5sHfPbAdJ3WuRtLSbaVOe11m1N7dUJSM+w2DGhYUySr73xQzv/h0AU8H8SfkkAhPzvAkmAQJMaaDUBVAFINKmBWHNABYBIkxqoNQ0UB8g0qYFcM0FhgFCTGug1GRQFSDWpgVHzQUGAWJMaODUlFAPINamBVbNCIYBgk/rsE0CoCe7bYa2GTerT70BdcH1tgk3M86uQskCyS1q4D8QRlO7EYQTFZ6EogvLTaBBB5X0ghqD2RhZCUH0njiCo70oEEDT2hfwLWjtz7gXNvVHvgvbmrnMBYXc6uxZQttddC0jzAc8C2oDDsYA4oakI7rYC6ojJrYA8I5MU3I+rW0Af8lUEmfsee1zdnwFjSpnFvsdngF4BZ8yapa5Dp4BOAWtOnIWuo+eAPgFv0J1l7gMFQJeAOanPIvexEqBHwK0aZIn7cBHQIWB3JbLAc0QZwBfwyx75+nNQBVAVCJ1mzZef42qAiiBLHcfNV59Dq4CiIMudJ84Xn6PrgIIgSx6IztfeAxqAU0Hu2Vosr+1W/rOzfyqxAPuaRut5EXg/KMq6nx2PvrMAB0FeTAGfPbQ24F3wlRdTwKEJSADsBV/rYgo4djEpgD9BNf8AwK4NmziAl6CeXx+w7yO/umU0wFPQyK8OeG+E/wiIgG9BK7824LOT/xRQAQ/BupgCjqci/gvIgIu705cBZ+dSvgVRAOcngx6CIIDS2awtxQCUjyduIQC145URANXjoQEA9b1s/4DGXrx7QGuWMAqAfSs3ZyGjAJ2rPcvxDSDMolwDKLM0zwDSLNAxgDbL9AsgzmLdAqizZK8A8izcKYA+y/cJYHQRXAI4XQqPAFYXxCGA12XxB2B2cdwBuF0ibwB2F8oZgN8I9AXoaDS6AqwdjUxfnwDym2jOvgPIbqJ5uwoht4nm7j6AzCaavzsx8ppo63FZPwuhwpnXsU+jaJRf7n0AbfILvpGhSX7Jd2K0yC+6K4EG+WX3hXB8fuGdOcT5/xNPwARMwARMwARMwARMwARMwARQAf8Agnd/k0M+tPcAAAAASUVORK5CYII=";

const tileStyle = {
  boxShadow:
    "inset 0 0 0 1px light-dark(oklch(0 0 0 / 0.1), oklch(1 0 0 / 0.1))",
};

function SandboxProviderTile({
  xstyle,
  children,
}: {
  xstyle?: StyleXStyles;
  children: ReactNode;
}) {
  return (
    <span {...stylex.props(styles.tile, xstyle)}>
      {children}
      <span
        {...stylex.props(styles.tileEdge)}
        style={tileStyle}
        aria-hidden="true"
      />
    </span>
  );
}

export function SandboxProviderLogo({
  provider,
}: {
  provider: SandboxProvider;
}) {
  if (provider === "modal") {
    // Modal: two interlocking slanted bars, drawn in the current color.
    return (
      <SandboxProviderTile xstyle={styles.tileDark}>
        <svg
          viewBox="0 0 32 32"
          {...stylex.props(styles.glyph)}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 22l7-12h6l-7 12z" />
          <path d="M15 22l7-12h6l-7 12z" />
        </svg>
      </SandboxProviderTile>
    );
  }

  if (provider === "usecomputer") {
    // use.computer: a display with a pointer over it, the computer-use mark.
    return (
      <SandboxProviderTile xstyle={styles.tileDark}>
        <svg
          viewBox="0 0 32 32"
          {...stylex.props(styles.glyph)}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="4" y="6" width="24" height="16" rx="3" />
          <path d="M12 26h8M16 22v4" />
          <path d="M13 10l7 4-3 1 2 3-1.6.9-2-3-2.4 2.3z" fill="currentColor" />
        </svg>
      </SandboxProviderTile>
    );
  }

  if (provider === "tart") {
    // A Mac VM: a rounded display with a smaller window inside it.
    return (
      <SandboxProviderTile xstyle={styles.tileDark}>
        <svg
          viewBox="0 0 32 32"
          {...stylex.props(styles.glyph)}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="4" y="6" width="24" height="16" rx="3" />
          <path d="M12 26h8M16 22v4" />
          <rect x="10" y="10" width="12" height="8" rx="1.5" />
        </svg>
      </SandboxProviderTile>
    );
  }

  if (provider === "box") {
    return (
      <SandboxProviderTile xstyle={styles.tileWhite}>
        <svg
          viewBox="-4.6 0 35.5 35.5"
          {...stylex.props(styles.glyphTall)}
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M20.9863 0C20.9693.0678 16.9743 16.0113 18.71 19.7461c1.7355 3.7334 7.5261 7.3733 7.5537 7.3906-.0157-.0022-6.1516-.8636-9.9678.5459V22.666h-5.0322v5.0322h4.9912c-.1821.0684-.3599.1396-.5303.2188-3.7311 1.7343-7.3688 7.519-7.3906 7.5537.0062-.0439.9536-6.8088-.7803-10.5391C5.8172 21.1961.021 17.5542 0 17.541c.0247.0035 6.8035.9561 10.5391-.7803C14.274 15.0235 20.9628.0528 20.9863 0Z" />
        </svg>
      </SandboxProviderTile>
    );
  }

  return (
    <SandboxProviderTile xstyle={styles.tilePlain}>
      <img
        {...stylex.props(styles.image)}
        src={DAYTONA_FAVICON}
        alt=""
        aria-hidden="true"
      />
    </SandboxProviderTile>
  );
}

const styles = stylex.create({
  tile: {
    position: "relative",
    display: "flex",
    width: controlHeight.xl,
    height: controlHeight.xl,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
  },
  tileEdge: {
    pointerEvents: "none",
    position: "absolute",
    inset: 0,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
  },
  tileDark: {
    backgroundColor: color.page,
    color: color.fg,
  },
  glyph: {
    width: settingsSize.providerGlyph,
    height: settingsSize.providerGlyph,
  },
  tileWhite: {
    backgroundColor: color.onScrim,
    color: color.mask,
  },
  glyphTall: {
    height: controlHeight.md,
    width: settingsSize.providerGlyph,
  },
  tilePlain: {
    backgroundColor: color.onScrim,
  },
  image: {
    width: controlHeight.xl,
    height: controlHeight.xl,
  },
});
