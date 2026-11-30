export type WalkthroughMediaLabel = "before" | "after" | "demo";

export const WALKTHROUGH_LABEL_TEXT: Record<WalkthroughMediaLabel, string> = {
  before: "Before",
  after: "After",
  demo: "Demo",
};

export const WALKTHROUGH_LABEL_CLASS =
  "rounded-capsule border border-line bg-panel px-2 py-px text-meta font-semibold leading-4 smooth-shadow-xs";

export const WALKTHROUGH_LABEL_TONE: Record<WalkthroughMediaLabel, string> = {
  before:
    "text-red [background-image:linear-gradient(var(--red-soft),var(--red-soft))]",
  after:
    "text-green [background-image:linear-gradient(var(--green-soft),var(--green-soft))]",
  demo: "text-blue [background-image:linear-gradient(var(--blue-soft),var(--blue-soft))]",
};
