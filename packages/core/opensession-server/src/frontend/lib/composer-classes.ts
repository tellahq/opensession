/**
 * The composer box, the one part of the composer family still written as
 * Tailwind strings. Everything else moved to StyleX: the field, toolbar and
 * menu placement (ui/composer-styles), the flaps (ui/composer-flap), the
 * send disc (ui/send-disc) and the file chips (ui/file-chip).
 *
 * The box stays here for now because three surfaces (the session composer,
 * the Plain reply panel and the new-session card) compose it through `cn()`
 * with Tailwind-only extras: `before:` note washes, `[&>*]` stacking and the
 * card's own radius. Its desktop edge is the `smooth-shadow-ring-soft`
 * utility, and Motion animates its radius between the two shapes below.
 * Every class is spelled out in full: Tailwind scans source as text.
 */

/* ── The composer box ──────────────────────────────────────────────
   `.composer` stays on the markup as a hook: legacy.css still reaches through
   it into controls this family does not own (`.composer.composer-min
   .palette-icon-btn`, whose ::before wash is styled from the stylesheet). The
   declarations below are what that rule used to paint. */
export const composerBox =
  "relative border border-composer-line bg-[var(--composer-surface)] shadow-composer transition-[border-color,box-shadow] " +
  "desktop:border-transparent desktop:[--smooth-ring-color:var(--composer-border)] desktop:smooth-shadow-ring-soft";

/** Resting/expanded box. `--composer-inset-left` is read by the "+" menu to
 *  line its left edge up with the composer's outer edge rather than the
 *  button's, so it travels with the padding it describes. */
export const composerBoxExpanded =
  "rounded-composer px-3.5 pt-3.5 pb-2.5 [--composer-inset-left:15px] phone:px-3 phone:pt-2.5 phone:[--composer-inset-left:13px]";

/** Phone resting pill: one row, even 4px inset, held well clear of the screen
 *  edges. The inset is wider than the expanded box's on purpose: at rest the
 *  composer is a short capsule floating over the transcript, and running it
 *  edge to edge made it read as a bar rather than a pill. The internal padding
 *  stays at 4px, so the pill gets smaller through width, not tighter spacing.
 *  Matches the native iOS composer, which steps its resting pill in by the
 *  same 8pt on each side.
 *
 *  Motion animates the radius between this and the expanded box; the class is
 *  here so a first paint (and any non-animated host) lands on the same shape.
 *
 *  `rounded-capsule` rather than `rounded-full`, and the difference is not
 *  cosmetic: base.css grants `corner-shape: squircle` to
 *  `[class*="rounded-"]:not([class*="rounded-full"])`, so `rounded-full` is
 *  precisely the one spelling that opts OUT of the squircle. The pill is a
 *  squircle — `.composer` used to say so with `corner-shape: var(--cs)` — and
 *  `rounded-full` silently flattened it to a plain capsule. Same radius either
 *  way; only the corner curve differs. At phone width base-platform.css
 *  overrides that curve to `round`, while keeping this same capsule
 *  geometry, so the resting pill has the round ends of an iOS field. */
export const composerBoxMinimized =
  "mx-3.5 flex items-center gap-1 rounded-capsule p-1 [--composer-inset-left:5px]";
