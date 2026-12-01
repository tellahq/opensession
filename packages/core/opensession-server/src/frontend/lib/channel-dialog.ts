import * as stylex from "@stylexjs/stylex";
import { classString } from "../ui/sx";
import { space } from "../ui/tokens.stylex";
import { channelScale } from "./channels.stylex";

/**
 * The panel of a Channels dialog (details, new message, create, forward,
 * link) inside `ResponsiveDialog`: a column of parts on a desktop modal and
 * on a phone sheet.
 *
 * The width and the sheet's foot are the panel's own properties too
 * (ui/sheet.tsx), so they are written against the panel's `tabindex`: the
 * attribute makes the rule more specific than the primitive's, which settles
 * the two rather than leaving it to stylesheet order.
 */
const styles = stylex.create({
  modal: {
    gap: space.s16,
    padding: space.s20,
    width: { default: null, ":is([tabindex])": channelScale.dialogWidth },
    maxWidth: { default: null, ":is([tabindex])": "100%" },
  },
  narrow: {
    width: { default: null, ":is([tabindex])": channelScale.dialogNarrowWidth },
  },
  sheet: {
    gap: space.s16,
    paddingInline: space.s20,
    paddingBottom: { default: null, ":is([tabindex])": space.s20 },
  },
  tight: { gap: space.s12 },
});

/** The desktop modal: 480px, 20px in, 16px between parts. */
export const CHANNEL_DIALOG_MODAL = classString(styles.modal);
export const CHANNEL_DIALOG_SHEET = classString(styles.sheet);
/** The same with 12px between parts (a picker and its list). */
export const CHANNEL_DIALOG_MODAL_TIGHT = classString(
  styles.modal,
  styles.tight,
);
export const CHANNEL_DIALOG_SHEET_TIGHT = classString(
  styles.sheet,
  styles.tight,
);
/** The link dialog: 440px. */
export const CHANNEL_DIALOG_MODAL_NARROW = classString(
  styles.modal,
  styles.narrow,
);
