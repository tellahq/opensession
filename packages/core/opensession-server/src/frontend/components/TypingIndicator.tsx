import * as stylex from "@stylexjs/stylex";
import { cn } from "../ui/cn";
import { color, opacity, space, text } from "../ui/tokens.stylex";
import { Tooltip } from "../ui/tooltip";
import { isTouchPrimary } from "../lib/platform";
import {
  typingLabel,
  typingPreviews,
  type TypingPresence,
} from "../lib/typing";

/**
 * "Jaap is typing…" under the transcript. Hovering the label shows the head
 * of what they have typed so far; on a phone, where there is no hover, the
 * same preview sits inline as one truncated line.
 */
export function TypingIndicator({
  presence,
  className,
}: {
  presence: TypingPresence;
  className?: string;
}) {
  const label = typingLabel(presence.users);
  if (!label) return null;
  const previews = typingPreviews(presence);
  const preview =
    previews.length === 0 ? null : previews.length === 1 ? (
      previews[0]!.text
    ) : (
      <span {...stylex.props(styles.previews)}>
        {previews.map(({ user, text }) => (
          <span key={user}>
            <span {...stylex.props(styles.user)}>{user}: </span>
            {text}
          </span>
        ))}
      </span>
    );
  return (
    <div className={cn(stylex.props(styles.root).className, className)}>
      <Tooltip
        label={preview}
        multiline
        align="start"
        popupClassName={stylex.props(styles.popup).className}
      >
        <span
          role="status"
          aria-live="polite"
          aria-atomic="true"
          {...stylex.props(styles.label)}
        >
          {label}
        </span>
      </Tooltip>
      {isTouchPrimary &&
        previews.length > 0 && (
          // Outside the live region on purpose: a preview that changes on every
          // keystroke must not be read aloud each time.
          <div {...stylex.props(styles.inlinePreview)}>
            {previews
              .map(({ user, text }) =>
                previews.length > 1 ? `${user}: ${text}` : text,
              )
              .join(" · ")}
          </div>
        )}
    </div>
  );
}

const styles = stylex.create({
  root: { fontSize: text.label, color: color.faint },
  previews: { display: "flex", flexDirection: "column", gap: space.s4 },
  user: { opacity: opacity.quiet },
  /** The tooltip's own surface sets no wrapping; a long unbroken preview
   *  breaks rather than running out of it. */
  popup: { overflowWrap: "break-word" },
  label: { display: "inline-block" },
  inlinePreview: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
});
