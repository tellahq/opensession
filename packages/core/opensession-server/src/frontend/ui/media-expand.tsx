import type * as React from "react";
import { IconExpand } from "../components/icons";

/**
 * The expand control in the corner of a video in the transcript: the same
 * `.md-video-expand` the markdown renderer emits for a video in prose
 * (`buttonMarkup` in ui/markup.ts), so a recording a message carries and one
 * a tool returned wear one control. Its look lives in base-markdown.css with
 * the player it sits on.
 */
export function MediaExpandButton({
  label,
  onClick,
}: {
  label: string;
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      type="button"
      className="md-video-expand"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <IconExpand size={20} />
    </button>
  );
}
