# Design system

The web UI is moving from Tailwind utilities on every element to
[StyleX](https://stylexjs.com/) primitives with closed scales. This file is
the reasoning and the plan. The values themselves live in
`packages/core/opensession-server/src/frontend/ui/tokens.stylex.ts`, and the
rules for writing UI are in `packages/core/opensession-server/src/frontend/AGENTS.md`.

## Why

The colour tokens were never the problem: the audit has counted zero stock
palette colours and zero stock shadows for months. The drift is in sizes and
in who decides them. When the migration started, the frontend had:

| Signal                                                     |        Count |
| ---------------------------------------------------------- | -----------: |
| One-off pixel values (`h-[31px]`, `px-[9px]`, `gap-[7px]`) |          768 |
| Distinct heights / horizontal paddings / opacities         | 39 / 30 / 15 |
| Exported per-feature class strings in `lib/*-classes.ts`   |          487 |
| Raw `<button>` outside `ui/`                               |          303 |
| Visual utilities passed to `<Button className>`            |          581 |
| Cross-component selectors (`[.x_&]:`, `[&_...]:`)          |          313 |

Any caller can restyle any primitive, so each feature became its own small
design system, and new UI (human or generated) copies the nearest example with
its odd values. A rule in a document does not stop that. A type does.

## Shape

1. **Tokens** (`ui/tokens.stylex.ts`). The only place a length, a colour, a
   radius, a type size or a duration is written. Every scale is closed.
   Icon sizes are the same idea as a type: `IconSize` and `DenseIconSize` in
   `components/icons.tsx`, so `size={17}` is a compile error rather than a
   number the icon silently clamps.
   Line height and tracking are closed on both sides: StyleX's `leading`
   and `tracking`, and the same names as Tailwind theme values
   (`leading-title`, `leading-body`, `tracking-tight`, `tracking-title`). A
   line box that must equal its control's height takes a spacing step
   (`leading-6.5`); `ui-audit`'s `arbitrary-leading` counts the rest.
   Stacking order is one list of named layers, bottom to top, in
   base-theme.css (`--layer-*`): Tailwind reads them as `z-<name>`
   (`z-sticky`, `z-chrome`, `z-modal`) and StyleX as `layer.<name>`. Inside a
   component's own stacking context, siblings take small integers (`-z-1` to
   `z-9`). `off-scale-z` counts any other z-index of 10 or more.
   Motion is named the same way: `duration-micro/standard/long`,
   `ease-standard`, `scale-press` (a control), `scale-press-plate` (a card)
   and `scale-grow` (a small mark's hover), the desk's `duration-pop` and
   `scale-pop`, and named animations (`animate-live`, `animate-waiting`,
   ...) in tailwind.css, matching StyleX's `motion`. Every press is
   `scale-press`, and every spinner is `animate-spin`, one turn a second,
   reduced motion included. `off-scale-motion` counts
   arbitrary or numbered durations, easings, scales and animations.
   Radius is the `--rf` scale (`rounded-xs` to `rounded-2xl`, `control`,
   `popup`) plus named shapes: `rounded-capsule` (a squircled pill),
   `rounded-composer`, `rounded-sheet`, the new layout's round, unscaled
   `rounded-tab`, and `rounded-pane`, the workspace panel's corner
   (`--pane-r`, the 2xl step, matched to the macOS window's). Tailwind emits a theme value such as
   `--radius-popup` as a custom property only when some source references
   it, so an inline style or a stylesheet writes `calc(<step>px * var(--rf))`
   rather than depending on that.
   `off-scale-radius` counts raw lengths and steps off the scale.
   A translucent hue is an opacity step, not a hand-written `color-mix`:
   `bg-<hue>/6`, `/10` (soft), `/16`, `/22` (edge), `/34` (strong) and
   `/40` (a tinted line). A tone chip that has to stay solid takes
   `bg-tone-<hue>` and deepens with `bg-tone-hover`; a solid hue plate's
   edge is `border-<hue>-deep`. A theme color is written by name
   (`bg-red`, not `bg-[var(--red)]`). Shadows are the smooth-shadow tiers
   or a named one: `shadow-halo-<tone>` (a dot's or a focused field's 3px
   ring), `shadow-glow-blue`, `shadow-avatar`, `shadow-composer` and
   `shadow-header-control`, mirrored as `shadow.*` and `color.tone*` in
   StyleX. `off-scale-tint` and `arbitrary-shadow` count the rest.
   Column widths are named measures, the same in both systems:
   `max-w-page-narrow` (760, a conversation or a PR), `max-w-page` (860),
   `max-w-page-wide` (920, a feed or a list), `max-w-settings` (720) and
   `max-w-card` (560, a lone card in a column), with StyleX
   `geometry.page*` and `geometry.card`. An inline status dot is
   `size-dot-inline`. `arbitrary-size` counts every other raw length on a
   size, width or height utility.
   Spacing is StyleX's `space` scale, in Tailwind steps 0 to 12 (0 to
   48px, 2px apart up to 16, then 20, 24, 32, 40, 48) plus `px` for a
   hairline. `off-scale-spacing` counts arbitrary pixel spacing and steps
   off the scale; the odd values left (3, 5, 7, 9, 11px) are mostly
   border-compensated or optical insets, folded component by component as
   each area moves to StyleX, with a parity check per component.
   Keyboard focus is one ring, 2px of accent ink: `focus-ring` draws it
   2px outside the box, and `focus-ring-inset` draws the same ring inside,
   for a row whose rounded list clips anything outside it. In StyleX the
   same pair is `focus.ring` with `focus.offset` or `focus.insetOffset`
   (`focusStyles.ring` / `ringInset`; `ListRow` takes the inset one). A
   control that sets neither still gets the outer ring from a zero-weight
   default in `base-global.css`; what remains to check in a Tab walk is a
   ring its container clips, which wants the inset form.
2. **Primitives** (`ui/*.tsx`). Authored in StyleX against the tokens. Each
   one owns its look completely and exposes `variant` / `size` for the
   choices the system has made, plus an `xstyle` prop whose type only accepts
   placement (margin, flex, grid, width). A caller cannot change a primitive's
   height, padding, colour or corner, and `bun run typecheck` says so.
3. **Features** (`components/`). Compose primitives and lay them out. No
   visual styling of their own; a surface that needs a look the system lacks
   adds a variant to the primitive, once, for everyone.

StyleX is a good fit for that shape: styles are typed objects (so a token is
an import, not a string that may not exist), there are no descendant
selectors (so one component cannot restyle another from outside), the last
style passed wins deterministically (no tailwind-merge rules to remember), and
the compiler emits one atomic class per declaration, so the sheet stops
growing with the number of screens.

## Decisions

| Scale          | Values                                                                             | Notes                                                                                  |
| -------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Control height | 26 / 32 / 36, touch 44                                                             | `controlHeight.sm/md/lg/touch`. Nothing in between; every Button is 44 at phone width. |
| Spacing        | 0, 2, 4, 6, 8, 10, 12, 14, 16, 20, 24, 32, 40, 48                                  | `space.s<px>`. A 2px step to 16, then 4, then 8. No odd values.                        |
| Radius         | 2, 4, 7, 12 (control), 14, 16 (popup), 18, 22, pill                                | Nothing past 22. Each `calc(<n>px * var(--rf))`, so squircle browsers get 1.35x.       |
| Type           | meta 11, label 13, item title 14, body 15, dialog 17, section 19, page 24, stat 28 | Roles, not sizes. Each promotes one rung on phone.                                     |
| Weight         | regular 400, medium 500, title (500 dark / 600 light)                              | Semibold and bold are for prose, not chrome.                                           |
| Opacity        | disabled 0.4, muted glyph 0.6, glyph on a tone 0.8                                 | Named by meaning.                                                                      |
| Focus          | 2px accent-ink ring, 2px offset                                                    | One treatment for every control.                                                       |
| Motion         | `var(--ease)`, `var(--dur-micro)`, press scale 0.96                                |                                                                                        |
| Breakpoint     | phone at 720px and below, desktop above                                            | `media.phone` / `media.desktop`.                                                       |

Colours and type are `defineConsts` aliases over the theme custom properties
in `styles/base-theme.css`, so light and dark (and any subtree that re-points a
property, like the side panel plate) keep working unchanged.

### Decided since the first port

1. **Phone touch height.** Every Button is 44px tall at phone width, and an
   icon-only one 44px square. The 124 call sites that patched
   `phone:min-h-11` / `phone:size-11` onto a Button no longer do.
2. **Label line height.** One `leading.label` for every Button size.
3. **Radius aliases.** `rounded` became `rounded-xs`, `rounded-row` became
   `rounded-control`, `rounded-panel` became `rounded-lg`, and the two
   surfaces on `rounded-section` / `rounded-3xl` (the first-run and sign-in
   cards) take `rounded-2xl`. The aliases are gone from the theme and
   `off-scale-radius` counts any that come back.
4. **Caret opacity.** The menu chevron takes the same 0.6 as every muted glyph.
5. **One of each, decided toward fewer variants (2026-11-28).**
   - Accent: light fills clear 4.5:1 under a 13px label (a test holds them
     there), and `--accent-ink` sits a step past the fill so accent text on
     `--accent-soft` clears it too. Tinted chips take `text-accent-ink`.
   - Light `--text-faint` is `#848484`. One popup glass at 88%.
   - A form's Cancel is `variant="ghost"`; only the confirmation alert keeps
     its large soft pair.
   - Menus: one floor (`geometry.popupMinWidth`), one wider step
     (`min-w-menu-wide`), 44px rows on a phone, shared separators.
   - An error under a control is `<InlineAlert appearance="plain">`;
     `hand-rolled-error` counts bare red paragraphs that hold one.
   - Page-level empty states carry their page's 22px icon; inline ones do
     not. Visible loading text ends in an ellipsis, aria-labels do not.
   - On a phone a settings row's control takes what the title leaves and
     wraps under it rather than truncating its value.
   - A small icon button is 26px (Button `size="sm"`), 44px on a phone.
   - On a phone `Modal.Content` is a bottom sheet. A confirmation
     (`role="alertdialog"`, `ui/confirm.tsx`) stays centered.
   - One page title: `PageTitle` and a Settings page title share
     `text.pageTitle` and `tracking.title`.
   - A page names itself once: its large title while that is on screen, the
     bar above once it has scrolled away (`hooks/useLargeTitle.ts`). Inside
     the phone Settings sheet the sheet's bar names it and `PageTitle`
     renders nothing, like `SettingsHeader`.
   - A count on an icon control is `<CountBadge>` (`ui/badge.tsx`): 16px,
     18px on a phone, 11px semibold, a 2px cutout ring. `tone="warning"`
     sits on yellow with `--on-yellow` ink (white in light, dark in dark).
   - Prose (`styles/base-markdown.css`) names its steps once in `--prose-*`
     variables that mirror the StyleX tokens. Chat headings run section,
     dialog, body; a document (`markdown-doc.css`) runs one step up: page,
     section, dialog, body. Every heading takes leading 1.25, tracking -0.02em
     at section size and up, -0.01em below. Code is 0.9em at 1.55.
   - `Modal.Description` carries the standard description style (13px,
     regular, relaxed, dim) by default; call sites pass no classes.
   - A menu row's words are `<MenuLabel>` and a submenu row ends in
     `<MenuSubmenuArrow />` (`ui/menu`): one line, truncating.
     `hand-rolled-menu-label` counts the bare `grow` spans left.
   - A menu is at most `geometry.menuMaxWidth` (320px, or the window less
     1rem) wide; pickers with two-line rows (models, new-session options)
     cap at 360. A trailing count on a row is `Menu.Shortcut`.
   - A control floating over content (Load all, Scroll to the bottom, the
     support rail, the pinned prompt) is `floatingPill` (`ui/floating-pill`):
     always an opaque lid with the popup ring, never glass.
   - A section names itself with `section.label` (`ui/section`): label
     size, medium, dim. Settings groups, side panel sections and the
     workspace summary's bands all use it; a count beside it is faint. A
     side panel section is `section.panelStack` > label + `section.panelPlate`.
   - A sidebar row, heading or tools row is `SidebarRowButton`,
     `SidebarHeaderButton` or `SidebarToolRow`
     (`components/sidebar/SidebarRowButton.tsx`): `ListRow variant="bare"`
     wearing its `lib/sidebar-classes` family, picked by options, so a
     popup trigger renders it (`render={<SidebarRowButton row={…} />}`)
     instead of styling itself. A row's right-click menu is a `Menu` with
     submenus, opened at the pointer.
   - A chevron that opens content below it in place is `IconChevronRight`,
     turned `rotate-90` when open, whether it leads or trails the label
     (`Disclosure`, a tool row, "Worked for", the summary's Changes). A
     chevron whose content opens above it (a composer flap, a notice's
     Learn more) points at that content. A menu trigger's caret points
     down and does not turn. Turning the glyph is the glyph's, not a
     Button restyle.
   - A picture you press (a thumbnail, a frame in a strip, a screenshot in
     a card) is `MediaButton` (`ui/media-button`): no plate of its own, the
     picture is the control, with the zoom cursor. A one-line
     `ListRow` centres its parts with `align="center"`. A row-shaped menu
     or popover trigger renders a row component (`render={<ListRow />}` or
     a feature's own row, like `WorkspaceSummaryRow`), never a className.
   - Marks laid on a picture (annotation pins, crop handles) take
     `shadow-on-media` / `drop-shadow-on-media`; the dim around a selected
     region is `shadow-scrim-surround`.

   - A glyph control nested inside another control (a tab's close, a
     chip's remove) is Button `size="xs"`: 20px, 26px on a phone, where its
     host cannot grow to 44. A label renamed in place (a tab, a header
     title) is `<Input size="inline">` / `<Textarea size="inline">`: the
     host's type, an accent hairline, no height of its own.
   - A pressable floating pill is `FloatingPillButton`
     (`ui/floating-pill-button`); a menu row in a popover that is not a
     Base UI menu is `PlainMenuItem` (`ui/menu`); the header title that
     opens the workspace card is `HeaderTitleButton`; a segment of the
     phone bar's grouped capsule is `TopBarSegment` (`ui/top-bar`).
   - A dialog's width is `Modal.Content`'s `width`, one closed scale on
     Tailwind's container steps: `sm` 24rem, `md` 28rem (the default), `lg`
     32rem, `xl` 36rem, `2xl` 42rem, `3xl` 48rem, `media` for a picture or
     a stream, `full` for a whole-screen phone palette. There is no width
     class. A count in a row's text (a conversation's unread) is
     `<CountBadge inline label=…>`; a figure you open inside a meta line
     (the phone session bar's cost) is Button `size="inline"`.
   - A session tab is `--container-tab` (200px) wide at most, and the new
     layout's session tabs are exactly that (`w-tab`). What a collapsed
     sidebar leaves over a pane's left edge is `pl-collapsed-nav`.
   - A floating action button is Button `size="fab"`: icon-only, a true
     circle, 44px on desktop and 56px on a phone, one shadow tier up. The
     new-session + is `primary`, the Desk trigger `default`; their
     placement stays in `lib/fab-classes`.
   - A control floating over a picture or a scrim (the lightbox's close,
     arrows and tools) is Button `variant="glass"`: frosted page colour,
     the standard hover wash laid over it, a firmer glass when lit.
   - A button inside a plate that does not shrink with it (a ghost in a
     glass pill) passes `press={false}` instead of cancelling the scale.
   - A tab that also closes is a caller's plate holding `TabSelect`
     (`ui/tabs`, the `role="tab"` half) and an `xs` close Button.
   - A full-screen layer that must stay non-modal (the lightbox beside a
     live composer) is `screenLayer.root` (`ui/screen-layer`); everything
     that takes the page over is `Modal` or `ResponsiveDialog`.

### Open decisions

1. **Type roles own their line height.** `text-label`, `text-meta` and the
   other roles set a size but no line height, so they inherit `normal`, while
   `text-xs` / `text-sm` / `text-base` (137 uses) carry Tailwind's stock
   leading. Folding the aliases into the roles needs the roles to decide a
   line height first, and that moves every row in the app by a pixel or two.

## Patterns

Most review notes on the web UI are not about one screen. "This empty state
is not good", "this loading state feels strange", "doesn't fit the rest of
the app": each names a pattern that some other screen draws differently.
Fixing the screen in front of you leaves the pattern free to drift again
somewhere else. This section is the reference for each recurring pattern:
the primitive that owns it, the rulings it has collected, and the audit
signal that keeps it from coming back. `.agents/skills/systemize/` is the
loop that turns a one-screen note into an entry here.

A ruling is one line: what was decided, in terms a later change can check.
Add it under its pattern with the date when a review settles a question,
and keep the newest wording when a later ruling replaces an older one.

### Page

- Owner: `PageLayout` / `PageSection` (`ui/page.tsx`), `PageHeader` /
  `PageTitle` / `PageDescription` (`ui/page-header.tsx`).
- A page's title row with no tabs beside it is the top of its panel, with
  the page's own controls in that row and a sentence of context below. No
  separate grey row of actions above the panel. (2026-12-01)
- A page names itself once: the large title while it is on screen, the bar
  above once it scrolls away (`hooks/useLargeTitle.ts`).
- A list page's top bar and the list under it share one axis; the scroller
  reserves its gutter on both edges.
- Open: every main page (Feed, Issues, Pull requests, Notifications, Tasks,
  Automations, Goals, Security, Reports) on one page shell. Only some use
  `PageLayout` today.

### Empty

- Owner: `EmptyState` (`ui/state.tsx`), picked by `placement`.
- A state that is the whole page or pane is `placement="page"`: the page's
  glyph on two fanned sheets, a quiet grey title, a faint line under it,
  resting just above the middle (`geometry.emptyPageTop`). (2026-12-01)
- Small is often better. A list, a card or a popover keeps the small block;
  the page picture is for a state that fills the page. When the big one
  would be louder than the content it stands in for, use the small one.
- When the empty state is the outcome (a change shipped, everything read),
  say the outcome in the state itself rather than adding a card under it.
- Guard: `state-restyle` counts a state that patches its own frame with a
  className. A missing frame is a new placement in `ui/state.tsx`.

### Loading

- Owner: `ListSkeleton` / `Skeleton` / `TranscriptSkeleton` for content on
  its way, `LoadingState` for work in progress, `Spinner` inside a control
  (`ui/state.tsx`, `ui/spinner.tsx`).
- When the shape of what is coming is known, show a skeleton in that shape,
  not a spinner and a label. (2026-12-01)
- Do not expose plumbing the person did not ask about. A new session shows
  its opening message at the top right away; workspace setup runs behind it
  and does not get its own screen or queue. (2026-12-01)
- Do not paint a background or chrome for a state the view is only passing
  through; show it once the view has settled.
- A running row shimmers its words; it does not trail a spinner that reads
  as a separate control.
- The spinner is the shared arc in the theme's ink, sized by placement.
- Guard: `content-loading-mark` counts a `LoadingState` labelled
  "Loading…" or with no label, where a skeleton would say what is coming.

### Window, panes and corners

- Owner: `--pane-r` / `rounded-pane`, the radius scale, `rounded-capsule`.
- Content inside the window follows the window's corner: an inner corner is
  the outer one less the gap, so the curves stay parallel. Every corner of
  one surface is the same continuous corner. (2026-12-01)
- A split pane lets the window's own background show through its gap; no
  pane paints a separate white or grey floor. (2026-12-01)
- Gaps around the workspace panel are one width on every side.
- Round glyph buttons stay round: a glass disc, a close bubble, a FAB is a
  true circle, never the squircle a rectangle gets. (2026-12-01)
- Pictures in the transcript and cards take the surface's corner, not a
  frame of their own.

### Sidebar and chrome

- Owner: `SidebarRowButton` / `SidebarHeaderButton` / `SidebarToolRow`
  (`components/sidebar/SidebarRowButton.tsx`), `section.label`
  (`ui/section`).
- Every sidebar uses the Sessions sidebar's label, title and row sizes.
  Another sidebar that differs is drift, not a variant. (2026-12-01)
- A sidebar or panel that opens beside the window's traffic lights clears
  them the way the Sessions sidebar does.
- Resizing a sidebar or panel keeps its edge under the pointer and never
  flickers or clips the content next to it.
- A row's own action is always shown; hover does not reveal it
  (`hover-reveal`).

### Popups and overlays

- Owner: `Modal`, `ResponsiveDialog`, `Popover`, `Menu`, `floatingPill`.
- A popover's filters (Unread, All, Done) are floating pills, like the
  rest of the app's view switches over content. (2026-12-01)
- A popover's rows follow the menu's look: avatars where a person is the
  subject, actions in the header.
- A dialog's close is the round grey glass bubble.

### Charts

- Owner: the chart kit in `components/viz/` (`BarChart`, `LineChart`,
  `MovementChart`, `StatTile`, `ChartCard`), drawn on Recharts, and the
  palette, axes and bar helpers in `lib/viz.ts`. A dashboard composes
  these; it does not draw its own bars or pick its own colours. A new kind
  of chart is a new component in the kit, on Recharts, not hand-drawn SVG
  in a page. (2026-12-01)
- Bars are bubbles: every bar, and every segment of a stacked bar, is its
  own capsule parted from the next by a small gap, and each day's bar
  stands in a faint full-height groove that lifts under the pointer.
  Fills are top-lit (lighter at the top, a touch deeper at the foot).
  Lines are monotone curves, never straight segments. (2026-12-01)
- Series colours come from the palette's slots, one even lightness per
  theme so no series shouts; slot 2 means good, 4 a warning and 8 bad.
  (2026-12-01)
- Charts on one page that share a time axis raise the same reading
  together (`sync`). A period still running is marked as such: a dashed
  tail on a line, a faded bar, "so far" in the readout. (2026-12-01)
- A chart of time zooms by dragging across it when the page owns a date
  range (`onZoom`). (2026-12-01)
- A Library page that can have a place of its own heads itself with
  `PinToSidebarButton` (Add to sidebar), which pins it to the minibar on
  desktop and the tools list on a phone. (2026-12-01)
- Guard: `chart-outside-kit` counts a Recharts import or the kit's scale
  and bar helpers outside `components/viz/` and `lib/viz.ts`.

### Fitting in

"Doesn't fit the rest" is a pattern question. Before restyling a surface:

1. Name the closest surface that already looks right, and copy its
   primitive, surface, title size and spacing rather than its classes.
2. Check the theme: the surface uses the theme's tokens and accent, so it
   changes with Glass, accents and light mode like its neighbours.
3. If the difference is real and shared, it is a variant of the primitive,
   recorded here.

## Migration

While both systems exist, the StyleX sheet sits between `base.css` and the
Tailwind utilities, all unlayered (see `stylexCss()` in
`src/server/stylex-transform.ts`). A primitive's StyleX classes beat the
element resets, and a caller's Tailwind class of equal specificity still wins
on source order, which is what tailwind-merge gave callers before. That is why
a primitive can be ported without touching its call sites, and why the port of
`Button` renders identically: every computed style of every button on nine
routes, at both widths and in both themes, matched the Tailwind version.

Ported so far: `Button`, `Badge`, `Card`, `Spinner`, `Switch`,
`Checkbox`, `Radio`, `Segmented`, both `Tabs` styles; the field family
(`Input`, `Textarea`, native `Select`, `Field`, and the select trigger, in
`ui/field-styles.ts`); the popup family (`Menu`, `ContextMenu`, `Select`,
`Combobox`, `Popover`, `Tooltip`, on `ui/popup-styles.ts`); the dialog
family (`Modal` in all three variants, `ResponsiveDialog` and the sheet
parts, `Confirm`, sharing `ui/dialog-styles.ts`); and the leaves
(`PulseDot`, `WorkingPill`, `ListRow`, the page layout and header,
`OverflowFadeText`, the collapsible panel, `Disclosure`,
`Fold`, `CopyCheck`, `DeviceCode`, `TextShimmer`, the setting rows,
`HoldToConfirmButton`'s fill, `DataGrid`); the settings primitives
(`ui/settings.tsx`: the header, group label, plate, rows, hint and form
parts); and the async states (`ui/state.tsx`: `EmptyState`, `LoadingState`,
`InlineAlert` and the skeletons, whose bars take a `width` and a `line`
rather than width utilities); `Toast`; `OverlayAction` (its preview spreads
`OVERLAY_ACTION_HOST`, a StyleX marker, instead of `group/overlay-action`);
the swipe decks' `SwipeCard` and `DeckDone`; `DateRangePicker`;
`ReactionChip`; and `SendButton` (`ui/send-button.tsx`), the accent send
disc every composer commits with (the session composer's own discs keep
their press wrapper and spread `sendDisc` directly). The
class-string helpers (`fieldClasses`,
`selectTriggerClasses`, `popupSurfaceClasses`, `collapsiblePanelClasses`,
`listRowClass`, `SETTING_ROW` and friends) now
return StyleX class names, so the raw controls that use them moved too.

Hooks the settings port replaced: the phone sheet tells a panel's header to
leave its h1 out through the `SettingsInSheet` context, not a
`.settings-sheet` ancestor selector; a host restyles the plates inside it by
`[data-settings-surface]`, not `.bg-settings-plate`; and Settings sets row and
form titles' leading by `[data-setting-title]`. The inset rule between a
card's rows and the control column's `[&>*]` cap stay utilities, because they
style the caller's children.

Every primitive in `ui/` is now StyleX. The last one, `top-bar.tsx`, moved
with the phone app header: its values live in `ui/app-header-styles.ts`, and
`lib/app-header-classes.ts` reads them as the class strings feature code
composes. The header's glass (`glassEffects`, `glassFill`, `capsule`) is
defined once there, so Back, the title pill, the grouped actions and the
session tab strip cannot drift apart. What stays utilities is what reaches
past the element: the floating bar's `::before` fade and its `.app:has(...)`
offsets, the archived search collapse under `body.kb-open`, and the
`[&_svg]` glyph sizes.

Feature areas follow the same pattern, one area at a time. The settings page
and the phone settings sheet live in `lib/settings-classes.ts`; the sidebar
pieces settings borrows (the density scale, the 22px rail and the gap after
it, the hover layer, the group gap) are `sidebarStyles` in
`lib/sidebar-classes.ts`, with their numbers in `sidebarScale`. The sidebar's
containers and group headings followed: a heading is `sidebarHeader({ kind,
sticky, nested, navigates, selected, inert })` and its chevron is
`sidebarChevron(collapsed)`, each one StyleX call, so a caption's tighter gap
beats the base's by argument order and the chevron reveals off
`sidebarHeaderMarker` rather than a Tailwind group. The stuck backing and
fade (pseudo-elements keyed on `data-stuck`) and the new layout's quieter
caption (a sibling reach) stay utilities. Rows work the same way: every
family (session, workspace, PR, feed, report, draft) is `sidebarRow({ layout,
swipe, selected, chips, standing })`, where `chips` is how much of the right
end the hover actions take. Its parts (`SIDEBAR_ROW_TITLE`, `sidebarRowChip`,
`sidebarRowActions`, `sidebarRowTime`, the ticker, snooze badge and facepile)
read the row's hover and its `data-selected` / `data-waiting` / `data-unread`
state through `sidebarRowMarker`. A component that merges a caller's chip
into its own look, like `KeepInSidebarMark`, takes the chip as `xstyle` and
applies both in one `stylex.props` call, because a StyleX class string handed
to a Tailwind `cn()` loses to the component's own utilities. A phone row's
swipe actions are `sidebarSwipeAction({ side, open, dragging })`, and a
session's state dot is the `StatusDot` primitive in `ui/status.tsx`: an
element that has to keep animating under reduced motion carries a
`data-pulse` attribute that base-theme.css hands its duration back to, since
a class string cannot carry `!important`. Band headings are
`sidebarBandHeading()` around `SIDEBAR_BAND_TOGGLE`, whose chevron
(`sidebarBandChevron({ collapsed, brighten })`) reveals off
`sidebarBandMarker`; the Workspaces row is `sidebarWorkspacesBand(...)`
with `sidebarWorkspacesTitle(...)` and `sidebarHeaderButton({ phone,
filter })`, and a feed band's filter is `sidebarBandAction(active)`, its
set-filter dot a StyleX `::after`. Each class
string constant is `classString(...)` from `ui/sx.ts`: pass every style one
element wears in one call, so two styles that set the same property are
settled by argument order, not stylesheet order. Hooks that CSS or tests read
(`settings-nav`, `settings-content`, `settings-content-tool`,
`settings-drag-handle`, `wco-chrome`, `settings-title`) stay plain class
names beside the StyleX ones.

Other shared pieces: `ui/sx.ts` (merges a primitive's StyleX props with a
caller's legacy `className`, and defines the `LayoutStyles` type every
`xstyle` uses), `ui/choice-styles.ts` (the box a Checkbox and a Radio share),
`ui/focus-styles.ts` (the `focus-ring` utility as a style), and
`ui/markers.stylex.ts` (named markers for `stylex.when.ancestor`, so a part
reacts to its own control's hover or state, not to any ancestor's). A
primitive that is a Button with a twist passes its extra look as Button's
`skin` (the overlay action's white plate, a month step's disabled state);
feature code never does, and `ui-audit`'s `button-skin` count holds that at 0.

Things to know when porting:

- base.css squircles any element whose class contains `rounded-`. StyleX
  classes don't match, so a rounded StyleX element sets
  `["cornerShape"]: corner.squircle` itself. The key is quoted because the
  lint bans "shape" in symbol names.
- Values that are measured off a native control, not picked from a scale
  (the macOS switch track and knob, the checkbox box), live in `geometry`.
- A primitive that sets `data-progress` keeps spinning under reduced motion,
  as `.animate-spin` did.
- StyleX emits a rule inside `@media (hover: hover)` after every plain
  pseudo-class or attribute state, whatever order the object lists them in.
  A hover that shares a property with `:focus`, `:disabled` or an open state
  must exclude that state (`":enabled:hover"`,
  `":not([data-popup-open]):not(:focus):hover"`), or it wins under the
  pointer.
- tailwind-merge only dropped a primitive's class when the caller's class had
  the same variant. Now every caller utility lands after the StyleX sheet, so
  a caller's unprefixed `gap-3.5` also beats the primitive's phone gap, and a
  class tailwind-merge used to drop (a mistaken `text-input-phone` taken for
  a colour, an `h-10` under a variant height) applies again. The parity
  sweep finds these; decide each one, do not paper over it.
- A style merged after another replaces each property it names at every
  width. A phone-only override written `{ default: null, [media.phone]: x }`
  therefore wipes the desktop value it lands on: restate the default
  (`{ default: color.sidebar, [media.phone]: color.transparent }`), or pass
  the override as a separate class string when the two agree at phone
  width. Two class strings that set one property differently at the same
  width are the opposite mistake: which wins is stylesheet order, so merge
  them in one `stylex.props` call (`headerTitlePill()`).
- Some utility names are also hooks: base.css makes `.text-supporting` text
  selectable, and Settings tightens the leading of `.text-item-title` and
  friends from an ancestor. A port that drops the utility keeps the hook
  (`SELECTABLE` in `ui/dialog-styles.ts`) or the value it was given.

The order of work:

1. **Primitives.** Port `ui/` one primitive at a time, each with a locked
   `xstyle` type and a computed-style parity check against `main`.
2. **Call sites.** Move each feature off `className` overrides onto variants
   and `xstyle`, area by area (sidebar, session viewer, composer, settings),
   deleting its `lib/*-classes.ts` constants as it goes.
3. **Tailwind out.** When the last utility is gone, switch StyleX to
   `useLayers: true`, drop the coexistence workarounds, and remove Tailwind.

### Porting a feature

Two scripts do the mechanical part:

- `bun scripts/tailwind-left.ts [path prefix]` counts the Tailwind utilities
  left, per area or per file (`--files`). The migration is done when it
  prints 0.
- `bun scripts/tw2sx.ts --file components/Foo.tsx` prints every class string
  in a file as a StyleX object spelled in tokens, from Tailwind's own
  compiler, so the values are the ones the app ships. `bun scripts/tw2sx.ts
"flex gap-2 phone:px-4"` does one string. What it cannot decide it lists
  as notes: a value with no token, a selector StyleX cannot express, a group
  variant. Those are the decisions left to make by hand.

The shape of a ported component:

- One `const styles = stylex.create({...})` per file, keys named for the
  part (`row`, `title`, `meta`), not the look. Apply with
  `{...stylex.props(styles.row, selected && styles.rowSelected)}`: every
  style an element wears in one call, so two that set one property are
  settled by argument order. A primitive is moved with `xstyle` and
  restyled only through its variants.
- A `lib/*-classes.ts` string that one component reads moves into that
  component's `stylex.create`. One shared by several stays in `lib/` as an
  exported `stylex.create` object (see `sidebarStyles`) or a function that
  returns `stylex.props` (`sidebarRow(...)`). Delete the file when it is empty.
- A class name something else reads (base CSS, a test, `closest()`, a
  `data-` query) stays a plain string beside the StyleX one: `sx(styles.row,
"settings-nav")` or `cn("settings-nav", stylex.props(...).className)`.
  Nothing else is joined with Tailwind classes: a StyleX class in a `cn()`
  next to a Tailwind utility loses to it.
- A value that changes at runtime is a dynamic style (`(w: number) => ({
width: w })`) or an inline `style`, not a class per value.

Values and conditions:

- Tokens only. `tint` holds every translucent colour the app uses
  (`bg-red/10` is `tint.red10`), `stroke` the border widths, `leading.box*`
  the fixed line boxes, `blur.md/xl/xxl` the backdrop steps. A length the
  scales lack and only one area measures (a column width, a panel height)
  goes in that area's own token file, `lib/<area>.stylex.ts`, as a
  `defineConsts` group with a comment saying what it measures. A value one
  pixel off a step, where nothing lines up against it, folds to the step.
  A change to a shared scale is a design decision: ask first.
- `phone:` / `desktop:` are `[media.phone]` / `[media.desktop]`. `hover:` is
  `":hover": { default: null, [media.hover]: value }`.
- `group-hover:` and `group-data-[x]:` are `stylex.when.ancestor(":hover",
marker)` / `(":is([data-x])", marker)`, with a named marker
  (`stylex.defineMarker()`) in the area's `.stylex.ts` file spread on the
  group element. Never the shared default marker.
- `new-layout:` and `[.app-body.sidebar-collapsed_&]:` are
  `stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)` and
  `(":is([data-sidebar-collapsed])", appBodyMarker)`. The app body carries
  both attributes and `data-mobile-detail` (`ui/markers.stylex.ts`).
- A descendant selector (`[&_svg]:size-4`, `[&>*]:`, `*:`) styles the child
  itself: give the child its own style. `space-y-*` becomes a flex column
  with `gap`. A reach into markup the component does not render (markdown
  output, a third-party widget) is the one case that stays CSS, in the
  stylesheet that styles that markup.
- A rounded element sets `["cornerShape"]: corner.squircle` (the converter
  adds it), since base CSS squircles only `rounded-*` class names.
- `!important` does not exist; settle the conflict by argument order.

Global CSS that styles the area by class name (`base-platform.css`'s
`.sidebar-container`, `base-bubbly.css`, `.msg-*` in `base-global.css`)
moves into the component's StyleX in the same change, and the hook class
goes when nothing reads it. What stays CSS is listed under "What stays CSS".

A port renders the same. Capture the area's routes before and after, at
desktop and phone width, dark and light (`verify-opensession visual-check`
or `bun scripts/css-shots.ts`), and compare them. A deliberate fold says so
in the commit message. Tests that assert a Tailwind class assert the
behaviour, an attribute, or the StyleX test-mode name
(`button__styles.primary`) instead.

Two ratchets in `bun scripts/ui-audit.ts` keep it moving one way:
`stylex-raw-value` (zero, permanently: StyleX code uses tokens or nothing) and
`button-restyle` (visual utilities on `<Button className>`, which only goes
down). Port a primitive, add its own restyle signal.

`button-restyle` reads class strings kept in constants too: a
`className={ROW_CLASS}` counts the utilities in `ROW_CLASS`, whether it is
declared in the same file or exported from another one. A deliberate
exception says so inside the Button's opening tag, with its reason, and the
audit skips that tag:

```tsx
<Button
  variant="primary"
  // ui-audit-keep: the two halves of a split button share one plate.
  className="flex-1 rounded-r-none"
/>
```

A marker without a reason does not count. Reach for a variant first; the
marker is for a look that belongs to one surface.

`sm-icon-label` counts small Buttons that carry both an icon and a label. At
26px the 20px glyph crowds the 13px label, so a labelled button with an icon
is `md` or larger, and `sm` is for text-only and icon-only buttons. A row or
group action that has to stay small drops its icon; a toolbar or a control
standing alone takes `md`. The same keep marker exempts a deliberate case.

`hover-reveal` counts class strings that show something only on a group's
hover or focus-within (`group-hover:opacity-100`, `group-hover/row:visible`).
An action that waits for the pointer can't be found on touch or at a glance,
so a row's own action is always shown, beside the row's meta rather than
over it. A deliberate reveal, such as a tab's close button or a glyph that
swaps for a disclosure chevron, carries the keep marker with its reason.

## What stays CSS

Not everything can or should become StyleX:

- the token substrate (`base-theme.css`), until tokens move to `defineVars`;
- the reset, the scroll model, and platform chrome (Electron drag regions,
  safe areas, standalone PWA rules);
- keyframes and `@property` registrations with no element to hang on;
- styling for HTML that is not rendered by React components, chiefly markdown
  output (`base-markdown.css`, `styles/blocks/`). That moves only if markdown is
  rendered through components.

## Build

One transform (`src/server/stylex-transform.ts`) serves three paths:

- **Production** (`compileAssets` in `frontend-build.ts`): StyleX runs inside
  the React Compiler plugin's `onLoad`, first, because Bun gives a file to one
  `onLoad` only. Rules are collected per file and appended to the global sheet.
- **Dev** (`OPENSESSION_DEV=1`): `bunfig.toml` registers
  `stylex-dev-plugin.ts` with Bun's HTML-import server. It writes
  `.frontend-dist/.stylex-dev.css`, served at `/stylex.css` and linked just
  ahead of `/tailwind.css`. Reload the page to pick up new rules.
- **Tests**: `scripts/test-setup.ts` registers the same transform in StyleX's
  test mode, which names classes after their style keys
  (`button__styles.primary`) and emits no CSS.

Only files that import `@stylexjs/stylex` go through Babel.
