import React, { useEffect, useState } from "react";
import { IconCheck } from "../icons";
import { useIsPhone } from "../../hooks/useIsPhone";
import {
  ACCENT_THEME_OPTIONS,
  getAccentTheme,
  getAccentThemeOption,
  getOnAccentInk,
  onAccentThemeChanged,
  setAccentTheme,
  type AccentTheme,
} from "../../lib/accent-theme";
import {
  getDiffPalette,
  onDiffPaletteChanged,
  setDiffPalette,
  type DiffPalette,
} from "../../lib/diff-palette";
import { setGlassPref, useGlassPref } from "../../lib/glass-pref";
import {
  setMinibarIconsPref,
  useMinibarIconsPref,
  type MinibarIconsPref,
} from "../../lib/minibar-icons-pref";
import { setNewLayoutPref, useNewLayoutPref } from "../../lib/new-layout-pref";
import {
  setTimeFormatPref,
  useTimeFormatPref,
  type TimeFormatPref,
} from "../../lib/time-format-pref";
import { systemHourCycle } from "../../lib/timezone-region";
import {
  getThemePref,
  effectiveTheme,
  onThemeChanged,
  setThemePref,
  type ThemePref,
} from "../../lib/theme";
import {
  SettingCard,
  SettingsGroupLabel,
  SettingsSection,
} from "../../ui/settings";
import { RadioGroup, RadioTile } from "../../ui/radio";
import { Switch } from "../../ui/switch";
import { Tooltip } from "../../ui/tooltip";
import { Select, SettingRow } from "./shared";

// The look of the app, at the top of Settings → Preferences.

const MINIBAR_ICON_OPTIONS: { value: MinibarIconsPref; label: string }[] = [
  { value: "flat", label: "Flat" },
  { value: "bubbly", label: "Bubbly" },
  { value: "bubbly-open", label: "Bubbly when open" },
];

/** "System (24-hour)": which clock System gives here, so picking it is not a
 * guess. */
function timeFormatOptions(): { value: TimeFormatPref; label: string }[] {
  const system = systemHourCycle();
  return [
    {
      value: "system",
      label: system
        ? `System (${system === "h23" ? "24-hour" : "12-hour"})`
        : "System",
    },
    { value: "12h", label: "12-hour" },
    { value: "24h", label: "24-hour" },
  ];
}

