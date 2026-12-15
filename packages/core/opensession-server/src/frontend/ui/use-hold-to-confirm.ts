import {
  useEffectEvent,
  useLayoutEffect,
  useState,
  type ButtonHTMLAttributes,
} from "react";

type Hold = { button: HTMLButtonElement; input: number | string };

/** One uninterrupted pointer or key press. The timer belongs to that press,
 * not to the lifetime of a particular render's callback. */
export function useHoldToConfirm(
  holdMs: number,
  disabled: boolean,
  onConfirm: (button: HTMLButtonElement) => void,
  onTap?: () => void,
) {
  const [hold, setHold] = useState<Hold | null>(null);
  const confirm = useEffectEvent(onConfirm);
  useLayoutEffect(() => {
    if (!hold) return;
    const cancel = () => setHold(null);
    if (disabled) return cancel();
    const timer = window.setTimeout(() => {
      cancel();
      if (!document.hidden && hold.button.isConnected && !hold.button.disabled)
        confirm(hold.button);
    }, holdMs);
    window.addEventListener("blur", cancel);
    document.addEventListener("visibilitychange", cancel);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("blur", cancel);
      document.removeEventListener("visibilitychange", cancel);
    };
  }, [hold, holdMs, disabled]);

  function release(input: Hold["input"]) {
    if (hold?.input !== input) return;
    setHold(null);
    onTap?.();
  }

  const handlers: ButtonHTMLAttributes<HTMLButtonElement> = {
    onPointerDown(e) {
      if (disabled || hold || !e.isPrimary || e.button !== 0) return;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setHold({ button: e.currentTarget, input: e.pointerId });
    },
    onPointerMove(e) {
      if (hold?.input !== e.pointerId) return;
      // Pointer capture keeps delivering events even outside the button.
      const r = e.currentTarget.getBoundingClientRect();
      if (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      )
        setHold(null);
    },
    onPointerUp: (e) => release(e.pointerId),
    onPointerCancel: () => setHold(null),
    onLostPointerCapture: () => setHold(null),
    onContextMenu: (e) => e.preventDefault(),
    onKeyDown(e) {
      if (e.key === "Escape") setHold(null);
      if (e.key !== " " && e.key !== "Enter") return;
      e.preventDefault();
      if (!disabled && !hold && !e.repeat)
        setHold({ button: e.currentTarget, input: e.key });
    },
    onKeyUp(e) {
      if (e.key !== " " && e.key !== "Enter") return;
      e.preventDefault();
      release(e.key);
    },
    onBlur: () => setHold(null),
  };
  return { button: hold?.button, handlers };
}
