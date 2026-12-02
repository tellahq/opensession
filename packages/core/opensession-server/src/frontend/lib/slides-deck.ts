/**
 * The DOM half of a slides block: one slide at a time in a 16:9 well, with
 * arrows, dots, a counter, the keyboard and a swipe. Each slide is the
 * app's own markdown (renderMarkdown) in the context the surrounding body
 * was rendered with, so a PR number or a session asset links the same way
 * inside the deck as outside it; rendered once up front. A nested fence
 * inside a slide stays a plain code block, since the body's upgrade pass
 * has already run by the time the deck exists.
 *
 * Built as DOM rather than JSX for the reason every block is: the body it
 * sits in is an innerHTML string. Listeners live on the deck's own nodes
 * and go with them.
 */

import {
  chevronLeftIconMarkup,
  chevronRightIconMarkup,
  expandIconMarkup,
} from "../components/icons";
import * as stylex from "@stylexjs/stylex";
import { classString } from "../ui/sx";
import {
  color,
  corner,
  focus,
  font,
  motion,
  radius,
  space,
  stroke,
} from "../ui/tokens.stylex";
import { openBlockExpand } from "./block-expand";
import { richBlock, slidesMarker } from "./blocks.stylex";
import { type MarkdownContext, renderMarkdown } from "./markdown";
import { MARKDOWN, mediaStyles } from "./markdown-classes";

/** A short settle rather than a slide: the global reduced-motion rule
 *  (base-theme.css) takes it to nothing. */
const slideIn = stylex.keyframes({
  from: { opacity: 0 },
  to: { opacity: 1 },
});

/**
 * One slide at a time in a 16:9 well on the diagram canvas, a nav row under
 * it, and the same expand control a chart carries. A slide's own headings
 * are marked's, sized for the deck in styles/blocks.css.
 */
const styles = stylex.create({
  wrap: {
    position: "relative",
    marginTop: space.s2,
    marginInline: 0,
    marginBottom: space.s8,
  },
  deck: {
    overflow: "hidden",
    backgroundColor: richBlock.diagramCanvas,
    borderWidth: stroke.hairline,
    borderStyle: "solid",
    borderColor: color.line,
    borderRadius: richBlock.wellRadius,
    ["cornerShape"]: corner.squircle,
    outline: { default: "none", ":focus-visible": richBlock.focusAccent },
    outlineOffset: { default: null, ":focus-visible": focus.offset },
  },
  stage: {
    position: "relative",
    aspectRatio: "16 / 9",
    overflow: "auto",
    overscrollBehavior: "contain",
    // Expanded (components/BlockExpandDialog.tsx): the deck takes the
    // dialog's width and stops short of its height, so the nav row stays in
    // view.
    maxHeight: {
      default: null,
      [stylex.when.ancestor(":is([data-expanded])", slidesMarker)]:
        richBlock.slidesExpandedMax,
    },
  },
  slide: {
    display: { default: "none", ":is([data-current])": "block" },
    boxSizing: "border-box",
    minHeight: "100%",
    paddingTop: { default: space.s24, [richBlock.coarse]: space.s20 },
    paddingRight: {
      default: richBlock.slidePadEnd,
      [richBlock.coarse]: space.s40,
    },
    paddingBottom: { default: space.s24, [richBlock.coarse]: space.s20 },
    paddingLeft: {
      default: richBlock.slidePadStart,
      [richBlock.coarse]: space.s20,
    },
    animationName: { default: null, ":is([data-current])": slideIn },
    animationDuration: {
      default: null,
      ":is([data-current])": motion.standard,
    },
    animationTimingFunction: {
      default: null,
      ":is([data-current])": motion.ease,
    },
    animationFillMode: { default: null, ":is([data-current])": "both" },
  },
  nav: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    paddingBlock: space.s6,
    paddingInline: space.s8,
    borderTopWidth: stroke.hairline,
    borderTopStyle: "solid",
    borderTopColor: color.line,
  },
  arrow: {
    display: "grid",
    placeItems: "center",
    width: {
      default: richBlock.control28,
      [richBlock.coarse]: richBlock.touch44,
    },
    height: {
      default: richBlock.control28,
      [richBlock.coarse]: richBlock.touch44,
    },
    padding: 0,
    borderWidth: 0,
    borderStyle: "none",
    borderRadius: radius.capsule,
    backgroundColor: {
      default: "transparent",
      ":hover:not(:disabled)": color.hover,
    },
    color: { default: color.dim, ":hover:not(:disabled)": color.fg },
    cursor: { default: "pointer", ":disabled": "default" },
    opacity: { default: null, ":disabled": richBlock.slidesDisabled },
    outline: { default: null, ":focus-visible": richBlock.focusAccent },
    outlineOffset: { default: null, ":focus-visible": richBlock.focusOffset1 },
  },
  dots: {
    display: "flex",
    flex: "1",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: space.s6,
  },
  dot: {
    position: "relative",
    width: space.s6,
    height: space.s6,
    padding: 0,
    borderWidth: 0,
    borderStyle: "none",
    borderRadius: radius.capsule,
    backgroundColor: {
      default: color.dim,
      ':is([aria-current="true"])': color.fg,
    },
    opacity: { default: richBlock.faded40, ':is([aria-current="true"])': 1 },
    cursor: "pointer",
    outline: { default: null, ":focus-visible": richBlock.focusAccent },
    outlineOffset: { default: null, ":focus-visible": richBlock.focusOffset1 },
    // The dot stays small; the finger gets a square around it.
    "::before": {
      content: '""',
      position: "absolute",
      insetBlock: richBlock.dotBleedBlock,
      insetInline: richBlock.dotBleedInline,
    },
  },
  count: {
    fontSize: richBlock.text11,
    fontVariantNumeric: "tabular-nums",
    color: color.dim,
  },
});

