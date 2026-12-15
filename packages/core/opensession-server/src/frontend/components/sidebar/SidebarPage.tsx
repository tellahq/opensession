import * as stylex from "@stylexjs/stylex";
import { Component, createRef, type ReactNode } from "react";
import { sidebarDepthChange, type Place } from "../../lib/new-layout-place";
import { duration, ease } from "../../ui/motion";
import { space } from "../../ui/tokens.stylex";

const styles = stylex.create({
  page: {
    display: "flex",
    flexDirection: "column",
    flex: "1 1 0%",
    minHeight: 0,
  },
  stage: { position: "relative" },
  outgoing: { position: "absolute", inset: space.s0, pointerEvents: "none" },
  passthrough: { display: "contents" },
});

type Props = { place: Place | null; children: ReactNode };
type Snapshot = { copy: HTMLElement; offsets: number[]; forward: boolean };
const scrollContainers = ":scope > *, :scope > nav > div";

// Only getSnapshotBeforeUpdate sees the previous list before React replaces
// the rows. Keep its pixels moving without mounting a second live sidebar.
export class SidebarPage extends Component<Props> {
  private list = createRef<HTMLDivElement>();
  private stop?: () => void;

  getSnapshotBeforeUpdate(previous: Props): Snapshot | null {
    const direction = sidebarDepthChange(previous.place, this.props.place);
    const list = this.list.current;
    if (
      !direction ||
      !list?.offsetWidth ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return null;

    const copy = list.cloneNode(true);
    if (!(copy instanceof HTMLElement)) return null;
    copy.inert = true;
    copy.className = stylex.props(styles.page, styles.outgoing).className ?? "";
    for (const node of copy.querySelectorAll("[id]"))
      node.removeAttribute("id");
    // The shortcut strip and lists scroll independently. Channels scrolls
    // inside its nav rather than on the nav itself.
    const offsets = Array.from(
      list.querySelectorAll(scrollContainers),
      (node) => node.scrollTop,
    );
    return { copy, offsets, forward: direction > 0 };
  }

  componentDidUpdate(
    previous: Props,
    _state: this["state"],
    snapshot: Snapshot | null,
  ) {
    if (previous.place === this.props.place) return;
    this.stop?.();
    const list = this.list.current;
    if (!snapshot || !list) return;
    const { copy, offsets, forward } = snapshot;
    list.after(copy);
    copy.querySelectorAll(scrollContainers).forEach((node, i) => {
      if (offsets[i]) node.scrollTop = offsets[i];
    });

    // The parent list recedes a little; the detail travels farther. Reverse
    // the paths on return. Fade the text out early so labels don't pile up.
    const parent = "translateX(-16px)";
    const detail = "translateX(40px)";
    const timing = {
      duration: duration.large * 1000,
      easing: `cubic-bezier(${ease.join(",")})`,
    };
    const outgoing = copy.animate(
      [
        { transform: "none", opacity: 1 },
        { offset: 0.55, opacity: 0 },
        { transform: forward ? parent : detail, opacity: 0 },
      ],
      { ...timing, fill: "forwards" },
    );
    const incoming = list.animate(
      [
        { transform: forward ? detail : parent, opacity: 0 },
        { offset: 0.28, opacity: 0 },
        { transform: "none", opacity: 1 },
      ],
      timing,
    );
    this.stop = () => {
      this.stop = undefined;
      outgoing.onfinish = null;
      incoming.oncancel = null;
      copy.remove();
      outgoing.cancel();
      incoming.cancel();
    };
    outgoing.onfinish = this.stop;
    incoming.oncancel = this.stop;
  }

  componentWillUnmount() {
    this.stop?.();
  }

  render() {
    const { place, children } = this.props;
    const layout = place ? styles.page : styles.passthrough;
    return (
      <div {...stylex.props(layout, place && styles.stage)}>
        <div ref={this.list} {...stylex.props(layout)}>
          {children}
        </div>
      </div>
    );
  }
}
