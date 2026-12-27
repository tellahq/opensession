# Design system

The web UI is built from [StyleX](https://stylexjs.com/) primitives with
closed scales; it moved off Tailwind utilities on every element. This file is
the reasoning and the decisions. The values themselves live in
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
   Line height and tracking are `leading` and `tracking`. A line box that
   must equal its control's height takes a `leading.box*` step.
   Stacking order is one list of named layers, bottom to top, in
   base-theme.css (`--layer-*`), read in StyleX as `layer.<name>`
   (`layer.sticky`, `layer.chrome`, `layer.modal`). Inside a component's own
   stacking context, siblings take small integers (-1 to 9). `off-scale-z`
   counts any other z-index of 10 or more.
   Motion is named the same way: `motion.micro/standard/long`, `motion.ease`,
   `motion.pressScale` (a control), `material.pressScale` (a card), the
   desk's pop, and `stylex.keyframes` beside the component that runs them.
   Every spinner is the `Spinner` primitive, one turn a second, reduced
   motion included.
   Radius is three `--rf` steps, `radius.sm` (6, a small thing in a row),
   `radius.control` (12, a control or a popup row) and `radius.card` (18,
   anything that holds rows: card, popup, dialog), plus named shapes:
   `radius.window`, `radius.capsule` (a squircled pill), `pill`, `avatar`,
   `composer`, `sheet`, and the workspace panel's corner `--pane-r`
   (matched to the macOS window's).
   A rounded element sets `["cornerShape"]: corner.squircle` beside it.
   A translucent hue is a `tint` step, not a hand-written `color-mix`
   (`tint.red10`). A tone chip that has to stay solid takes `color.tone*`
   and deepens with `color.toneHover`. Shadows are the `shadow` tiers
   (`sm`, `md`, `lg` and their `ring*` forms) or a named one (`shadow.halo*`, a dot's
   or a focused field's 3px ring, `glowBlue`, `headerControl`).
   Column widths are named measures in `geometry`: `pageNarrow` (760, a
   conversation or a PR), `page` (860), `pageWide` (920, a feed or a list),
   `settingsColumn` (720) and `card` (560, a lone card in a column).
   Spacing is the `space` scale (0 to 48px, 2px apart up to 16, then 20,
   24, 32, 40, 48) plus `stroke.hairline`. `stylex-raw-value` counts every
   raw length or colour inside `stylex.create`, so a value the scales lack
   is a decision for the tokens file.
   Keyboard focus is one ring, 2px of accent ink: `focus.ring` with
   `focus.offset` draws it outside the box, and `focus.insetOffset` inside,
   for a row whose rounded list clips anything outside it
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
style passed wins deterministically (no merge rules to remember), and
the compiler emits one atomic class per declaration, so the sheet stops
growing with the number of screens.

## Decisions

| Scale          | Values                                                                             | Notes                                                                                  |
| -------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Control height | 26 / 32 / 36, touch 44                                                             | `controlHeight.sm/md/lg/touch`. Nothing in between; every Button is 44 at phone width. |
| Spacing        | 0, 2, 4, 6, 8, 10, 12, 14, 16, 20, 24, 32, 40, 48                                  | `space.s<px>`. A 2px step to 16, then 4, then 8. No odd values.                        |
| Radius         | 2, 4, 7, 12 (control), 14, 16 (popup), 18, 22, pill                                | Nothing past 22. Each `calc(<n>px * var(--rf))`, so squircle browsers get 1.35x.       |
| Type           | meta 12, label 13, item title 14, body 15, dialog 17, section 19, page 24, stat 28 | Roles, not sizes. Each promotes one rung on phone.                                     |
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
   cards) take `rounded-2xl`; in StyleX those are now `radius.sm`,
   `control`, `control` and `card` (the scale shrank to three steps on
   2026-12-16).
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
     18px on a phone, 12px semibold, a 2px cutout ring. `tone="warning"`
     sits on yellow with `--on-yellow` ink (white in light, dark in dark).
   - Something new behind a piece of navigation chrome (the bell, a minibar
     place) is a red dot on the glyph's top-right corner: `Dot tone="red"`
     on a flat glyph, the glossy red badge on a Bubbly one. An unread row
     inside a list (a notification, a chat) keeps the accent dot.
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
     (`ui/floating-pill-button`). Over the composer, replies are `chip`
     and the session's next step (Create PR, Merge, Archive) is `action`,
     the same 28px chip in full ink, 36px on a phone; the state it acts on
     leads as a `chip`, and the floating summary card is opened on request
     rather than standing. An action with alternatives behind a chevron
     (Create PR, Auto-merge) keeps the chevron inside its own pill:
     `FloatingSplitButton` over the composer, `SplitButton` elsewhere,
     never a loose chevron beside the action. On a phone the chevron is a
     40px segment that opens a bottom sheet; a menu row in a popover that is not a
     Base UI menu is `PlainMenuItem` (`ui/menu`); the header title that
     opens the workspace card is `HeaderTitleButton`; a segment of the
     phone bar's grouped capsule is `TopBarSegment` (`ui/top-bar`).
   - A dialog's width is `Modal.Content`'s `width`, one closed scale: `sm` 24rem, `md` 28rem (the default), `lg`
     32rem, `xl` 36rem, `2xl` 42rem, `3xl` 48rem, `media` for a picture or
     a stream, `full` for a whole-screen phone palette. There is no width
     class. A count in a row's text that wants you (new mentions, a
     conversation's unread) is `<CountBadge inline label=…>`, including a
     sidebar tool row's (`SidebarToolRowBody count`): one 20px circle with 13px digits for
     one digit or two (only a capped `99+` widens), digits cap-centred; a
     plain tally (how
     many unread, how many drafts, Needs you) is a faint meta numeral
     (`SidebarToolRowBody tally`); a figure you open inside a meta line
     (the phone session bar's cost) is Button `size="inline"`.
   - A session tab is 200px wide at most (`--container-tab`), and the new
     layout's session tabs are exactly that. What a collapsed sidebar leaves
     over a pane's left edge is `--spacing-collapsed-nav`.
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

1. **Type roles own their line height.** `text.label`, `text.meta` and the
   other roles set a size but no line height, so a part either inherits
   `normal` or names a `leading` step beside the size. Giving each role its
   own line height moves every row in the app by a pixel or two.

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

- Owner: `Page` / `PageHeaderRow` / `PageSection` (`ui/page.tsx`);
  `PageTitle` (`ui/page-header.tsx`) for the phone's large title.
- Every main page is a `Page`: one header row at the window row's height
  holding the title, an optional faint count, the page's own controls right
  after the title, and its one primary action at the right end. No sentence
  under the title and no second bar. (2026-12-01)
- Two widths: a list reads in the centred `pageWide` column, a workspace
  (Analytics, Reports, Databases, ChartMogul) spans the panel. (2026-12-01)
- The header row draws its hairline only once content scrolls under it.
- A page names itself once: on a phone the large title while it is on
  screen, the bar above once it scrolls away (`hooks/useLargeTitle.ts`).
- On a phone the large title is one size at one height on every page, with
  or without an action beside it: `PageLargeHead` (`ui/page-header.tsx`)
  draws it for `Page`, and a list that heads a place without being a `Page`
  (the Support queue) draws the same one. A swipe deck heads itself as
  Catch up does: a `Page` whose count is what is left, with no Back of its
  own under the app bar's. Guard: `hand-large-title`. (2026-12-03)
- Everything Library lists is a page of the app, never the Settings window:
  a Settings section Library lists is in `LIBRARY_PAGE_SECTIONS`, renders
  under `SettingsAsPage`, and its `SettingsHeader` becomes the page's header
  row, with a sub-page's Back as a chevron before the title. Signal:
  `components/shell/place-nav-model.test.tsx`. (2026-12-02)
- A Library list is rows on the page, never plates: rows divided by inset
  hairlines, the row text on the page title's edge, groups under the quiet
  faint label with a count (`SettingsGroupLabel count`), search in the
  header's controls, the add action in the header, and an empty list is
  the page's empty state. Settings panels get there under `SettingsAsPage`
  (plates flatten, row empties become the page's); Pull requests and Issues
  draw the same rows from `lib/pr-list-classes.ts`. (2026-12-02)
- A plan is that list too, not a board of grey cards. Roadmap's Now, Next,
  Later and Done are sections headed like Pull requests' Open and Merged
  (`prListStyles.sectionLabel`, a faint count, the section's add at the far
  end), each item one `prListStyles.row`: a glyph in its health's ink, the
  owner's face, the title over a one-line gist, and only the target and
  health at the end. A page's lead prose (the direction) sits on the page
  under its own section heading, clamped to its first lines with Show more,
  never on a `color.panel` plate. Guard: none in source; `/roadmap` is in
  `scripts/css-shots.ts`. (2026-12-03)
- A list-and-detail page (Databases, Reports) keeps its header row for the
  page alone: title, count, the one primary action. The open item heads its
  own pane in Review's shape: its name large with its actions on that line
  (at most one button, the rest such as rename, download and delete in one
  More menu, a destructive one last and in red), what it is under that,
  then its views as `UnderlineTabs` on a hairline running the pane's full
  width, with the open view's controls at the line's far end. (2026-12-02)
- A home that gathers other pages (Library's home, `LibraryHome.tsx`) spans
  the panel like a dashboard (`width="full"`, capped so it never runs four
  cards across): its charts side by side, then its cards flowing three
  across on a wide window, two on a narrower one, one on a phone. Its
  figures are the dashboards' `StatTile`s; each source is a `VizCard`
  whose name with a chevron opens its page, over rows that open the thing:
  the title at `text.body` over where it is from two steps down in faint
  `text.label` (a pull request's repo and number, a
  meeting's channel), 2px apart at `leading.tight` so the source line
  never crowds the title, then who was there (`MeetingFaces`, shared with
  Meetings) and when, the time also faint `text.label`. No tiles repeating
  the sidebar. (2026-12-04)
- An item opened in a pane beside its list (a meeting note) names itself:
  its title heads the pane on the page title's line with Close at the end,
  never a generic bar ("Meeting notes") over a second title. Who took part
  is a picture pile and one line of names, not a wrapping list of chips;
  its one action is a quiet button. (2026-12-03)
- On a phone the app bar's Back steps from an open item to its list
  (`useAppRoute` goBack); the page draws no back button of its own.
  (2026-12-02)
- A list page's top bar and the list under it share one axis; the scroller
  reserves its gutter on both edges.
- A row that does nothing on click takes no hover wash. (2026-12-03)
- Say a thing in one place: while the session's summary card shows a pull
  request's checks and action, the header leaves its PR action out and the
  builds flap leaves that branch's CI out. (2026-12-03)
- Open: no ui-audit signal yet for a top-level page that draws its own
  header row instead of `Page`.

### Empty

- Owner: `EmptyState` (`ui/state.tsx`), picked by `placement`.
- A state that is the whole page or pane is `placement="page"`: the page's
  glyph on two fanned sheets, a quiet grey title, a faint line under it,
  resting just above the middle (`geometry.emptyPageTop`). (2026-12-01)
- A page empty state whose subject has a shape of its own picks it with
  `art` (`sheets` by default, `chart`, `conversation`). A new picture is a
  new `EmptyArtKind` in `ui/state.tsx`, not art drawn at the call site.
  (2026-12-01)
- A page empty state has at most one button, under its line; any other
  way out is a quiet link. (2026-12-03)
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
- A cover over content still loading takes the fill of the surface it
  stands in for (the page colour under a tab, the side panel's plate in
  the side panel), never the grey panel colour. (2026-12-03)
- A running row shimmers its words; it does not trail a spinner that reads
  as a separate control.
- A running turn says it is working once. While its work fold is the last
  row, the fold's heading is the live line (`● Running a command 17s ›`:
  busy dot, current step, elapsed time) and the busy row under the
  transcript steps aside; it comes back under streamed words, a compaction,
  a retry or a stop. A thought does not open the fold, only a written
  update does. (2026-12-04)
- The spinner is the shared arc in the theme's ink, sized by placement,
  over a faint full track so it always reads as one circle. (2026-12-02)
- A header glyph that starts something keeps its place while it starts and
  breathes (`GlyphShimmer`) instead of swapping for a spinner: the preview
  globe while its deploy is pending, the Portal play button while a Portal
  starts. A spinner beside or around the play glyph did not read. A
  building preview keeps its `SpinnerHalo`. (2026-12-02)
- Status of work running beside a session (builds, workers, script runs)
  sits on a composer flap (`ui/composer-flap`), one line per run that
  unfolds its output, not a card in the transcript. Its words are plain
  (Done, Failed, Took too long), not exit codes or limits. (2026-12-01)
- A list in a page's column waits as `ListSkeleton placement="page"`,
  which carries the page lists' outdent; a transcript waits as
  `TranscriptSkeleton`. A page keeps its header while it waits.
  (2026-12-02)
- Nothing moves while a page loads: a picture reserves its box from the
  size carried in its URL (`lib/media-size.ts`), a region that has shown
  before holds the height it had last time (`useRememberedHeight`), not a
  fixed number of skeleton rows, and content that would draw empty and
  then grow (a diff before its highlighter) waits to draw whole.
  (2026-12-02)
- The app draws its own frame as soon as it can run: the launch logo covers
  only the bundle and the first-run check (remembered once setup is done),
  never the wait for sessions. Opening a session whose details are still on
  their way shows that session's ghosts over an empty composer
  (`SessionSkeleton`), not a spinner, and the viewer keeps the same ghosts
  up until the transcript lands. A tab strip still loading holds the row's
  height. (2026-12-16)
- Guard: `content-loading-mark` counts a `LoadingState` labelled
  "Loading…" or with no label, where a skeleton would say what is coming.

### Window, panes and corners

- Owner: `--pane-r`, the radius scale, `radius.capsule`.
- Content inside the window follows the window's corner: an inner corner is
  the outer one less the gap, so the curves stay parallel. Every corner of
  one surface is the same continuous corner. (2026-12-01)
- A split pane lets the window's own background show through its gap; no
  pane paints a separate white or grey floor. (2026-12-01)
- Gaps around the workspace panel are one width on every side.
- Three corners and nothing between them: `radius.sm` (6) for a small
  thing in a row (badge, keycap, inline code), `radius.control` (12) for a
  control or a row inside a popup, `radius.card` (18) for anything that
  holds rows (card, popover, menu, dialog). Only the Settings window takes
  the rounder `radius.window`. A new step is a design decision, not a
  token added for one surface. Guard: `radius` has no other step, so the
  type check refuses one. (2026-12-16)
- Round glyph buttons stay round: a glass disc, a close bubble, a FAB is a
  true circle, never the squircle a rectangle gets. (2026-12-01)
- A plate takes the shape of the hover its button paints: the plate
  around a round-hover pill button and a composer
  resting as one line are true round pills at every width, with no
  `corner.squircle`. Other pills keep `radius.capsule`'s squircle.
  (2026-12-03)
- Pictures in the transcript (images, videos, embeds, compare stills)
  take `--radius-media`, the control corner, and the half-pixel inward
  `--media-edge` outline, never a grey border frame. (2026-12-01)

### Sidebar and chrome

- Owner: `SidebarRowButton` / `SidebarHeaderButton` / `SidebarToolRow`
  (`components/sidebar/SidebarRowButton.tsx`), `section.label`
  (`ui/section`).
- Every sidebar uses the Sessions sidebar's label, title and row sizes,
  and its rows stand 2px apart so a hover pill never touches the open
  row. Another sidebar that differs is drift, not a variant. (2026-12-03)
  Guard: `lib/sidebar-row-scale.test.ts` holds one row scale for every
  place's list and the title type on the row itself.
- In Single sidebar, desktop sessions and navigation share a 35px pitch.
  Use one leading column for labels, repository tiles and status marks, even
  in nested groups. Compact sessions use 30px. Keep phone tap targets intact.
  Show Projects below Sessions. The + beside Projects opens a small modal
  without shifting the list. Projects are explicitly chosen workspaces. Their
  sessions use the ordinary session rows and sharing controls, not a coordinator.
  Centre search, counts, new session and Connect apps on the same trailing
  column as session avatars. Shortcuts live above Sessions only. Inside a
  place, give its list the column with a single return to Sessions. Right-click
  a shortcut or use Show in sidebar in the account menu to choose shortcuts.
  On desktop, let Sessions recede to the left as the destination slides in
  from the right. Reverse the paths on return. Fade the outgoing list early
  so labels stay distinct. Keep the header and account bar still. Skip
  this motion between peers, on phones and with reduced motion.
  Reveal the Sessions filter and repository add button on heading hover
  or keyboard focus. Keep them visible on touch screens.
  Use regular 14px titles and semibold 14px repository names on desktop,
  15px on phones. Section and lane labels use medium 12px on desktop and
  14px on phones. Give unread work full contrast and semibold type
  once the run ends. Selection lifts the row instead of changing its weight:
  translucent light ink in dark mode, a raised white plate in light mode.
  Centre the tab strip and sidebar controls together, optically 1px below
  the native traffic lights' midpoint.
  The inset page's row is shorter by twice its top inset.
  Keep the small update button next to Connect apps. Leave 4px above the
  account controls and 8px below. Only fade the session list at the bottom
  while more rows remain. The desktop page and its
  masks share the window curve (xxl), including while the strip loads.
  Its right column shares the page surface and tab style. Drag the single
  divider to resize it. Only a floating panel paints a separate page.
  Both layouts inherit the theme accent wash for your own messages
  (`color.bubbleUser`); the layout never sets a separate bubble colour.
  Above the composer, reply chips and split actions share an opaque surface
  and a crisp inset edge without a drop shadow.
- In session summaries, separate saved Assets from chat Screenshots. Omit
  empty groups and show a saved picture only once, under Assets.
- A sidebar or panel that opens beside the window's traffic lights clears
  them the way the Sessions sidebar does.
- Resizing a sidebar or panel keeps its edge under the pointer and never
  flickers or clips the content next to it. While the sidebar is dragged,
  nothing that changes size wears a CSS mask (corner cuts, title fades);
  it clips hard or draws its corner as a rounded box until the drop.
  (2026-12-03)
- A side panel with a gap beside it drags by the gap itself, like a
  split's divider (`PanelGap`): a strip centred on the gap that lights
  one accent line down its middle, at once on hover and through the drag,
  on glass as on flat chrome. The drag follows the pointer's travel from the press, so
  the edge never jumps on grab. (2026-12-02)
- A row's own action is always shown; hover does not reveal it
  (`hover-reveal`).
- A one-line label beside a glyph centres its letters on the glyph, not
  its line box: it sits in the cap-band trim (`CAP_LABEL`,
  `lib/cap-label`; a Button label gets it for free), and a lowercase
  name such as a channel trims to its x-height instead. A bare text node
  beside a glyph reads high on a Mac. (2026-12-02)
- Two different actions that belong together in a header (Share and
  its one-click Copy link) are a `SplitButton` (`ui/split-button.tsx`):
  two whole Buttons joined by one hairline seam, no press scale. One
  action with a menu is a `caret`, not a split. (2026-12-02)
- A settings link row (`SettingLinkRow`) takes no fill on hover: its
  chevron and trailing value darken to full ink, as macOS System Settings
  does. Other full-width rows inside a settings card hover with
  `color.rowHover`, half the standard wash; the full `color.hover` across
  a card reads as a grey band.
- Something still going in a session (builds, scripts, workers, a
  repeating loop) is one line on the flap behind the composer
  (`composerFlap`), not a banner under the header: glyph, title, short
  status, and its own close or stop. The strip under the header holds only
  a pinned `/goal`. (2026-12-02)
- Guard: none in source; check a session with a running loop in the
  visual check.
- Settings, Appearance, Style picks how much shine the app wears: Glass
  (glossy plates, gradient chrome with grain, bubbly minibar), Calm (the
  same tint and cards, flat controls, one even tint on the chrome, flat
  minibar glyphs, plain glyphs instead of the coloured `GlyphTile`
  plates in Settings) or Plain (neutral greys). Calm is `data-calm` over
  Glass in `styles/base-material.css`: it unsets the shine variables so
  `material.*` falls back to the flat look. A new glossy effect reads a
  `--glass-*` variable that Calm can unset, never `data-material` alone.
  (2026-12-02)
- A face pile you can click in the header is a ghost `Button` with the
  faces as its glyph: the same squircle wash as the icon buttons beside it,
  never a pill around them. One face sits in exactly their square; several
  widen it to the pile. The faces are cut out of one another
  (`facepileCutStyle`, `lib/presence.ts`) rather than ringed in a surface
  colour, which shows as a dark outline on a hover wash or window material.
  (2026-12-04)

### Transcript messages

- Owner: `BubbleMeta` (`components/MessageBubble.tsx`), `TurnFooter`,
  `messageMarker` / `answerMarker` (`ui/markers.stylex.ts`).
- A settled message's action row (a person's time, copy, edit and ⋯; an
  answer's duration, copy, react, comment and ⋯) shows with the message's
  hover, as in ChatGPT. It fades in after the pointer rests for
  `motion.hoverIntent` (120ms), so a sweep down the transcript lights
  nothing, and fades out a step slower; its time or duration is
  `tint.faint75`, a shade under the icons. Keyboard focus and an open menu
  keep it up; touch screens always show it. An unsent message's edit and delete, an answer's
  file and asset chips, and reactions stay on the page. (2026-12-02)

### Shipping

- Direct Ship uses `ShipButton` in the composer, status bar and Review. Hold
  to fill, release early to cancel. Only a completed hold sends the request
  and plays the launch chime. The chevron stays a tap. Verify the timing in
  a direct session with edits, not by a static source check. (2026-12-15)

### Popups and overlays

- Owner: `Modal`, `ResponsiveDialog`, `Popover`, `Menu`, `floatingPill`.
- A popover's filters (Unread, All, Done) are floating pills, like the
  rest of the app's view switches over content. (2026-12-01)
- A popover's rows follow the menu's look, with avatars where a person is
  the subject. Actions over its whole list (Mark all as read, Mark all as
  done) are plain buttons in a footer, not items in a menu. (2026-12-01)
- Menu, select and combobox rows use the item title size (14px), the same
  as the sidebar rows they open over, not the label size. (2026-12-01)
- Three elevations: `shadow.sm` for a thing resting on the page (toolbar
  buttons, filter chips, pills), `shadow.md` for one floating over it
  (menus, popovers, hover cards), `shadow.lg` for one over everything
  (dialogs, palettes, a card being dragged). (2026-12-16)
- A dialog's, a sheet's and a page section's heading are one size,
  `text.title`; there is no separate dialog or section title step.
  (2026-12-16)
- A menu shows every action while the window has room: it grows to the
  space beside its anchor (`geometry.menuMaxHeight`) and scrolls only once
  that runs out. Only a select or combobox, whose options can run long,
  stops at the fixed `geometry.popupMaxHeight`. (2026-12-04)
- A bar floating over content (a message's hover bar, the composer inside
  the panel) takes the popup's paper, blur and ring, so a tinted theme
  tints it; never the flat panel grey with a hard border. (2026-12-02)
- Keep the × in dialog headers even when the footer has Cancel or Done.
  Use `ModalCloseButton`: a plain ghost icon, without a shadow, gloss or
  raised plate. Guard: `custom-dialog-close`.
- A palette (the command menu, the new-session card) takes the sheet's
  rounder corner and draws no hairline seams: the field and its filters sit
  on the glass, the header grows a divider only once results scroll under
  it (`useScrollEdge`), and the footer has no rule. Filters are soft pills.
  A result row is one line: a `text.itemTitle` name with a short faint
  hint after it, never a sentence under it (only a conversation hit keeps
  its matched line). Colour does the finding: actions lead with a
  `GlyphTile` in their own tone (Settings sections reuse the nav's),
  statuses are coloured words, and the lit row is a soft accent wash. Not
  detectable in source; check `/` with the command menu open. (2026-12-03)
- Menu, select and combobox rows are 32px on desktop and the 44px touch
  height on a phone (`ui/popup-styles.ts`), so a menu never reads
  cramped beside the sidebar it opens over. (2026-12-02)
- A sub-page in the Settings window goes back with a ghost button in the
  window's top-left corner, with a breadcrumb
  beside it, on a bar that stays put while the page scrolls
  (`SettingsHeader pageBack`). The page draws no Back row of its own; the
  phone sheet and a Library page keep their header's Back. (2026-12-02)
- An action laid over a picture (remove an attached image) is an
  `OverlayAction`: the same white disc with a soft edge and shadow in
  every theme and material, so it stays distinct from whatever is under
  it. (2026-12-02)

### Fields

- Owner: `Input`, `Textarea`, `Select` (`ui/`).
- A field is a filled well in the translucent hover ink, deepening under
  the pointer and while typing. No visible outline and no accent edge on
  focus; the border stays as a transparent hairline so no field changes
  size. (2026-12-01)
- Guard: `accent-focus-edge` (budget 0) counts an accent border, ring or
  outline on focus.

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
  desktop and the tools list on a phone. Single sidebar pins to its own
  shortcuts on both. (2026-12-01)
- A summary figure is a `StatTile` wherever it shows, a list page's
  overview strip as much as a dashboard, so every figure wears the same
  card (the composer's material under Glass). A row of tiles that opens
  its dashboard is one button marked `statGroupMarker`, and all its tiles
  wash together under the pointer. A figure still loading keeps its label
  and stands in with `SkeletonBar line="figure"`. (2026-12-02)
- Guard: `chart-outside-kit` counts a Recharts import or the kit's scale
  and bar helpers outside `components/viz/` and `lib/viz.ts`;
  `stat-outside-kit` counts a figure set in the stat type (`text.stat`,
  `text-stat`) outside the kit.

### Tables

- Owner: `DataGrid` (`ui/data-grid.tsx`).
- Rows a person scans are a `DataGrid`, and a grid is part of the page,
  never a card or panel floating on it: it runs edge to edge across its
  column, rows parted by hairlines, header labels small and faint on the
  page's own fill, the first and last values on the page gutter so they
  line up with the text above. It hugs its rows with the count or pager
  (`footer`) right under the last one, and scrolls in place once the rows
  outgrow the column. (2026-12-02)
- Guard: none in source; `DataGrid` draws its own frame, so a caller
  cannot put it in a card without leaving the primitive.

### Fitting in

"Doesn't fit the rest" is a pattern question. Before restyling a surface:

1. Name the closest surface that already looks right, and copy its
   primitive, surface, title size and spacing rather than its classes.
2. Check the theme: the surface uses the theme's tokens and accent, so it
   changes with Glass, accents and light mode like its neighbours.
3. If the difference is real and shared, it is a variant of the primitive,
   recorded here.

## How the move went

Tailwind and StyleX coexisted while every area moved, one at a time, each
with a computed-style or screenshot parity check against `main` at both
widths and in both themes. Every primitive in `ui/` went first, then the
feature areas. The global sheet is now `base.css` followed by the StyleX
rules, unlayered (see `stylexCss()` in `src/server/stylex-transform.ts`), so
a component's StyleX class beats the element resets, and a rule base CSS
keys on a data attribute or hook class settles against it by specificity
and order.

Shared pieces: `ui/sx.ts` (`classString`, and the `LayoutStyles` type every
`xstyle` uses), `ui/choice-styles.ts` (the box a Checkbox and a Radio share),
`ui/focus-styles.ts` (the focus ring as a style), and `ui/markers.stylex.ts`
(named markers for `stylex.when.ancestor`, so a part reacts to its own
control's hover or state, not to any ancestor's). A primitive that is a
Button with a twist passes its extra look as Button's `skin`; feature code
never does, and `ui-audit`'s `button-skin` count holds that at 0.

Things to know:

- A rounded StyleX element sets `["cornerShape"]: corner.squircle` itself.
  The key is quoted because the lint bans "shape" in symbol names.
- Values that are measured off a native control, not picked from a scale
  (the macOS switch track and knob, the checkbox box), live in `geometry`.
- An element that has to keep animating under reduced motion carries an
  attribute base-theme.css hands its duration back to (`data-progress` on a
  spinner, `data-pulse` on a live dot), since a style cannot carry
  `!important`.
- StyleX emits a rule inside `@media (hover: hover)` after every plain
  pseudo-class or attribute state, whatever order the object lists them in.
  A hover that shares a property with `:focus`, `:disabled` or an open state
  must exclude that state (`":enabled:hover"`,
  `":not([data-popup-open]):not(:focus):hover"`), or it wins under the
  pointer.
- A style merged after another replaces each property it names at every
  width. A phone-only override written `{ default: null, [media.phone]: x }`
  therefore wipes the desktop value it lands on: restate the default
  (`{ default: color.sidebar, [media.phone]: color.transparent }`). Two class
  strings that set one property differently at the same width are the
  opposite mistake: which wins is stylesheet order, so merge them in one
  `stylex.props` call.
- `default: null` inside an `xstyle` unsets the primitive's own value.

### Writing a feature

The shape of a component:

- One `const styles = stylex.create({...})` per file, keys named for the
  part (`row`, `title`, `meta`), not the look. Apply with
  `{...stylex.props(styles.row, selected && styles.rowSelected)}`: every
  style an element wears in one call, so two that set one property are
  settled by argument order. A primitive is moved with `xstyle` and
  restyled only through its variants.
- Styles one component reads live in that component's `stylex.create`.
  Styles shared by several live in `lib/` as an exported `stylex.create`
  object (see `sidebarStyles`) or a function that returns `stylex.props`
  (`sidebarRow(...)`).
- A class name something else reads (base CSS, a test, `closest()`, a
  `data-` query) stays a plain string beside the StyleX one: `sx(styles.row,
"settings-nav")` or `cn("settings-nav", stylex.props(...).className)`.
  The hook must be declared in `styles/`, or `utility-class` may count it.
- A value that changes at runtime is a dynamic style (`(w: number) => ({
width: w })`) or an inline `style`, not a class per value.

Values and conditions:

- Tokens only. `tint` holds every translucent colour the app uses
  (`tint.red10`), `stroke` the border widths, `leading.box*`
  the fixed line boxes, `blur.md/xl/xxl` the backdrop steps. A length the
  scales lack and only one area measures (a column width, a panel height)
  goes in that area's own token file, `lib/<area>.stylex.ts`, as a
  `defineConsts` group with a comment saying what it measures. A value one
  pixel off a step, where nothing lines up against it, folds to the step.
  A change to a shared scale is a design decision: ask first.
- A width is `[media.phone]` / `[media.desktop]`. A hover is
  `":hover": { default: null, [media.hover]: value }`.
- A reaction to an ancestor's hover or state is
  `stylex.when.ancestor(":hover", marker)` / `(":is([data-x])", marker)`,
  written inline in `stylex.create`, with a named marker
  (`stylex.defineMarker()`) in the area's `.stylex.ts` file spread on the
  group element. Never the shared default marker.
- The new layout and a collapsed sidebar are
  `stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)` and
  `(":is([data-sidebar-collapsed])", appBodyMarker)`. The app body carries
  both attributes and `data-mobile-detail` (`ui/markers.stylex.ts`).
- There are no descendant selectors: give the child its own style, and
  space a stack with a flex column's `gap`. A container that shapes its
  children (2026-12-02) does it through the children, never a rule over
  them:
  - a row draws its own part of the container's look, keyed on its parent's
    data attribute as a condition on itself (`cardListChild` in
    `ui/card-list-styles.ts`: the rule above every later row of a
    `CardList`; `composerFlap` squares a stacked flap's top). Each row
    spreads it first in its `stylex.props`;
  - a strip that sizes the controls other components draw into it sets a
    context they read (`ControlScale` and `IconStyle` in
    `ui/control-scale.ts`: the window row's 30px controls, the session
    header's, the phone capsule's glyphs). Popups clear it
    (`ControlScaleReset`), and so must a portal out of the strip;
  - a host that restyles the primitives it hosts sets a mode they read
    (`SettingsOnboarding`: first run's larger titles, fields and flat
    plates).

  What stays CSS is DOM no component renders (mermaid's SVG, markdown
  output), and children that are any markup a caller sets, with no row
  primitive to carry the style (`.viewer-messages > *`, a `SettingCard`'s
  rows, a `SettingRowControl`'s controls).

- `!important` does not exist; settle the conflict by argument order.

Global CSS that styles a component by class name moves into the
component's StyleX when that component is next touched, and the hook class
goes when nothing reads it. What stays CSS is listed under "What stays CSS".

A refactor renders the same. Capture the area's routes before and after, at
desktop and phone width, dark and light (`verify-opensession visual-check`
or `bun scripts/css-shots.ts`), and compare them. A deliberate fold says so
in the commit message. Tests assert the behaviour, an attribute, or the
StyleX test-mode name (`button__styles.primary`), never a class list.

Ratchets in `bun scripts/ui-audit.ts` keep it moving one way:
`stylex-raw-value` (zero, permanently: StyleX code uses tokens or nothing),
`utility-class` (zero: a class word in markup that reads as a utility and is
not a hook declared in `styles/`), and `button-restyle` (classes on
`<Button className>` that change its look).

`button-restyle` reads class strings kept in constants too: a
`className={ROW_CLASS}` counts the classes in `ROW_CLASS`, whether it is
declared in the same file or exported from another one. A deliberate
exception says so inside the Button's opening tag, with its reason, and the
audit skips that tag:

```tsx
<Button
  variant="primary"
  // ui-audit-keep: base-platform.css lifts this button into the title bar.
  className="wco-toolbar-button"
/>
```

A marker without a reason does not count. Reach for a variant first; the
marker is for a look that belongs to one surface.

`sm-icon-label` counts small Buttons that carry both an icon and a label. At
26px the 20px glyph crowds the 13px label, so a labelled button with an icon
is `md` or larger, and `sm` is for text-only and icon-only buttons. A row or
group action that has to stay small drops its icon; a toolbar or a control
standing alone takes `md`. The same keep marker exempts a deliberate case.

`hover-reveal` counts styles that show something only on an ancestor's
hover or focus-within: an `opacity` at 0 (or a hidden `visibility`) that a
`stylex.when.ancestor(":hover")` condition lifts. An action that waits for
the pointer can't be found on touch or at a glance, so a row's own action is
always shown, beside the row's meta rather than over it. A deliberate
reveal, such as a tab's close button or a glyph that swaps for a disclosure
chevron, carries the keep marker with its reason just above the property:

```ts
closeHidden: {
  // ui-audit-keep: a tab's close shows on hover, as browser tabs do.
  opacity: { default: 0, [stylex.when.ancestor(":hover", tabMarker)]: 1 },
},
```

## What stays CSS

Not everything can or should become StyleX:

- the token substrate (`base-theme.css`), until tokens move to `defineVars`;
- the reset, the scroll model, and platform chrome that keys on `<html>`,
  `<body>` or an ancestor's `:has()` (Electron drag regions over any
  interactive descendant, safe areas);
- the text selection policy's default: `<body>` is unselectable and bare
  fields and code opt back in; content opts in on its own element in StyleX
  (`userSelect: "text"`, `SELECTABLE`);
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
  `.frontend-dist/.stylex-dev.css`, served at `/stylex.css` and linked
  after the base CSS. Reload the page to pick up new rules.
- **Tests**: `scripts/test-setup.ts` registers the same transform in StyleX's
  test mode, which names classes after their style keys
  (`button__styles.primary`) and emits no CSS.

Only files that import `@stylexjs/stylex` go through Babel.
