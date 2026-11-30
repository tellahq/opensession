import type * as React from "react";
import { composer } from "./composer-styles";
import { sx } from "./sx";

/**
 * The composer's draft field: a borderless textarea that grows with the
 * draft up to the composer's cap. The session composer and the Plain reply
 * box both write into one, so the type, leading and padding that keep the
 * code and completion mirrors glyph-identical live here, not at each site.
 * `minimized` is the phone's resting pill, one row in a 4px-inset box.
 */
export function ComposerField({
  className,
  minimized = false,
  ...props
}: React.ComponentProps<"textarea"> & { minimized?: boolean }) {
  return (
    <textarea
      {...props}
      {...sx([composer.field, minimized && composer.fieldMinimized], className)}
    />
  );
}
