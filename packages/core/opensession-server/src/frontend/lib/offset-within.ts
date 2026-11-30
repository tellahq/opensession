/**
 * How far `el` sits from the left of `ancestor`'s padding box, in layout
 * terms: the sum of `offsetLeft` up the offset-parent chain, so transforms
 * (a layout animation sliding the element back from where it was) are not
 * counted. `ancestor` must be on that chain, which means positioned.
 */
export function offsetWithin(el: HTMLElement, ancestor: HTMLElement): number {
  let x = 0;
  for (
    let node: HTMLElement | null = el;
    node && node !== ancestor;
    node = node.offsetParent instanceof HTMLElement ? node.offsetParent : null
  )
    x += node.offsetLeft;
  return x;
}
