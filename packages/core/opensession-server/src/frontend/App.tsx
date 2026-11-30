import React, { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig } from "motion/react";
import { EffectRegistryProvider } from "./components/EffectRegistryProvider";
import { TranscriptMotionLab } from "./components/TranscriptMotionLab";
import { IS_DEV_MODE } from "./lib/brand";
import { isDesignSystemRoute } from "./lib/design-system-route";
import { transcriptMotionFixtureOptions } from "./lib/transcript-motion-scenarios";
import { TooltipProvider } from "./ui/tooltip";
import { AppContent } from "./AppContent";
import { startLocalFolderBridge } from "./lib/local-folders/bridge";
import { startTimeFormatPref } from "./lib/time-format-pref";
import { startAvatarFont } from "./lib/avatar-font";
import { startGlassLight } from "./lib/glass-light";
import { startGlassPref } from "./lib/glass-pref";
import type { AppProps } from "./lib/app-types";

const DesignSystemGallery = lazy(() =>
  import("./components/DesignSystemGallery").then((module) => ({
    default: module.DesignSystemGallery,
  })),
);

declare global {
  interface Window {
    __OPENSESSION_DEMO__?: boolean;
  }
}

// Order matters: base.css (tokens, reset, platform chrome) then legacy.css,
// which is now empty and stays imported so the "never add here" contract keeps
// a home. Utilities are linked after both, so they win source-order ties.
import "./styles/base.css";
import "./styles/legacy.css";

export function App(props: AppProps = {}) {
  return (
    <EffectRegistryProvider>
      <AppContent {...props} />
    </EffectRegistryProvider>
  );
}

// The marketing-site preview imports this component into its own fixture root.
// Keep the ordinary SPA bootstrap intact for every production build, including
// servers that still have this file configured as the bundle entry.
const embeddedDemo = Boolean(window.__OPENSESSION_DEMO__);
if (!embeddedDemo) {
  const transcriptMotionFixture = transcriptMotionFixtureOptions(
    location.pathname,
    location.search,
  );
  const designSystemGallery =
    IS_DEV_MODE && isDesignSystemRoute(location.pathname);
  // Before the first render, so no clock paints in the wrong format.
  startTimeFormatPref();
  startGlassPref();
  startGlassLight();
  startAvatarFont();
  // Folders on this computer connected to sessions (lib/local-folders) stay
  // reachable while any window is open. Opens no socket unless one is.
  if (!transcriptMotionFixture && !designSystemGallery)
    startLocalFolderBridge();
  // `reducedMotion="user"` makes every `motion.*` component honour the OS
  // setting. Motion's default is "never", so without this the CSS blanket in
  // legacy.css would quietly cover only half the app — Motion animates inline
  // styles off the main thread, where a `transition-duration` override can't
  // reach it. "user" (rather than forcing it off) is also the right shape:
  // Motion keeps opacity and drops transform/layout, which is the "gentler,
  // not zero" behaviour this preference actually asks for.
  createRoot(document.getElementById("root")!).render(
    <MotionConfig reducedMotion="user">
      {transcriptMotionFixture ? (
        <TranscriptMotionLab
          initialSeed={transcriptMotionFixture.seed}
          speed={transcriptMotionFixture.speed}
          profile={transcriptMotionFixture.profile}
        />
      ) : designSystemGallery ? (
        <TooltipProvider>
          <Suspense fallback={null}>
            <DesignSystemGallery />
          </Suspense>
        </TooltipProvider>
      ) : (
        <TooltipProvider>
          <App />
        </TooltipProvider>
      )}
    </MotionConfig>,
  );
}
