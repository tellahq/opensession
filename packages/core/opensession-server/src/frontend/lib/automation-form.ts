import * as stylex from "@stylexjs/stylex";
import { color, media, space, text, weight } from "../ui/tokens.stylex";

/** The automation form's shared parts: the create/edit form and the data
 *  flow editor inside it. */
export const automationFormStyles = stylex.create({
  /** A field: its label over the control. */
  fieldLabel: {
    display: "flex",
    flex: 1,
    flexDirection: "column",
    gap: space.s6,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.dim,
  },
  /** A field that takes a whole wrapped row on a desktop. */
  fieldLabelFullRow: {
    width: { default: null, [media.desktop]: "100%" },
    flex: { default: 1, [media.desktop]: "none" },
  },
  /** Fields side by side, stacked on a phone. */
  formRow: {
    display: "flex",
    gap: space.s14,
    flexDirection: { default: null, [media.phone]: "column" },
  },
  formRowWrap: { flexWrap: { default: null, [media.desktop]: "wrap" } },
});

export function sandboxProviderLabel(id: string): string {
  if (id === "daytona") return "Daytona";
  if (id === "e2b") return "E2B";
  if (id === "box") return "Boat";
  if (id === "tart") return "Mac VM";
  if (id === "usecomputer") return "use.computer";
  if (id === "modal") return "Modal";
  if (id === "lambda-microvm") return "AWS Lambda MicroVM";
  return id;
}

export function uniqueFlowId(prefix: string, used: string[]): string {
  let candidate = prefix;
  let index = 2;
  while (used.includes(candidate)) candidate = `${prefix}-${index++}`;
  return candidate;
}
