import * as stylex from "@stylexjs/stylex";
import { leading } from "../ui/tokens.stylex";

/**
 * Lengths only the Settings pages measure, and the markers their controls
 * style off. Shared steps live in `ui/tokens.stylex.ts`; these are the ones
 * no other surface lines up against.
 */
export const settingsSize = stylex.defineConsts({
  // A short text field in a row: an organization name, a branch, an API key.
  input: "220px",

  // General: the organization's icon, and the larger one onboarding shows.
  orgIcon: "56px",
  orgIconOnboarding: "64px",
  // Onboarding: the organization fields' column, and the Domains step.
  onboardingFields: "400px",
  onboardingWide: "1120px",

  // Appearance: a theme preview card, narrow and on a desktop.
  themeCard: "80px",
  themeCardDesktop: "112px",

  // Audit log: the search field's floor and an entry's link, on a phone too.
  auditSearchMin: "144px",
  auditLink: "192px",
  auditLinkPhone: "128px",

  // Keychain: the "Add" menu. Shortcuts: the search field.
  keychainMenu: "224px",
  shortcutSearch: "224px",
  // An empty page's copy (Keychain), and the wider one Sandboxes uses.
  emptyMeasure: "24rem",
  emptyCopyWide: "480px",

  // Account profile: the picture, its ghost name, the edit badge's overhang,
  // and the edit dialog.
  profilePicture: "80px",
  profileNameGhost: "160px",
  editBadgeOffset: "-2px",
  profileDialog: "min(420px, calc(100vw - 32px))",

  // Memory: the editor's floor, the Scope and Saved columns.
  memoryEditor: "80px",
  memoryMetaColumn: "128px",
  // Memory repository: the diff and file wells' ceilings.
  diffWell: "384px",
  fileWell: "448px",

  // Runners and Sandboxes: a host row's action column, and the VM count.
  hostAction: "5.75rem",
  hostActionDesktop: "13rem",
  hostVms: "5.5rem",
  // Sandboxes: the environment build's progress bar.
  progressMax: "24rem",
  // Sandboxes: the setup script editor, and its sheet on a phone.
  scriptEditor: "224px",
  scriptSheetMax: "88dvh",
  // Sandboxes: a provider's logo glyph in its 40px tile.
  providerGlyph: "28px",

  // Domains: a step's controls column, the mode switch, and the room the
  // sticky actions bar takes at the bottom of the wizard.
  ingressControls: "18rem",
  ingressMode: "208px",
  ingressActionsClearance: "96px",
  ingressActionsClearancePhone: "128px",
  // Domains: the setup wizard's dialog.
  wizardHeight: "min(840px, calc(100dvh - 32px))",
  wizardMaxHeight: "calc(100dvh - 32px)",
  wizardWidth: "min(760px, calc(100vw - 32px))",

  // The phone sheet's row rule starts past the 28px glyph and its gaps.
  sheetRowInset: "54px",

  // Models: an account row's provider mark, and a usage meter's track and
  // value on a phone.
  providerMark: "28px",
  usageMeter: "72px",
  usageValue: "38px",
});

/** The desktop window's cards: the plate tinted toward the accent, and its
 *  edge (SETTINGS_CARDS re-points the settings plate to these). */
export const settingsColor = stylex.defineConsts({
  cardPlate:
    "color-mix(in srgb, color-mix(in oklab, var(--settings-card), var(--accent) 6%) 82%, transparent)",
  cardEdge: "var(--settings-card-edge)",
});

/** Rings the Appearance choices draw when picked. */
export const settingsShadow = stylex.defineConsts({
  themeChecked: "0 0 0 1px var(--accent)",
  swatchChecked: "0 0 0 2px var(--bg-raised), 0 0 0 4px var(--swatch)",
});

/** The Library catalog goes to two columns once its own box can hold them,
 *  and the override key. */
export const settingsMedia = stylex.defineConsts({
  libraryWide: "@container (width >= 560px)",
  /**
   * An at-rule every width matches. A page that restyles a primitive it does
   * not own (SettingCard, SettingsHint, Input...) and sets a property the
   * primitive also sets puts its value under this key: StyleX sorts an
   * at-rule's rules after plain ones, so the page wins by priority rather than
   * by stylesheet order. Each use marks a primitive that wants a variant or an
   * `xstyle` for it.
   */
  over: "@media all",
});

/** The organization icon: its upload hint shows with the button's hover. */
export const uploadMarker = stylex.defineMarker();
/** A theme card: its preview and label read the radio's state through this. */
export const themeCardMarker = stylex.defineMarker();
/** An accent swatch: its disc reads the radio's state through this. */
export const accentSwatchMarker = stylex.defineMarker();
/** The profile picture: its overlay shows with the button's hover. */
export const pictureMarker = stylex.defineMarker();
/** Memory's "N selected" chip: its count swaps for an X with its hover. */
export const clearSelectionMarker = stylex.defineMarker();

/**
 * Settings' one rhythm: a dense mix of headings, rows, labels, fields and
 * tool panels where body roles share 150% leading and titles stay at 110%,
 * whatever leading their primitive sets elsewhere. Applied on the desktop
 * window and the phone sheet; everything under them reads these steps.
 */
const BODY = "1.5";
const TITLE = "1.1";
export const settingsLeading = stylex.createTheme(leading, {
  label: BODY,
  normal: BODY,
  heading: TITLE,
  none: BODY,
  body: BODY,
  tight: BODY,
  relaxed: BODY,
  snug: BODY,
  hero: BODY,
  title: TITLE,
  small: BODY,
  box16: BODY,
  box20: BODY,
  box22: BODY,
  box24: BODY,
  box26: BODY,
});