const THEME_OPTIONS: { value: ThemePref; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

type ThemeMockStyle = React.CSSProperties & {
  "--mk-bg": string;
  "--mk-panel": string;
  "--mk-line": string;
  "--mk-pill": string;
};

type AccentSwatchStyle = React.CSSProperties & {
  "--swatch": string;
  "--swatch-ink": string;
};

/**
 * Fixed palettes for the miniature mockup below, deliberately raw values
 * rather than theme tokens, because each swatch has to keep showing its own
 * tone no matter which theme is active. Applied as custom properties so the
 * mock's parts can stay plain utilities.
 */
const MOCK_PALETTE: Record<"light" | "dark", ThemeMockStyle> = {
  light: {
    "--mk-bg": "#e9e9e9",
    "--mk-panel": "#ffffff",
    "--mk-line": "#d5d5d5",
    "--mk-pill": "#cbcbcb",
  },
  dark: {
    "--mk-bg": "#565656",
    "--mk-panel": "#3e3e3e",
    "--mk-line": "#c4c4c4",
    "--mk-pill": "#8a8a8a",
  },
};

// A miniature app mockup used inside the theme swatches. Its proportions are
// percentages of the swatch rather than scale steps: it is an illustration
// that has to rescale with the card, not a piece of chrome on the grid.
function ThemeMock({ tone }: { tone: "light" | "dark" }) {
  return (
    <div
      className="absolute inset-0 bg-(--mk-bg) pt-[15%]"
      style={MOCK_PALETTE[tone]}
    >
      <div className="mb-2 flex flex-col items-center gap-1">
        <div className="h-1.5 w-[56%] rounded-sm bg-(--mk-pill)" />
        <div className="h-1.5 w-[42%] rounded-sm bg-(--mk-pill) opacity-65" />
      </div>
      <div className="mr-[9%] ml-[14%] flex h-[56%] flex-col gap-2 rounded-t-md bg-(--mk-panel) px-3 py-3">
        <div className="h-1.5 w-[68%] rounded-xs bg-(--mk-line)" />
        <div className="h-1.5 w-[84%] rounded-xs bg-(--mk-line)" />
        <div className="h-1.5 w-[56%] rounded-xs bg-(--mk-line)" />
      </div>
    </div>
  );
}

function ThemeCard({ option }: { option: ThemePref }) {
  const label = THEME_OPTIONS.find((o) => o.value === option)?.label ?? option;
  return (
    // Selection reads off the radio's `data-checked`, so the swatch and label
    // style themselves with group-data-* variants.
    <RadioTile
      value={option}
      className="group flex w-20 cursor-pointer flex-col items-center gap-2.5 rounded-control outline-none desktop:w-28"
    >
      <div className="relative aspect-16/10 w-full overflow-hidden rounded-control border-2 border-line transition-[border-color,box-shadow] group-hover:border-faint group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-accent-ink group-data-checked:border-accent group-data-checked:ring-1 group-data-checked:ring-accent">
        {/* System = light base with the dark mock clipped over the right half. */}
        <ThemeMock tone={option === "dark" ? "dark" : "light"} />
        {option === "system" && (
          <div className="absolute inset-0 [clip-path:inset(0_0_0_50%)]">
            <ThemeMock tone="dark" />
          </div>
        )}
      </div>
      <span className="text-label text-dim group-data-checked:font-semibold group-data-checked:text-fg">
        {label}
      </span>
    </RadioTile>
  );
}

function AccentSwatch({
  theme,
  active,
  tone,
}: {
  theme: AccentTheme;
  active: boolean;
  tone: "light" | "dark";
}) {
  const option = getAccentThemeOption(theme);
  const swatch = option[tone];
  const ink = getOnAccentInk(theme, tone);
  const style: AccentSwatchStyle = {
    "--swatch": swatch,
    "--swatch-ink": ink,
  };

  return (
    <Tooltip label={option.label}>
      <RadioTile
        value={theme}
        aria-label={option.label}
        className="group flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md p-1 outline-none"
        style={style}
      >
        <span className="flex size-8 items-center justify-center rounded-full border border-line bg-[linear-gradient(135deg,color-mix(in_srgb,var(--swatch)_97%,white),color-mix(in_srgb,var(--swatch)_94%,black))] text-(--swatch-ink) outline-offset-4 transition-[scale,box-shadow] duration-micro group-active:scale-press group-data-checked:ring-2 group-data-checked:ring-(--swatch) group-data-checked:ring-offset-2 group-data-checked:ring-offset-raised group-focus-visible:outline-2 group-focus-visible:outline-accent-ink">
          {active && <IconCheck size={20} strokeWidth={2.4} />}
        </span>
      </RadioTile>
    </Tooltip>
  );
}

/**
 * Theme and accent, in one card. They are the same decision taken twice, how
 * the app looks, so they share a heading instead of standing as two sections
 * a scroll apart.
 */
export function AppearanceSection() {
  const [pref, setPref] = useState<ThemePref>(getThemePref);
  const [tone, setTone] = useState(effectiveTheme);
  useEffect(
    () =>
      onThemeChanged(() => {
        setPref(getThemePref());
        setTone(effectiveTheme());
      }),
    [],
  );
  const [accent, setAccent] = useState<AccentTheme>(getAccentTheme);
  useEffect(() => onAccentThemeChanged(() => setAccent(getAccentTheme())), []);
  const newLayout = useNewLayoutPref();
  const glass = useGlassPref();
  const minibarIcons = useMinibarIconsPref();
  const timeFormat = useTimeFormatPref();
  const isPhone = useIsPhone();
  const [diffPalette, setDiffPaletteState] =
    useState<DiffPalette>(getDiffPalette);
  useEffect(
    () => onDiffPaletteChanged(() => setDiffPaletteState(getDiffPalette())),
    [],
  );

  return (
    <>
      <SettingsGroupLabel>Theme</SettingsGroupLabel>
      <SettingsSection>
        <RadioGroup
          className="flex justify-start gap-3 desktop:gap-4"
          aria-label="Theme"
          value={pref}
          onValueChange={(value) => {
            const next = THEME_OPTIONS.find((o) => o.value === value)?.value;
            if (!next) return;
            setThemePref(next);
            setPref(next);
          }}
        >
          {THEME_OPTIONS.map((o) => (
            <ThemeCard key={o.value} option={o.value} />
          ))}
        </RadioGroup>
        <div className="mt-5">
          <div className="mb-2 text-control-label font-medium text-faint">
            Accent
          </div>
          <RadioGroup
            // Keep the seven 44px targets together instead of stretching them
            // across the plate. They wrap only when the viewport cannot hold
            // the full group without shrinking its touch targets.
            className="flex w-fit max-w-full flex-wrap gap-y-1"
            aria-label="Accent colour"
            value={accent}
            onValueChange={(value) => {
              const next = ACCENT_THEME_OPTIONS.find(
                (o) => o.value === value,
              )?.value;
              if (!next) return;
              setAccentTheme(next);
              setAccent(next);
            }}
          >
            {ACCENT_THEME_OPTIONS.map((option) => (
              <AccentSwatch
                key={option.value}
                theme={option.value}
                active={accent === option.value}
                tone={tone}
              />
            ))}
          </RadioGroup>
        </div>
      </SettingsSection>
      <div className="mt-3">
        <SettingCard>
          <SettingRow
            title="Glass"
            desc="Glossy controls and a tinted window."
            control={
              <Switch
                aria-label="Glass"
                checked={glass}
                onCheckedChange={setGlassPref}
              />
            }
          />
          <SettingRow
            title="Color-blind diffs"
            desc="Blue and orange instead of green and red."
            control={
              <Switch
                aria-label="Color-blind diffs"
                checked={diffPalette === "colorblind"}
                onCheckedChange={(checked) => {
                  const next: DiffPalette = checked ? "colorblind" : "default";
                  setDiffPalette(next);
                  setDiffPaletteState(next);
                }}
              />
            }
          />
          <SettingRow
            title="Time format"
            desc="System follows where your computer is."
            control={
              <Select
                label="Time format"
                value={timeFormat}
                options={timeFormatOptions()}
                onChange={setTimeFormatPref}
              />
            }
          />
          {!isPhone && (
            <SettingRow
              title="New layout"
              desc="Places in a minibar."
              control={
                <Switch
                  aria-label="New layout"
                  checked={newLayout}
                  onCheckedChange={setNewLayoutPref}
                />
              }
            />
          )}
          {!isPhone && newLayout && (
            <SettingRow
              title="Minibar icons"
              desc="Bubbly draws each place as a glossy bubble."
              control={
                <Select
                  label="Minibar icons"
                  value={minibarIcons}
                  options={MINIBAR_ICON_OPTIONS}
                  onChange={setMinibarIconsPref}
                />
              }
            />
          )}
        </SettingCard>
      </div>
    </>
  );
}
