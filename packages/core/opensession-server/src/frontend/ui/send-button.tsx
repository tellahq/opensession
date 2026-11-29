import * as React from "react";
import { IconArrowUp } from "../components/icons";
import { focusStyles } from "./focus-styles";
import { sendDisc } from "./send-disc";
import { sx } from "./sx";

/**
 * The send disc as a button: the one filled circle that commits a message,
 * a reply or a comment. Every composer's send is this, so a draft is sent
 * from the same accent disc wherever it is written. It is disabled while
 * there is nothing to send, never repainted grey. Pass `touch` where it sits
 * in a row of 44px phone targets; the glyph defaults to the up arrow.
 *
 * The session composer's own send, stop and voice discs keep their press
 * wrapper and use `sendDisc` directly.
 */
export function SendButton({
  touch = false,
  className,
  type = "button",
  children,
  ...props
}: React.ComponentPropsWithoutRef<"button"> & { touch?: boolean }) {
  return (
    <button
      type={type}
      {...props}
      {...sx(
        [
          sendDisc.disc,
          sendDisc.send,
          touch && sendDisc.touch,
          focusStyles.ring,
        ],
        className,
      )}
    >
      {children ?? <IconArrowUp size={20} />}
    </button>
  );
}
