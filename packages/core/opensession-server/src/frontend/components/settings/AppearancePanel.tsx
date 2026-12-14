import React, { useEffect, useState } from "react";
import { IconCheck } from "../icons";
import { useIsPhone } from "../../hooks/useIsPhone";
import { setCalmLayout, useCalmLayout } from "../../lib/calm-layout";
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
import {
  setMaterialPref,
  useMaterialPref,
  type MaterialPref,
} from "../../lib/glass-pref";
import {
  setMinibarIconsPref,
  useMinibarIconsPref,
  type MinibarIconsPref,
} from "../../lib/minibar-icons-pref";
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
import * as stylex from "@stylexjs/stylex";
import {
  color,
  controlHeight,
  corner,
  focus,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import {
  accentSwatchMarker,
  settingsShadow,
  settingsSize,
  themeCardMarker,
} from "../../lib/settings.stylex";

// The look of the app, at the top of Settings → Preferences.

const STYLE_OPTIONS: { value: MaterialPref; label: string }[] = [
  { value: "glass", label: "Glass" },
  { value: "calm", label: "Calm" },
  { value: "plain", label: "Plain" },
];

const STYLE_DESC: Record<MaterialPref, string> = {
  glass: "Glossy controls and a tinted window.",
  calm: "A tinted window with flat controls.",
  plain: "Neutral greys, no tint.",
};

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
    <div {...stylex.props(styles.mock)} style={MOCK_PALETTE[tone]}>
      <div {...stylex.props(styles.mockTitle)}>
        <div {...stylex.props(styles.mockPillWide)} />
        <div {...stylex.props(styles.mockPillNarrow)} />
      </div>
      <div {...stylex.props(styles.mockWindow)}>
        <div {...stylex.props(styles.mockLine68)} />
        <div {...stylex.props(styles.mockLine84)} />
        <div {...stylex.props(styles.mockLine56)} />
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
      {...stylex.props(themeCardMarker, styles.themeCard)}
    >
      <div {...stylex.props(styles.themePreview)}>
        {/* System = light base with the dark mock clipped over the right half. */}
        <ThemeMock tone={option === "dark" ? "dark" : "light"} />
        {option === "system" && (
          <div {...stylex.props(styles.systemDarkHalf)}>
            <ThemeMock tone="dark" />
          </div>
        )}
      </div>
      <span {...stylex.props(styles.themeLabel)}>{label}</span>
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
        {...stylex.props(accentSwatchMarker, styles.accentSwatch)}
        style={style}
      >
        <span {...stylex.props(styles.swatchDisc)}>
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
  const material = useMaterialPref();
  const calmLayout = useCalmLayout();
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
          {...stylex.props(styles.themeGroup)}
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
        <div {...stylex.props(styles.accent)}>
          <div {...stylex.props(styles.accentLabel)}>Accent</div>
          <RadioGroup
            // Keep the seven 44px targets together instead of stretching them
            // across the plate. They wrap only when the viewport cannot hold
            // the full group without shrinking its touch targets.
            {...stylex.props(styles.accentGroup)}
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
      <div {...stylex.props(styles.switches)}>
        <SettingCard>
          <SettingRow
            title="Style"
            desc={STYLE_DESC[material]}
            control={
              <Select
                label="Style"
                value={material}
                options={STYLE_OPTIONS}
                onChange={setMaterialPref}
              />
            }
          />
          <SettingRow
            title="Single sidebar"
            desc="Preview the simpler session layout on this device."
            control={
              <Switch
                aria-label="Single sidebar"
                checked={calmLayout}
                onCheckedChange={setCalmLayout}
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
          {/* Calm keeps the minibar flat, so the choice only stands
              beside the other styles. */}
          {!isPhone && !calmLayout && material !== "calm" && (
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

const styles = stylex.create({
  mock: {
    position: "absolute",
    inset: 0,
    backgroundColor: "var(--mk-bg)",
    paddingTop: "15%",
  },
  mockTitle: {
    marginBottom: space.s8,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: space.s4,
  },
  mockPillWide: {
    height: space.s6,
    width: "56%",
    borderRadius: radius.sm,
    backgroundColor: "var(--mk-pill)",
    ["cornerShape"]: corner.squircle,
  },
  mockPillNarrow: {
    height: space.s6,
    width: "42%",
    borderRadius: radius.sm,
    backgroundColor: "var(--mk-pill)",
    opacity: 0.65,
    ["cornerShape"]: corner.squircle,
  },
  mockWindow: {
    marginRight: "9%",
    marginLeft: "14%",
    display: "flex",
    height: "56%",
    flexDirection: "column",
    gap: space.s8,
    borderTopLeftRadius: radius.md,
    borderTopRightRadius: radius.md,
    backgroundColor: "var(--mk-panel)",
    paddingInline: space.s12,
    paddingBlock: space.s12,
    ["cornerShape"]: corner.squircle,
  },
  mockLine68: {
    height: space.s6,
    width: "68%",
    borderRadius: radius.xs,
    backgroundColor: "var(--mk-line)",
    ["cornerShape"]: corner.squircle,
  },
  mockLine84: {
    height: space.s6,
    width: "84%",
    borderRadius: radius.xs,
    backgroundColor: "var(--mk-line)",
    ["cornerShape"]: corner.squircle,
  },
  mockLine56: {
    height: space.s6,
    width: "56%",
    borderRadius: radius.xs,
    backgroundColor: "var(--mk-line)",
    ["cornerShape"]: corner.squircle,
  },
  themeCard: {
    display: "flex",
    width: {
      default: settingsSize.themeCard,
      [media.desktop]: settingsSize.themeCardDesktop,
    },
    cursor: "pointer",
    flexDirection: "column",
    alignItems: "center",
    gap: space.s10,
    borderRadius: radius.control,
    outlineStyle: "none",
    ["cornerShape"]: corner.squircle,
  },
  themePreview: {
    position: "relative",
    aspectRatio: "16 / 10",
    width: "100%",
    overflow: "hidden",
    borderRadius: radius.control,
    borderStyle: "solid",
    borderWidth: stroke.double,
    borderColor: {
      default: color.line,
      [stylex.when.ancestor(":hover", themeCardMarker)]: {
        default: null,
        [media.hover]: color.faint,
      },
      [stylex.when.ancestor(":is([data-checked])", themeCardMarker)]:
        color.accent,
    },
    transitionProperty: "border-color,box-shadow",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
    outlineStyle: {
      default: null,
      [stylex.when.ancestor(":focus-visible", themeCardMarker)]: "solid",
    },
    outlineWidth: {
      default: null,
      [stylex.when.ancestor(":focus-visible", themeCardMarker)]: stroke.double,
    },
    outlineOffset: {
      default: null,
      [stylex.when.ancestor(":focus-visible", themeCardMarker)]: focus.offset,
    },
    outlineColor: {
      default: null,
      [stylex.when.ancestor(":focus-visible", themeCardMarker)]:
        color.accentInk,
    },
    boxShadow: {
      default: null,
      [stylex.when.ancestor(":is([data-checked])", themeCardMarker)]:
        settingsShadow.themeChecked,
    },
    ["cornerShape"]: corner.squircle,
  },
  systemDarkHalf: {
    position: "absolute",
    inset: 0,
    clipPath: "inset(0 0 0 50%)",
  },
  themeLabel: {
    fontSize: text.label,
    color: {
      default: color.dim,
      [stylex.when.ancestor(":is([data-checked])", themeCardMarker)]: color.fg,
    },
    fontWeight: {
      default: null,
      [stylex.when.ancestor(":is([data-checked])", themeCardMarker)]:
        weight.strong,
    },
  },
  accentSwatch: {
    display: "flex",
    minHeight: controlHeight.touch,
    minWidth: controlHeight.touch,
    cursor: "pointer",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    padding: space.s4,
    outlineStyle: "none",
    ["cornerShape"]: corner.squircle,
  },
  swatchDisc: {
    display: "flex",
    width: controlHeight.md,
    height: controlHeight.md,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    ["cornerShape"]: "round",
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.line,
    backgroundImage:
      "linear-gradient(135deg,color-mix(in srgb,var(--swatch) 97%,white),color-mix(in srgb,var(--swatch) 94%,black))",
    color: "var(--swatch-ink)",
    outlineOffset: space.s4,
    transitionProperty: "scale,box-shadow",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
    outlineStyle: {
      default: null,
      [stylex.when.ancestor(":focus-visible", accentSwatchMarker)]: "solid",
    },
    outlineWidth: {
      default: null,
      [stylex.when.ancestor(":focus-visible", accentSwatchMarker)]:
        stroke.double,
    },
    outlineColor: {
      default: null,
      [stylex.when.ancestor(":focus-visible", accentSwatchMarker)]:
        color.accentInk,
    },
    scale: {
      default: null,
      [stylex.when.ancestor(":active", accentSwatchMarker)]: motion.pressScale,
    },
    boxShadow: {
      default: null,
      [stylex.when.ancestor(":is([data-checked])", accentSwatchMarker)]:
        settingsShadow.swatchChecked,
    },
  },
  themeGroup: {
    display: "flex",
    justifyContent: "flex-start",
    gap: {
      default: space.s12,
      [media.desktop]: space.s16,
    },
  },
  accent: {
    marginTop: space.s20,
  },
  accentLabel: {
    marginBottom: space.s8,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.faint,
  },
  accentGroup: {
    display: "flex",
    width: "fit-content",
    maxWidth: "100%",
    flexWrap: "wrap",
    rowGap: space.s4,
  },
  switches: {
    marginTop: space.s12,
  },
});
