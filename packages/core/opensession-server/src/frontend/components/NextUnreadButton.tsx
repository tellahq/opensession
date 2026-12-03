import { useEffect, useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { useNavigation } from "../hooks/useNavigation";
import { useShortcutKeys } from "../hooks/useShortcutBindings";
import { availableHeldChats, type UnreadChat } from "../lib/unread-chats";
import { LONG_PRESS_MS, LONG_PRESS_SLOP } from "../lib/sidebar-swipe";
import { appHeaderStyles } from "../ui/app-header-styles";
import { RepoTile } from "./RepoTile";
import { Button } from "../ui/button";
import { ListRow } from "../ui/list-row";
import { Popover } from "../ui/popover";
import { IconArrowRight, IconX } from "./icons";
import {
  color,
  controlHeight,
  leading,
  radius,
  shadow,
  space,
  stroke,
  text,
} from "../ui/tokens.stylex";
import { viewerPopup } from "../lib/viewer.stylex";

const styles = stylex.create({
  // Shrinks with the pill so a long title truncates inside it.
  fill: { minWidth: 0, maxWidth: "100%" },
  /** A true pill, no squircle: the ghost button inside paints its hover
   *  as a round pill, so the plate must be the same shape. */
  glass: {
    display: "inline-flex",
    minWidth: 0,
    borderRadius: radius.pill,
  },
  /** Desktop: the scroll arrow's material, on the transcript's floating
   *  ring. */
  glassDesktop: {
    maxWidth: viewerPopup.nextPillMax,
    backgroundColor: color.popupGlass,
    backdropFilter: "var(--popup-blur)",
    "--smooth-ring-color": color.floatingRing,
    boxShadow: shadow.ringSm,
  },
  /** Phone: the header controls' glass and edge. */
  glassPhone: {
    maxWidth: "100%",
    borderWidth: stroke.hairline,
    borderStyle: "solid",
    borderColor: color.headerControlEdge,
    boxShadow: shadow.headerControl,
  },
  allRead: {
    display: "flex",
    alignItems: "center",
    paddingInline: space.s14,
    fontSize: text.label,
    color: color.dim,
    height: controlHeight.md,
  },
  allReadPhone: { height: controlHeight.touch },
  truncate: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  popup: {
    width: viewerPopup.unreadMenu,
    maxWidth: viewerPopup.unreadMenuMax,
    padding: space.s6,
  },
  popupHead: {
    display: "flex",
    minHeight: controlHeight.lg,
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s12,
    paddingInline: space.s10,
    fontSize: text.label,
    lineHeight: leading.small,
    color: color.faint,
  },
  list: {
    maxHeight: viewerPopup.unreadListMax,
    overflowY: "auto",
    overscrollBehavior: "contain",
  },
  /** Longhand gaps, so they settle over the list row's own `gap`. */
  row: {
    alignItems: "flex-start",
    columnGap: space.s8,
    rowGap: space.s8,
    fontSize: text.label,
  },
  rowText: { minWidth: 0, flex: 1 },
  rowTitle: { display: "block", overflowWrap: "break-word", color: color.fg },
  rowWorkspace: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    lineHeight: leading.small,
    color: color.faint,
  },
  tile: { display: "flex" },
});

