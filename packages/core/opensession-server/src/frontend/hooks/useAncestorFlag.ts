import { useLayoutEffect } from "react";
import { holdFlag } from "../lib/ancestor-flag";

/**
 * Sets a bare `attribute` on the nearest `selector` ancestor of `element`
 * while `on` holds, so CSS can style the ancestor's subtree off a plain
 * attribute.
 *
 * This replaces `:is(.ancestor:has(.child) *)`. A `:has()` that is not the
 * selector's subject is one Chrome cannot scope: every DOM change anywhere on
 * the page, such as React rewriting the composer textarea's text on each
 * keystroke or a streaming transcript row, restyles the whole document
 * (styles/has-selectors.test.ts). An attribute selector restyles the subtree
 * only when the flag flips.
 */
export function useAncestorFlag(
  element: Element | null,
  selector: string,
  attribute: `data-${string}`,
  on = true,
): void {
  useLayoutEffect(() => {
    const ancestor = on ? element?.closest(selector) : null;
    return ancestor ? holdFlag(ancestor, attribute) : undefined;
  }, [element, selector, attribute, on]);
}
