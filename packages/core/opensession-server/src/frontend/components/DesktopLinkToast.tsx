import * as stylex from "@stylexjs/stylex";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { IconX } from "./icons";
import { desktopProtocolUrlFromBrowser } from "../lib/desktop-link";
import { PERSISTENT_NOTICE_CARD_STILL } from "../lib/notification-classes";
import { Button } from "../ui/button";
import { duration, ease } from "../ui/motion";
import { Tooltip } from "../ui/tooltip";
import { SELECTABLE } from "../ui/dialog-styles";
import { sx } from "../ui/sx";
import { color, leading, space, text, weight } from "../ui/tokens.stylex";

const styles = stylex.create({
  lead: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    alignItems: "center",
    gap: space.s8,
  },
  icon: {
    width: space.s24,
    height: space.s24,
    flexShrink: 0,
  },
  label: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.medium,
    lineHeight: leading.tight,
    color: color.fg,
  },
  actions: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
  },
});

export function DesktopLinkToast() {
  const [dismissed, setDismissed] = useState(false);
  const url = desktopProtocolUrlFromBrowser();
  if (!url) return null;

  return (
    <AnimatePresence>
      {!dismissed && (
        <motion.div
          className={PERSISTENT_NOTICE_CARD_STILL}
          role="region"
          aria-label="View in the app"
          initial={{ opacity: 0, x: -12 }}
          animate={{
            opacity: 1,
            x: 0,
            transition: {
              type: "spring",
              duration: duration.large,
              bounce: 0,
            },
          }}
          exit={{
            opacity: 0,
            x: 0,
            y: 6,
            transition: { type: "tween", duration: 0.1, ease },
          }}
        >
          <div {...stylex.props(styles.lead)}>
            <img
              {...stylex.props(styles.icon)}
              src="/mac-app-icon.png"
              alt=""
            />
            {/* Copy, not chrome: base.css opts it back into selection. */}
            <span {...sx(styles.label, SELECTABLE)}>View in the app</span>
          </div>
          <div {...stylex.props(styles.actions)}>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                // A user-initiated hidden navigation can open a custom protocol while
                // keeping this web page available when no desktop app handles it.
                const frame = document.createElement("iframe");
                frame.hidden = true;
                frame.setAttribute("aria-hidden", "true");
                frame.src = url;
                document.body.appendChild(frame);
                setTimeout(() => frame.remove(), 1_500);
                setDismissed(true);
              }}
            >
              Open
            </Button>
            <Tooltip label="Dismiss" side="top">
              <Button
                variant="ghost"
                size="sm"
                icon={<IconX size={20} />}
                aria-label="Dismiss"
                onClick={() => setDismissed(true)}
              />
            </Tooltip>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
