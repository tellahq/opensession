import * as stylex from "@stylexjs/stylex";
import { color, geometry } from "./tokens.stylex";

/**
 * A row of a `CardList` (ui/card, `data-card-list`): a hairline above every
 * row but the first. Each row draws its own; spread it first in the row's
 * `stylex.props`.
 */
export const cardListChild = stylex.create({
  rule: {
    borderTopWidth: {
      default: null,
      ":where([data-card-list] > * + *)": geometry.hairline,
    },
    borderTopStyle: {
      default: null,
      ":where([data-card-list] > * + *)": "solid",
    },
    borderTopColor: {
      default: null,
      ":where([data-card-list] > * + *)": color.line,
    },
  },
});
