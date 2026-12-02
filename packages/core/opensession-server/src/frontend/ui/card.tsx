import * as React from "react";
import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import { sx } from "./sx";
import { color, corner, glassCard, radius, space } from "./tokens.stylex";

type CardElement = "article" | "div" | "section" | "ul";

type Length = string | number | null;

/** What a caller may set on a card: where it sits, its inner padding and how
 *  it lays out its own children. Its look (fill, corner, edge) is the card's;
 *  a different fill is `surface`. */
export type CardStyles = StyleXStyles<{
  margin?: Length;
  marginBlock?: Length;
  marginInline?: Length;
  marginTop?: Length;
  marginBottom?: Length;
  marginInlineStart?: Length;
  marginInlineEnd?: Length;
  flex?: Length;
  flexGrow?: Length;
  flexShrink?: Length;
  flexBasis?: Length;
  alignSelf?: string | null;
  justifySelf?: string | null;
  order?: Length;
  gridArea?: string | null;
  gridColumn?: string | null;
  gridRow?: string | null;
  width?: Length;
  maxWidth?: Length;
  minWidth?: Length;
  height?: Length;
  minHeight?: Length;
  padding?: Length;
  paddingBlock?: Length;
  paddingInline?: Length;
  paddingTop?: Length;
  paddingBottom?: Length;
  paddingInlineStart?: Length;
  paddingInlineEnd?: Length;
  display?: string | null;
  flexDirection?: string | null;
  flexWrap?: string | null;
  gap?: Length;
  rowGap?: Length;
  columnGap?: Length;
  alignItems?: string | null;
  justifyContent?: string | null;
  gridTemplateColumns?: string | null;
  overflow?: string | null;
  position?: string | null;
}>;

type CardProps = React.HTMLAttributes<HTMLElement> & {
  as?: CardElement;
  /** `raised`: the raised fill, for a dashboard of tiles on a panel.
   *  `dashboard`: the same, and under Glass the composer's material (a
   *  translucent paper with a sheen and a lit rim), so a dashboard's numbers
   *  sit in the same glass as the input that asks about them. */
  surface?: "panel" | "raised" | "dashboard";
  /** Placement, padding and the card's own layout; merged last. */
  xstyle?: CardStyles;
};

const styles = stylex.create({
  // No border, and the card step of the radius scale. A block sitting on its
  // own fill is already separated from the page, and a hairline round it adds
  // a second edge that makes a page of cards read as a form. That is the house
  // rule (see src/frontend/AGENTS.md), and both surfaces that had grown their
  // own card optics (settings' `settingsSurface`, the analytics tiles) were
  // open-coding `border-0` to get back to it. `settingsSurface` has since
  // bought an edge back by giving up fill: it paints a plate lighter than a
  // fill alone can hold and adds `border` at the call site. That is the
  // documented carve-out and it belongs there, not here. This primitive stays
  // borderless.
  card: {
    borderRadius: radius.xl,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
  },
  // `as="ul"` is one of the shapes this primitive offers, and the browser's
  // own list styling doesn't know that: a card rendered as a list arrives
  // with 40px of marker indent and 14px of vertical margin, so its rows sit
  // visibly inboard of every other card on the page. base.css's preflight is
  // hand-rolled and deliberately leaves lists alone, so the reset belongs
  // with the shape that needs it.
  list: { margin: space.s0, listStyle: "none", paddingInlineStart: space.s0 },
  clip: { overflow: "hidden" },
  raised: { backgroundColor: color.raised },
  dashboard: {
    "--viz-card-fill": {
      default: null,
      ":is(html[data-material=glass] *)": glassCard.fill,
    },
    backgroundColor: {
      default: color.raised,
      ":is(html[data-material=glass] *)": glassCard.paper,
    },
    backgroundImage: {
      default: null,
      ":is(html[data-material=glass] *)": glassCard.sheen,
    },
    boxShadow: {
      default: null,
      ":is(html[data-material=glass] *)": glassCard.shadow,
    },
  },
});

function cardProps(
  {
    as: Component = "div",
    surface = "panel",
    className,
    style,
    xstyle,
    ...props
  }: CardProps,
  extra?: StyleXStyles,
) {
  return React.createElement(Component, {
    ...props,
    ...sx(
      [
        styles.card,
        surface === "raised" && styles.raised,
        surface === "dashboard" && styles.dashboard,
        Component === "ul" && styles.list,
        extra,
        xstyle,
      ],
      className,
      style,
    ),
  });
}

export function Card(props: CardProps): React.ReactElement {
  return cardProps(props);
}

/**
 * A card of rows with a hairline between each. The divider is drawn on the
 * caller's own children, which StyleX cannot reach (it only styles elements
 * it renders), so base-global.css draws it off `data-card-list`.
 */
export function CardList(props: CardProps): React.ReactElement {
  return cardProps({ ...props, ...{ "data-card-list": "" } }, styles.clip);
}
