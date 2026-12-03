import * as React from "react";

/**
 * Set by first run (components/FirstMile.tsx) around the settings sections
 * an onboarding step hosts. The settings primitives (ui/settings.tsx) and the
 * fields (ui/input.tsx) read it and take the step's larger shape: row titles
 * a heading step up, group labels as body text, faint hints, 36px fields at
 * body size. `flat` also lays every settings plate flat onto the step's own
 * panel; `plated` keeps them (the personal GitHub account step, whose card
 * sits on a control's plate, `SettingCard appearance="control"`).
 */
export type SettingsOnboardingMode = "flat" | "plated";

export const SettingsOnboarding =
  React.createContext<SettingsOnboardingMode | null>(null);
