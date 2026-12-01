import { cn } from "../ui/cn";
import { sidebarRow } from "./sidebar-classes";

/** A page or folder row in a Docs tree: the sidebar's rail row, with room
 *  for its two trailing actions. */
export function docsTreeRow(active: boolean): string {
  return sidebarRow({ layout: "rail", chips: 2, selected: active });
}

/** The trailing ⋯ and + on a tree row. */
// ui-audit-keep: a tree row's add and options wait for the pointer, as in every page tree; touch shows the options at rest and long lists stay quiet.
export const DOCS_TREE_ACTION = cn(
  "invisible group-hover/doc:visible group-focus-within/doc:visible data-[popup-open]:visible",
  "[@media(hover:none)]:visible",
);

/** The add action, which a phone leaves to the options menu. */
export const DOCS_TREE_ADD = cn(DOCS_TREE_ACTION, "phone:hidden");

/** The expand chevron that takes the glyph's place under the pointer. */
// ui-audit-keep: the chevron swaps in for the page glyph under the pointer, as in the sidebar's group headings.
export const DOCS_TREE_CHEVRON =
  "absolute inset-0 inline-flex items-center justify-center rounded-control text-dim invisible group-hover/doc:visible hover:text-fg";
