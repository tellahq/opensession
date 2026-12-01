import { type MouseEvent, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { Menu, MENU_ICON, MenuLabel } from "../ui/menu";
import { color } from "../ui/tokens.stylex";
import { useCopy } from "../ui/copy";
import { linksInBrowserTab } from "../lib/links-in-browser-tab";
import { IconArrowUpRight, IconCheck, IconCopy, IconGlobe } from "./icons";

/**
 * The link a right-click landed on, if it is a web page on another origin.
 * Links into this app already open in it.
 */
export function webLink(href: string | null, origin: string): string | null {
  if (!href) return null;
  try {
    const url = new URL(href);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin === origin ? null : url.href;
  } catch {
    return null;
  }
}

function anchorHref(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  const anchor = target.closest("a[href]");
  return anchor instanceof HTMLAnchorElement ? anchor.href : null;
}

interface OpenLinkMenu {
  url: string;
  x: number;
  y: number;
}

/**
 * Right-clicking a web link in a transcript offers to open it in the
 * workspace's Browser tab. Shift-right-click keeps the browser's own menu,
 * and so does every right-click with "Open links in the Browser tab" off.
 */
export function useLinkContextMenu(openBrowser: (url: string) => void) {
  const [menu, setMenu] = useState<OpenLinkMenu | null>(null);
  const { copied, copy } = useCopy();

  function onContextMenu(event: MouseEvent) {
    if (event.shiftKey || event.defaultPrevented) return;
    if (!linksInBrowserTab()) return;
    const url = webLink(anchorHref(event.target), window.location.origin);
    if (!url) return;
    event.preventDefault();
    setMenu({ url, x: event.clientX, y: event.clientY });
  }

  const anchor = menu
    ? {
        getBoundingClientRect: () =>
          DOMRect.fromRect({ x: menu.x, y: menu.y, width: 0, height: 0 }),
      }
    : undefined;

  const element = (
    <Menu.Root
      open={!!menu}
      onOpenChange={(open) => {
        if (!open) setMenu(null);
      }}
      modal={false}
    >
      <Menu.Popup
        anchor={anchor}
        side="bottom"
        align="start"
        sideOffset={2}
        finalFocus={false}
      >
        {menu ? (
          <>
            <Menu.Item onClick={() => openBrowser(menu.url)}>
              <IconGlobe size={20} className={MENU_ICON} />
              <MenuLabel>Open in Browser tab</MenuLabel>
            </Menu.Item>
            <Menu.Item
              render={<a href={menu.url} target="_blank" rel="noopener" />}
            >
              <IconArrowUpRight size={20} className={MENU_ICON} />
              <MenuLabel>Open in new tab</MenuLabel>
            </Menu.Item>
            <Menu.Item closeOnClick={false} onClick={() => copy(menu.url)}>
              {copied ? (
                <IconCheck size={20} {...stylex.props(styles.copied)} />
              ) : (
                <IconCopy size={20} className={MENU_ICON} />
              )}
              <MenuLabel>{copied ? "Copied" : "Copy link"}</MenuLabel>
            </Menu.Item>
          </>
        ) : null}
      </Menu.Popup>
    </Menu.Root>
  );

  return { onContextMenu, element };
}

const styles = stylex.create({
  copied: { color: color.green },
});
