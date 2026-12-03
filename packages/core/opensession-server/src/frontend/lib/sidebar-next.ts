export const SIDEBAR_ITEM_KEY_ATTRIBUTE = "data-sidebar-item-key";

interface SidebarItemElement {
  getAttribute(name: string): string | null;
}

/**
 * Pick the next rendered sidebar item, falling back to the previous item when
 * the current item is last. Repeated copies of the current item are skipped.
 */
export function nextRenderedSidebarItem<T extends SidebarItemElement>(
  items: readonly T[],
  current: T | null,
  currentKey: string,
): T | null {
  let index = current ? items.indexOf(current) : -1;
  if (index < 0) {
    index = items.findIndex(
      (item) => item.getAttribute(SIDEBAR_ITEM_KEY_ATTRIBUTE) === currentKey,
    );
  }
  if (index < 0) return null;

  for (let i = index + 1; i < items.length; i += 1) {
    if (items[i].getAttribute(SIDEBAR_ITEM_KEY_ATTRIBUTE) !== currentKey)
      return items[i];
  }
  for (let i = index - 1; i >= 0; i -= 1) {
    if (items[i].getAttribute(SIDEBAR_ITEM_KEY_ATTRIBUTE) !== currentKey)
      return items[i];
  }
  return null;
}

/** Click the rendered row after the selected one in `root`. */
export function openRowAfterSelected(root: ParentNode | null): boolean {
  const items = Array.from(
    root?.querySelectorAll<HTMLButtonElement>("button[data-sidebar-row]") ?? [],
  );
  const selected = items.find((item) => item.hasAttribute("data-selected"));
  const key = selected?.getAttribute(SIDEBAR_ITEM_KEY_ATTRIBUTE);
  const next =
    selected && key ? nextRenderedSidebarItem(items, selected, key) : null;
  next?.click();
  return !!next;
}

/**
 * The mounted sidebar's "open the row after the selected one", so closing a
 * workspace's last tab with ⌘W can move on down the sidebar the way archiving
 * a row does, instead of leaving you in the emptied workspace. Null while no
 * sidebar is mounted.
 */
let openNextAfterSelected: (() => boolean) | null = null;

/** Register the sidebar's opener; returns the unregister. */
export function registerSidebarNext(open: () => boolean): () => void {
  openNextAfterSelected = open;
  return () => {
    if (openNextAfterSelected === open) openNextAfterSelected = null;
  };
}

/** Open the sidebar row after the selected one. False when there is none. */
export function openSidebarItemAfterSelected(): boolean {
  return openNextAfterSelected?.() ?? false;
}
