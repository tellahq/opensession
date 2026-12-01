import * as stylex from "@stylexjs/stylex";
import { space } from "../ui/tokens.stylex";
import { channelScale } from "./channels.stylex";

/**
 * The panel of a Channels dialog (details, new message, create, forward,
 * link, status) inside `ResponsiveDialog`, passed as its `modalXstyle` and
 * `sheetXstyle`: a column of parts on a desktop modal and on a phone sheet.
 */
const styles = stylex.create({
  modal: {
    gap: space.s16,
    padding: space.s20,
    width: channelScale.dialogWidth,
    maxWidth: "100%",
  },
  narrow: { width: channelScale.dialogNarrowWidth },
  compact: { width: channelScale.dialogCompactWidth },
  sheet: {
    gap: space.s16,
    paddingInline: space.s20,
    paddingBottom: space.s20,
  },
  tight: { gap: space.s12 },
});

/** The desktop modal: 480px, 20px in, 16px between parts. */
export const CHANNEL_DIALOG_MODAL = styles.modal;
export const CHANNEL_DIALOG_SHEET = styles.sheet;
/** The same with 12px between parts (a picker and its list). */
export const CHANNEL_DIALOG_MODAL_TIGHT = [styles.modal, styles.tight];
export const CHANNEL_DIALOG_SHEET_TIGHT = [styles.sheet, styles.tight];
/** The link and status dialogs: 440px. */
export const CHANNEL_DIALOG_MODAL_NARROW = [styles.modal, styles.narrow];
/** The jump-to-date dialog: 360px. */
export const CHANNEL_DIALOG_MODAL_COMPACT = [styles.modal, styles.compact];
