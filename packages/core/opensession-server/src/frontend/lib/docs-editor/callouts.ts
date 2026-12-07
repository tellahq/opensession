const LABELS = new Map([
  ["note", "Note"],
  ["tip", "Tip"],
  ["important", "Important"],
  ["warning", "Warning"],
  ["caution", "Caution"],
]);

export function calloutKindLabel(kind: string): string {
  return LABELS.get(kind) ?? kind.charAt(0).toUpperCase() + kind.slice(1);
}
