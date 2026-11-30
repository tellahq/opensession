import { forwardRef, useRef, type ComponentPropsWithoutRef } from "react";

type ComposerPressButtonProps = ComponentPropsWithoutRef<"button"> & {
  onPress: () => void;
};

/**
 * A button that acts on touchend rather than click, for the composer's own
 * controls: a click arrives after the phone keyboard has already dropped, and
 * a long press that opened a menu must not also fire the press on release.
 * It has no look of its own; callers give it a primitive's styles (a popup
 * item, the composer's icon button) or render it as a menu trigger.
 */
export const ComposerPressButton = forwardRef<
  HTMLButtonElement,
  ComposerPressButtonProps
>(function ComposerPressButton(
  { onPress, onTouchEnd, onClick, ...props },
  ref,
) {
  const touchFiredAt = useRef(0);
  return (
    <button
      {...props}
      ref={ref}
      onTouchEnd={(event) => {
        // A rendered Base UI trigger must receive the release to cancel its
        // long-press timer. Otherwise even a quick tap opens the menu later.
        onTouchEnd?.(event);
        const cancelled = event.defaultPrevented;
        event.preventDefault();
        touchFiredAt.current = Date.now();
        // Holding for the menu must not also send the draft on release.
        if (
          cancelled ||
          props.disabled ||
          event.currentTarget.hasAttribute("data-popup-open")
        ) {
          return;
        }
        onPress();
      }}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || Date.now() - touchFiredAt.current < 700) {
          return;
        }
        onPress();
      }}
    />
  );
});
