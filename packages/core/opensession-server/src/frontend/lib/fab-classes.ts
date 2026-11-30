/**
 * Where the floating action button sits. Its look is Button's `fab` size (a
 * true circle, 56px on a phone, lifted a shadow tier); this string only places
 * it, on z-fab: above the content, below the action sheet and the palettes.
 */

/**
 * Phones only: the new-session + in the thumb corner of the root list.
 * App.tsx already gates it on `!mobileDetail`; `hidden` covers desktop, where
 * the sidebar's own + does the job. Its look is Button `primary` at
 * `size="fab"`; this is only where it sits.
 */
export const MOBILE_FAB =
  "hidden phone:fixed phone:right-3 phone:bottom-[calc(18px+env(safe-area-inset-bottom,0px))] " +
  "phone:z-fab phone:inline-flex";
