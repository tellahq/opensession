import { stripBasePath } from "./base";

export function isDesignSystemRoute(pathname: string): boolean {
  const path = stripBasePath(pathname).replace(/\/+$/, "") || "/";
  return path === "/design-system";
}

/** The gallery's specimens, labelled with the StyleX token each one shows
 *  (ui/tokens.stylex.ts). The swatches themselves are drawn in
 *  components/DesignSystemGallery, keyed by `token`. */
export interface SurfaceSpecimen {
  readonly token: SurfaceToken;
  readonly role: string;
}

export type SurfaceToken =
  | "color.page"
  | "color.raised"
  | "color.panel"
  | "color.panelSurface"
  | "color.settingsPlate"
  | "color.control"
  | "color.popup"
  | "color.popupGlass"
  | "color.bubbleUser"
  | "code well";

export const SURFACE_SPECIMENS: readonly SurfaceSpecimen[] = [
  { token: "color.page", role: "L0 page canvas" },
  { token: "color.raised", role: "L1 sidebar & top bar chrome" },
  { token: "color.panel", role: "L2 borderless cards & tool rows" },
  { token: "color.panelSurface", role: "Right side-panel column" },
  { token: "color.settingsPlate", role: "Settings group + color.dividerSoft" },
  { token: "color.control", role: "L3 inputs, chips, option rows" },
  { token: "color.popup", role: "Floating popup + shadow.ringMd" },
  { token: "color.popupGlass", role: "Glass popup + var(--popup-blur)" },
  { token: "color.bubbleUser", role: "User prompt bubble wash" },
  { token: "code well", role: "Code / tool output well" },
];

export interface TypeSpecimen {
  readonly token: TypeToken;
  readonly sizes: string;
  readonly sample: string;
}

export type TypeToken =
  | "text.stat"
  | "text.pageDisplay"
  | "text.pageTitle"
  | "text.title"
  | "text.body"
  | "text.itemTitle"
  | "text.label"
  | "text.meta";

export const TYPE_SPECIMENS: readonly TypeSpecimen[] = [
  { token: "text.stat", sizes: "28 / 34", sample: "1,428" },
  { token: "text.pageDisplay", sizes: "30 / 32", sample: "Notifications" },
  { token: "text.pageTitle", sizes: "24 / 28", sample: "Design system" },
  { token: "text.title", sizes: "17 / 19", sample: "Dialog or section title" },
  {
    token: "text.body",
    sizes: "15 / 17",
    sample: "Readable body prose for transcripts, descriptions, and help copy.",
  },
  {
    token: "text.itemTitle",
    sizes: "14 / 15",
    sample: "Scannable list row title",
  },
  {
    token: "text.label",
    sizes: "13 / 14",
    sample: "Control label and supporting metadata",
  },
  { token: "text.meta", sizes: "12 / 13", sample: "2m ago · 4 checks passed" },
];

export interface RadiusSpecimen {
  readonly token: RadiusToken;
  readonly px: string;
}

export type RadiusToken =
  | "radius.sm"
  | "radius.control"
  | "radius.card"
  | "radius.capsule"
  | "radius.pill";

export const RADIUS_SPECIMENS: readonly RadiusSpecimen[] = [
  { token: "radius.sm", px: "6px" },
  { token: "radius.control", px: "12px" },
  { token: "radius.card", px: "18px" },
  { token: "radius.capsule", px: "squircle pill" },
  { token: "radius.pill", px: "true pill" },
];

export type ShadowToken = "shadow.sm" | "shadow.ringMd" | "shadow.ringLg";

export const SHADOW_SPECIMENS: readonly {
  readonly token: ShadowToken;
  readonly role: string;
}[] = [
  { token: "shadow.sm", role: "Resting on the page: controls, pills" },
  { token: "shadow.ringMd", role: "Menus, popovers, hover cards" },
  { token: "shadow.ringLg", role: "Dialogs & command palette" },
];
