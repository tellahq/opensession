/**
 * Shared Tailwind class maps for the composer family (the `composer-*` block
 * that used to live in styles/legacy.css).
 *
 * Two rules shaped how these are written, and breaking either one fails
 * silently — no build error, just the wrong pixels:
 *
 * 1. **Every class is spelled out in full, literal text.** Tailwind scans
 *    source as text, so an interpolated class (`` `text-${tone}` ``) or one
 *    assembled from a constant is never generated. Add a variant by adding a
 *    literal entry here, never by building the string.
 * 2. **A base string carries geometry only; colour lives in the variant.** Two
 *    competing colour utilities on one element do not compose — the browser
 *    takes whichever Tailwind happened to emit last, not the one written last.
 *    Same for any pair that sets the same property (which is why the card's
 *    right padding is separate from the card itself: the composer needs room
 *    for a remove button, a transcript chip does not).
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
  "rounded-composer px-3.5 pt-3.5 pb-2.5 [--composer-inset-left:15px] phone:px-3 phone:pt-2.5 phone:pb-[9px] phone:[--composer-inset-left:13px]";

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
 *  way; only the corner curve differs. Installed phone PWAs override that
 *  curve to `round` in base.css, while keeping this same capsule geometry. */
export const composerBoxMinimized =
  "mx-3.5 flex items-center gap-1 rounded-capsule p-1 [--composer-inset-left:5px]";

/* ── The toolbar row ──────────────────────────────────────────────
   The row under the draft: "+", the mode marker, a spacer, the model pill,
   the mic and the send disc.

   The stylesheet pinned every DIRECT child at `flex-shrink: 0` from here, so
   that when the row ran out of room the model/effort pill gave way (its label
   ellipsizes) and never the icon buttons or the send button, which would
   otherwise be pushed past the composer's edge on phones. That is now written
   on the children themselves rather than as `[&>*]:shrink-0`: a descendant
   utility and a child's own `shrink` are the same specificity, so the pill's
   opt-back-in would have depended on the compiled sheet's order. */
/** The one flexible item in the row, and the wrapper it has to be granted to:
 *  the model pill sits inside a Motion layout box, and pinning the shrink on
 *  the pill itself left the WRAPPER rigid — the row stayed wider than the
 *  composer and pushed the send button off its right edge on phones. It
 *  follows the "+" in source order, on every width. */
export const composerToolbarSelect = "inline-flex min-w-0 shrink";
/** The pill's toolbar-only metrics: it may shrink to a 34px stub here (the
 *  new-session footer lets it go to 0 instead), and phones tighten its
 *  padding. No width cap: the toolbar pins every other child at
 *  flex-shrink 0, so the pill already gives way exactly when the row would
 *  otherwise clip the send. A fixed cap on top of that truncated the model
 *  name while the row still had room to spare. */
export const composerToolbarPill =
  "shrink min-w-[34px] max-w-none phone:px-[9px]";

/* ── Flap edges ───────────────────────────────────────────────────
   Shared by both flaps that tuck under the composer (the queue flap below and
   the run-status flap in components/ComposerAgents.tsx). */
/** The hairline a flap draws, matched to the edge the composer actually paints.
 *
 *  The composer carries the border token at 35% strength: through a smooth
 *  ring on desktop and a solid hairline on phone. Drawing the flap at full
 *  strength made the panel behind it about three times darker than the input
 *  in front. Use the same mix everywhere so the two layers keep one edge. */
export const composerFlapBorder = "pwa-composer-edge border-composer-line";

/* ── The queue flap ───────────────────────────────────────────────
   The flaps under the composer use `composerFlap` from ui/composer-flap.
   This string copy of it remains for the usage bar until that file moves. */
export const composerQueue =
  "relative -mb-3.5 flex flex-col gap-2 rounded-t-composer border-x border-t " +
  composerFlapBorder +
  " bg-[var(--composer-flap-surface)] px-3.5 pt-2.5 pb-6";
