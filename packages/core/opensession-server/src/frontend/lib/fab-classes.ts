/**
 * Where the two floating action buttons sit. Their look is Button's `fab`
 * size (a true circle, 44px on desktop, 56px on a phone, lifted a shadow
 * tier); these strings only place them.
 *
 * They are a pair, and the numbers only make sense read together: on a phone
 * the new-session + sits 12px from the right edge at 56px across, and the Desk
 * trigger sits one 12px gutter further in, which is why its phone `right` is
 * still spelled `calc(12px + 56px + 12px)` rather than the 80px it resolves
 * to. Both ride z-fab: above the content, below the action sheet and the
 * palettes.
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

/**
 * The ⌘J Desk trigger: Button `default` at `size="fab"`, a raised plate like
 * every other standing control, 44px on desktop and the + button's 56px twin
 * on a phone.
 *
 * On desktop, useDeskFabPosition supplies `left` and `bottom` while a composer
 * is visible. It keeps this corner position while there is room and moves the
 * trigger directly above the composer when the pane reaches the viewport edge.
 * The default declarations below cover pages without a composer and browsers
 * before the first measurement. Phones override them with the paired FAB
 * layout from the right edge.
 */
export const DESK_FAB =
  "fixed right-4 bottom-4 z-fab " +
  "phone:left-auto " +
  "phone:right-[calc(12px+56px+12px)] phone:bottom-[calc(18px+env(safe-area-inset-bottom,0px))]";
