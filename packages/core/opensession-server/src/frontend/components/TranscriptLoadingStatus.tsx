import * as stylex from "@stylexjs/stylex";
import { msgStyles } from "../lib/msg-classes";
import { Spinner } from "../ui/spinner";
import { sx } from "../ui/sx";
import { color, controlHeight, space } from "../ui/tokens.stylex";

const styles = stylex.create({
  line: {
    display: "inline-flex",
    height: controlHeight.xs,
    alignItems: "center",
    gap: space.s8,
    whiteSpace: "nowrap",
  },
  spinner: { color: color.dim },
});

/** A transcript fetch occupying the same one-line slot as session context. */
export function TranscriptLoadingStatus() {
  return (
    <span
      {...sx(msgStyles.systemInline, "msg-system-text")}
      role="status"
      aria-live="polite"
      data-transcript-loading
    >
      <span {...stylex.props(styles.line)}>
        <Spinner className={stylex.props(styles.spinner).className} />
        Loading transcript…
      </span>
    </span>
  );
}