export function NextUnreadButton({ phone = false }: { phone?: boolean }) {
  const { unreadChats, allChatsRead, openNextChat } = useNavigation();
  const keys = useShortcutKeys("workspace-next-unread");
  const [open, setOpen] = useState(false);
  const [held, setHeld] = useState<readonly UnreadChat[] | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const list = useRef<HTMLDivElement | null>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const longPress = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const suppressClick = useRef(false);
  const dismissed = useRef(false);
  const navigating = useRef(false);
  const chats = availableHeldChats(held, unreadChats);
  const next = chats[0];
  // A glass pill of its own: the scroll arrow's material on desktop, the
  // phone header controls' material (and 44px touch height) on a phone.
  // The width cap sits on the pill, not the button inside it: a percentage cap
  // on the button left the pill sized to the whole untruncated title, so a
  // long name drew a wide empty capsule around truncated text.
  // The press scale stays off (`press={false}`): the button would shrink
  // inside a glass that does not.
  // On desktop the edge is --floating-ring, the line every pill over the
  // transcript shares: lighter than a menu's in light, the same in dark.
  const glass = (control: React.ReactNode) => (
    <span
      {...stylex.props(
        styles.glass,
        phone
          ? [
              styles.glassPhone,
              appHeaderStyles.glassEffects,
              appHeaderStyles.glassFill,
            ]
          : styles.glassDesktop,
      )}
    >
      {control}
    </span>
  );
  // A flex box, not an inline span: inline, an icon tile (unlike a letter
  // tile) sits on the text baseline and rides ~2px above the label.
  const repo = (name: string) => (
    <span aria-hidden {...stylex.props(styles.tile)}>
      <RepoTile name={name} size={phone ? 18 : 16} />
    </span>
  );
  const arrow = <IconArrowRight size={20} aria-hidden />;

  useEffect(() => () => clearTimeout(longPress.current), []);

  function choose(id: string) {
    navigating.current = true;
    setOpen(false);
    setHeld(null);
    openNextChat(id);
  }

  function close() {
    setOpen(false);
    dismissed.current = true;
    setHeld(null);
  }

  function cancelPress() {
    clearTimeout(longPress.current);
    touch.current = null;
  }

  if (unreadChats.length === 0) {
    return allChatsRead
      ? glass(
          <span
            role="status"
            {...stylex.props(styles.allRead, phone && styles.allReadPhone)}
          >
            All read
          </span>,
        )
      : null;
  }

  // If a held destination vanishes, wait until interaction ends rather than
  // silently substituting a newly arrived thread beneath an imminent click.
  if (!next)
    return glass(
      <Button
        aria-disabled="true"
        variant="ghost"
        size={phone ? "lg" : "md"}
        press={false}
        xstyle={styles.fill}
        onPointerLeave={() => setHeld(null)}
        onBlur={() => setHeld(null)}
        onClick={() => setHeld(null)}
      >
        No longer unread
      </Button>,
    );

  // Name the workspace it opens; a session without one falls back to its title.
  const nextLabel = next.workspace || next.title;

  return glass(
    <Popover.Root
      open={open}
      onOpenChange={(value, details) => {
        // The trigger navigates. Only hover, focus, or a deliberate long press
        // opens its chooser; Base UI must not turn a normal click into a toggle.
        if (details.reason === "trigger-press") {
          details.cancel();
          return;
        }
        setOpen(value);
        if (value) setHeld((current) => current ?? unreadChats);
        else {
          dismissed.current = true;
          if (!trigger.current?.matches(":hover, :focus")) setHeld(null);
        }
      }}
    >
      <Popover.Trigger
        ref={trigger}
        openOnHover
        delay={350}
        closeDelay={150}
        render={
          <Button
            variant="ghost"
            size={phone ? "lg" : "md"}
            icon={repo(next.repo)}
            iconTone="full"
            trailing={arrow}
            press={false}
            xstyle={styles.fill}
          />
        }
        aria-label={`Next unread: ${nextLabel}`}
        aria-description={
          phone
            ? "Tap to open. Hold to choose another unread session."
            : "Click to open. Hover or focus to choose another unread session."
        }
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") {
            dismissed.current = false;
            setHeld(unreadChats);
          }
        }}
        onPointerLeave={() => {
          cancelPress();
          if (!open && document.activeElement !== trigger.current)
            setHeld(null);
        }}
        onFocus={(event) => {
          setHeld((current) => current ?? unreadChats);
          if (
            !dismissed.current &&
            event.currentTarget.matches(":focus-visible")
          )
            setOpen(true);
        }}
        onBlur={() => {
          dismissed.current = false;
          if (!open) setHeld(null);
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          setOpen(true);
          requestAnimationFrame(() => {
            const buttons = list.current?.querySelectorAll<HTMLButtonElement>(
              "button[data-unread-destination]",
            );
            (event.key === "ArrowUp"
              ? buttons?.[buttons.length - 1]
              : buttons?.[0]
            )?.focus();
          });
        }}
        onPointerDown={(event) => {
          suppressClick.current = false;
          if (event.pointerType !== "touch") return;
          setHeld(unreadChats);
          touch.current = { x: event.clientX, y: event.clientY };
          longPress.current = setTimeout(() => {
            suppressClick.current = true;
            setOpen(true);
          }, LONG_PRESS_MS);
        }}
        onPointerMove={(event) => {
          if (
            touch.current &&
            Math.hypot(
              event.clientX - touch.current.x,
              event.clientY - touch.current.y,
            ) > LONG_PRESS_SLOP
          )
            cancelPress();
        }}
        onPointerUp={cancelPress}
        onPointerCancel={cancelPress}
        onContextMenu={(event) => {
          event.preventDefault();
          suppressClick.current = true;
          setHeld((current) => current ?? unreadChats);
          setOpen(true);
        }}
        onClick={(event) => {
          event.preventBaseUIHandler();
          if (suppressClick.current) {
            suppressClick.current = false;
            return;
          }
          choose(next.id);
        }}
      >
        <span {...stylex.props(styles.truncate)}>{nextLabel}</span>
      </Popover.Trigger>
      <Popover.Popup
        side="top"
        align="end"
        className={stylex.props(styles.popup).className}
        aria-label="Unread sessions"
        finalFocus={(interaction) =>
          !navigating.current && interaction === "keyboard"
            ? trigger.current
            : false
        }
      >
        <div {...stylex.props(styles.popupHead)}>
          <span>Unread sessions · {chats.length}</span>
          {phone ? (
            <Button
              variant="quiet"
              aria-label="Close unread sessions"
              icon={<IconX size={20} />}
              onClick={close}
            />
          ) : (
            keys && (
              <span aria-label="Next unread shortcut">{keys.join(" ")}</span>
            )
          )}
        </div>
        <div
          ref={list}
          {...stylex.props(styles.list)}
          onKeyDown={(event) => {
            if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key))
              return;
            const buttons = Array.from(
              event.currentTarget.querySelectorAll<HTMLButtonElement>(
                "button[data-unread-destination]",
              ),
            );
            const index = buttons.findIndex(
              (button) => button === document.activeElement,
            );
            const target =
              event.key === "Home"
                ? 0
                : event.key === "End"
                  ? buttons.length - 1
                  : (index +
                      (event.key === "ArrowDown" ? 1 : -1) +
                      buttons.length) %
                    buttons.length;
            event.preventDefault();
            buttons[target]?.focus();
          }}
        >
          {chats.map((chat) => (
            <ListRow
              key={chat.id}
              data-unread-destination
              className={stylex.props(styles.row).className}
              onClick={() => choose(chat.id)}
              aria-label={`Open unread session: ${chat.title}`}
            >
              <span aria-hidden>
                <RepoTile name={chat.repo} size={18} />
              </span>
              <span {...stylex.props(styles.rowText)}>
                <span {...stylex.props(styles.rowTitle)}>{chat.title}</span>
                {chat.workspace && chat.workspace !== chat.title && (
                  <span {...stylex.props(styles.rowWorkspace)}>
                    {chat.workspace}
                  </span>
                )}
              </span>
            </ListRow>
          ))}
        </div>
      </Popover.Popup>
    </Popover.Root>,
  );
}
