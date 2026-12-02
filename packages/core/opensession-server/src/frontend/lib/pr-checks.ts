import * as stylex from "@stylexjs/stylex";
import { color } from "../ui/tokens.stylex";
import { classString } from "../ui/sx";
import type { PrCheck } from "./types";

export type CheckVisual =
  | "success"
  | "failure"
  | "pending"
  | "skipped"
  | "neutral";

export type CheckStatusMeta = {
  kind: CheckVisual;
  label: string;
};

export function checkStatusMeta(check: PrCheck): CheckStatusMeta {
  const running = check.status !== "COMPLETED" && check.status !== "";
  if (
    running ||
    check.conclusion === "PENDING" ||
    check.conclusion === "EXPECTED"
  )
    return { kind: "pending", label: running ? "Running" : "Queued" };
  switch (check.conclusion) {
    case "SUCCESS":
      return { kind: "success", label: "Succeeded" };
    case "FAILURE":
      return { kind: "failure", label: "Failed" };
    case "TIMED_OUT":
      return { kind: "failure", label: "Timed out" };
    case "ERROR":
      return { kind: "failure", label: "Error" };
    case "ACTION_REQUIRED":
      return { kind: "failure", label: "Action required" };
    case "CANCELLED":
      return { kind: "neutral", label: "Cancelled" };
    case "SKIPPED":
      return { kind: "skipped", label: "Skipped" };
    case "NEUTRAL":
      return { kind: "neutral", label: "Neutral" };
    default:
      return { kind: "neutral", label: check.conclusion || "Pending" };
  }
}

const checkTone = stylex.create({
  success: { color: color.green },
  failure: { color: color.red },
  pending: { color: color.yellow },
  neutral: { color: color.dim },
});

/** A check's ink, for `stylex.props`. */
export function checkToneStyle(kind: CheckVisual) {
  switch (kind) {
    case "success":
      return checkTone.success;
    case "failure":
      return checkTone.failure;
    case "pending":
      return checkTone.pending;
    default:
      return checkTone.neutral;
  }
}

/** The same ink as a class string, for a caller that still composes them. */
export function checkToneClass(kind: CheckVisual): string {
  return classString(checkToneStyle(kind));
}
