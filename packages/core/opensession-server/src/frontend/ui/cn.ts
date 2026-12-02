import { clsx, type ClassValue } from "clsx";

/**
 * Joins class names, dropping the falsy ones: `cn("a", on && "b", className)`.
 * Styling is StyleX; what passes through here is StyleX class strings and
 * plain hook names, which never conflict, so nothing is merged away.
 */
export function cn(...inputs: ClassValue[]): string {
  return clsx(inputs);
}