/** The deck's hook: an expanded deck focuses it on open. */
const DECK_CLASS = "md-slides";
/** The slide's hook: styles/blocks.css sizes marked's headings under it. */
const SLIDE_CLASS = "md-slide";

/** How far a finger travels before it turns a page. */
const SWIPE_DISTANCE = 40;
/** Past this many slides the dots stop helping and only the counter shows. */
const MAX_DOTS = 16;

export interface SlidesDeck {
  el: HTMLElement;
  /** Show slide `index`, clamped. */
  go(index: number): void;
}

function button(className: string, label: string, html: string) {
  const el = document.createElement("button");
  el.type = "button";
  el.className = className;
  el.title = label;
  el.setAttribute("aria-label", label);
  el.innerHTML = html;
  return el;
}

export function buildSlidesDeck(
  slides: readonly string[],
  options: {
    index?: number;
    expandable: boolean;
    /** The context the deck's body was rendered with. */
    markdown?: MarkdownContext;
  },
): SlidesDeck {
  const count = slides.length;
  let index = Math.min(Math.max(options.index ?? 0, 0), count - 1);

  const wrap = document.createElement("div");
  wrap.className = classString(styles.wrap, slidesMarker);
  const deck = document.createElement("div");
  deck.className = `${DECK_CLASS} ${classString(styles.deck)}`;
  deck.tabIndex = 0;
  deck.setAttribute("role", "group");
  deck.setAttribute("aria-roledescription", "slide deck");
  deck.setAttribute("aria-label", `Slides, ${count} in total`);

  const stage = document.createElement("div");
  stage.className = classString(styles.stage);
  const panes = slides.map((slide, i) => {
    const pane = document.createElement("div");
    pane.className = `${SLIDE_CLASS} ${MARKDOWN} ${classString(styles.slide)}`;
    pane.setAttribute("role", "group");
    pane.setAttribute("aria-roledescription", "slide");
    pane.setAttribute("aria-label", `Slide ${i + 1} of ${count}`);
    pane.innerHTML = renderMarkdown(slide, options.markdown);
    stage.append(pane);
    return pane;
  });

  const nav = document.createElement("div");
  nav.className = classString(styles.nav);
  const prev = button(
    classString(styles.arrow),
    "Previous slide",
    chevronLeftIconMarkup(18),
  );
  const next = button(
    classString(styles.arrow),
    "Next slide",
    chevronRightIconMarkup(18),
  );
  const dots = document.createElement("div");
  dots.className = classString(styles.dots);
  const dotButtons =
    count <= MAX_DOTS
      ? slides.map((_, i) => {
          const dot = button(
            classString(styles.dot),
            `Go to slide ${i + 1}`,
            "",
          );
          dot.addEventListener("click", () => go(i));
          dots.append(dot);
          return dot;
        })
      : [];
  const counter = document.createElement("span");
  counter.className = classString(styles.count);
  counter.setAttribute("aria-live", "polite");
  nav.append(prev, dots, counter, next);
  deck.append(stage, nav);
  wrap.append(deck);

  function go(to: number) {
    index = Math.min(Math.max(to, 0), count - 1);
    panes.forEach((pane, i) => {
      if (i === index) pane.setAttribute("data-current", "");
      else pane.removeAttribute("data-current");
    });
    dotButtons.forEach((dot, i) =>
      dot.setAttribute("aria-current", i === index ? "true" : "false"),
    );
    counter.textContent = `${index + 1} / ${count}`;
    prev.disabled = index === 0;
    next.disabled = index === count - 1;
    stage.scrollTop = 0;
  }
  prev.addEventListener("click", () => go(index - 1));
  next.addEventListener("click", () => go(index + 1));

  deck.addEventListener("keydown", (e) => {
    if (e.target instanceof HTMLElement && e.target.closest("input, textarea"))
      return;
    if (e.key === "ArrowLeft") go(index - 1);
    else if (e.key === "ArrowRight") go(index + 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(count - 1);
    else return;
    e.preventDefault();
  });

  // A horizontal swipe on the stage turns the page; a mostly vertical one is
  // the reader scrolling a tall slide and is left alone.
  let touchStart: { x: number; y: number } | null = null;
  stage.addEventListener(
    "touchstart",
    (e) => {
      const t = e.touches[0];
      touchStart = t ? { x: t.clientX, y: t.clientY } : null;
    },
    { passive: true },
  );
  stage.addEventListener(
    "touchend",
    (e) => {
      const t = e.changedTouches[0];
      if (!touchStart || !t) return;
      const dx = t.clientX - touchStart.x;
      const dy = t.clientY - touchStart.y;
      touchStart = null;
      if (Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dx) < Math.abs(dy)) return;
      go(dx < 0 ? index + 1 : index - 1);
    },
    { passive: true },
  );

  if (options.expandable) {
    // The picture's expand puck (markdown-classes.ts), at a diagram's inset.
    const expand = button(
      `md-diagram-expand ${classString(mediaStyles.expand, mediaStyles.expandDiagram)}`,
      "Expand slides",
      expandIconMarkup(),
    );
    expand.addEventListener("click", () => {
      openBlockExpand({
        title: "Slides",
        mount(host) {
          const large = buildSlidesDeck(slides, {
            index,
            expandable: false,
            markdown: options.markdown,
          });
          large.el.dataset.expanded = "";
          host.append(large.el);
          large.el.querySelector<HTMLElement>(`.${DECK_CLASS}`)?.focus();
          return () => large.el.remove();
        },
      });
    });
    wrap.append(expand);
  }

  go(index);
  return { el: wrap, go };
}
