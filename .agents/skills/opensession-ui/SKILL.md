---
name: opensession-ui
description: Design, build, and visually critique Open Session web UI changes so they match the app's native visual language across desktop, phone, dark, and light themes. Use before writing or modifying any frontend component, dialog, panel, chip, tab, or settings page under packages/core/opensession-server/src/frontend/.
---

# Open Session UI

Open Session has a quiet, native-feeling visual language built on surface elevation, squircle radii, smooth shadows, and restrained chrome. Generic component-kit patterns (outlined cards, heavy blurred boxes with big stock shadows, guessed token names, hand-picked 11px labels) immediately look foreign.

Follow this workflow for every user-visible web change:

1. **Look before building.** Read the closest existing component on the same surface (or open `/design-system` in a dev/demo instance) and reuse its exact surface, spacing, control height, and primitive. Read the rulings for the pattern you are touching in `docs/design-system.md` → `Patterns` (page, empty, loading, corners, sidebar, popups) and follow them. When the request is feedback on how something looks ("this is not good", "doesn't fit the rest"), run `.agents/skills/systemize/` so the fix covers every copy of the pattern and the ruling is recorded.
2. **Use only real tokens and `frontend/ui/` primitives.** Never invent a token name or hand-roll a button, input, tab strip, or overlay.
3. **Build desktop and phone in the same change.** Use `media.phone` / `media.desktop` (720px boundary), `ResponsiveDialog`, 44px touch targets (`controlHeight.touch`), and `text.inputPhone` for inputs.
4. **Run static checks.** `bun scripts/ui-audit.ts` must pass with zero regressions.
5. **Inspect all 4 screenshots and critique them.** Capture desktop + phone × dark + light via `verify-opensession visual-check`, open every PNG with `read`, and run the critique checklist below. If something looks noisy, cramped, or out of place, fix it and re-capture before finishing.

---

## Token cheat sheet (`ui/tokens.stylex.ts`)

Styling is StyleX: a `stylex.create` in the component, every value from `ui/tokens.stylex.ts` (or an area's `lib/<area>.stylex.ts` for geometry only that area measures). Every token below is theme-aware across dark and light mode.

### Surfaces (`color.*`, a monotonic elevation ramp)
| Token | Role |
|---|---|
| `color.page` | Page canvas (L0) |
| `color.raised` / `color.sidebar` | Chrome behind content: sidebar, top bar (L1) |
| `color.panel` | Cards, bubbles, tool rows, inset blocks (L2) |
| `color.panelSurface` | Right-hand side panel column |
| `color.settingsPlate` | Settings group container (only surface paired with `color.dividerSoft`) |
| `color.control` | Filled chips, inputs, option rows (L3) |
| `color.button` | Pressable control plate |
| `color.popup` / `color.popupGlass` | Floating menus, popovers, hover cards (`popupGlass` pairs with `backdropFilter: "var(--popup-blur)"`) |
| `color.bubbleUser` | User prompt bubble wash |
| `color.codeWell` | Code/tool input-output well |

### Interaction washes
- `color.hover` — translucent hover wash (works on any surface; never a solid surface such as `color.raised`). Gate it: `":hover": { default: null, [media.hover]: color.hover }`.
- `color.pressed` — active press wash
- `color.selected` — persistent selected row (quieter than pressed)
- `color.active` — opaque track surface (switches, meters, neutral badges)

### Ink
- `color.fg` — primary ink
- `color.dim` — secondary labels and metadata
- `color.faint` — tertiary hints, icons, placeholders
- `color.accentInk` — readable accent ink (on an accent fill, use `color.onAccent`)
- `color.link` — inline links inside prose
- Status ink + soft fills: `color.green` / `color.greenSoft`, `yellow` / `yellowSoft`, `blue` / `blueSoft`, `red` / `redSoft`, `purple`

### Lines
- `color.line` — control edges, input borders, dividers between rows
- `color.lineStrong` — hovered/emphasized control border
- `color.divider` — chrome seams (top bar, sidebar edge, panel header, hairline rules)
- `color.dividerSoft` — quiet outline on `color.settingsPlate` only
- `stroke.hairline` for the width

### Type scale (`text.*`, auto-promotes on phone — never a raw font size)
| Token | Desktop / Phone | Use |
|---|---|---|
| `text.meta` | 11 / 13 | Timestamps, counts, badges |
| `text.label` | 13 / 14 | Control labels, helper copy |
| `text.itemTitle` | 14 / 15 | Scannable row titles |
| `text.body` | 15 / 17 | Reading prose |
| `text.dialogTitle` | 17 / 19 | Modal / sheet / overlay headings |
| `text.sectionTitle` | 19 / 24 | Section headings inside a page |
| `text.pageTitle` | 24 / 28 | Page title (pair with `weight.title`) |
| `text.stat` | 28 / 34 | Metric display figures |
| `text.inputPhone` | 16 / 17 | Phone text inputs (prevents iOS zoom) |

### Radii (`radius.*`; set `["cornerShape"]: corner.squircle` beside it)
- `radius.sm` (4) — badges, compact tags
- `radius.md` (7) — inline code, small chips
- `radius.xs` (2) — keycaps, hairline chips
- `radius.control` (12) — inputs, selects, selectable list rows
- `radius.lg` (14) — segmented tracks, medium panels, tooltips
- `radius.popup` (16) — floating popovers, menus, PiP/hover cards
- `radius.xl` (18) — cards (`Card`)
- `radius.xxl` (22) — card containers (`SettingCard`, dialogs)
- `radius.capsule`: squircle pill. `radius.pill` without the squircle: true pill or circle (labelled `Button`, avatars, dots). Small icon-only buttons are `radius.control` squircles, as icon-only `Button` is.
- Keep nested corners concentric: `inner radius + padding ≈ outer radius`.

### Shadows (`shadow.*`)
- `shadow.xs` — controls resting in the page (toolbar buttons, filter chips)
- `shadow.sm` — compact floating controls (pills, segmented knob)
- `shadow.md` / `shadow.ringMd` — menus, popovers, floating cards
- `shadow.lg` / `shadow.ringLg` — modals, palettes, large overlays
- The `shadow.ring*` steps already include a 1px hairline ring in `--smooth-ring-color`. **Never add a border on top of a `shadow.ring*` element.**

---

## Writing StyleX

- Import every value from `ui/tokens.stylex.ts`: `color.*`, `space.s<px>`, `controlHeight.sm/md/lg/touch`, `radius.*`, `text.*`, `weight.*`, `opacity.*`, `focus.*`, `motion.*`, `shadow.*`, `media.*`. A raw `31`, `"9px"` or `"#fff"` inside `stylex.create` fails `stylex-raw-value`.
- Gate hover behind `media.hover` (`":hover": { default: null, [media.hover]: value }`).
- A primitive exposes `xstyle?: StyleXStyles<{ margin…, flex…, width… }>` for placement only. A change of look is a named variant prop on the primitive, in `ui/`.
- Never pass StyleX through a primitive's `className`; never bump specificity with `!important` or selector tricks.
- No utility classes: `utility-class` in `bun scripts/ui-audit.ts` counts them at a budget of 0. A class name left in markup is a hook declared in `styles/`.

On a `<Button>`, place it with `xstyle` and pick its look with `variant` / `size`.

---

## Never write these (caught by `bun scripts/ui-audit.ts`)

| Don't write | Write instead |
|---|---|
| A raw length or colour in `stylex.create` (`"11px"`, `"#fff"`, `rgba(…)`) | A token from `ui/tokens.stylex.ts`, or a new named step there |
| A solid surface as a hover (`":hover": color.raised`) | `color.hover` / `color.pressed` |
| A utility class (`className="flex gap-2"`) | `stylex.create` in the file |
| A reveal that waits for an ancestor's hover | Show the action; keep a deliberate one with `// ui-audit-keep: <reason>` above its `opacity` |
| Raw `<button>`, `<input>`, `<textarea>`, `<select>`, a hand-rolled overlay | `Button`, `Input`, `Textarea`, `Select`, `Modal` / `ResponsiveDialog` |

---

## Primitive picker (`packages/core/opensession-server/src/frontend/ui/`)

Search `ui/` before creating anything new:

- **Actions**: `Button` (`ui/button.tsx`) — variants `default`, `primary`, `soft`, `ghost`, `overlay`, `success`, `danger`, `warning`, `danger-strong`, `success-strong`; sizes `sm` / `md` / `lg`; supports `icon`, `caret`, `trailing`, `render={<a />}`.
- **State labels (non-interactive)**: `Badge` (`ui/badge.tsx`) — tones `neutral`, `accent`, `success`, `warning`, `danger`, `info`; `soft` (default) or `outline`, optional `dot`. Never use a badge for a clickable control.
- **Containers**: `Card` / `CardList` (`ui/card.tsx`, always borderless); `SettingCard` / `SettingGroup` / `SettingsHeader` / `SettingsGroupLabel` (`ui/settings.tsx`); `SettingRow` / `SwitchRow` / `ValueRow` (`ui/setting-row.tsx`).
- **Page shell**: `PageLayout` / `PageSection` (`ui/page.tsx`) + `PageHeader` / `PageTitle` / `PageDescription` (`ui/page-header.tsx`).
- **Switching / navigation**:
  - 2–4 short exclusive setting options → `Segmented` + `SegmentedOption` (`ui/segmented.tsx`)
  - Page views sitting on a divider → `UnderlineTabs` (`ui/tabs.tsx`)
  - Side-panel views with icons/attention dots → `PlateTabs` (`ui/tabs.tsx`)
  - Long option lists → `Select` (`ui/select.tsx`) or `Menu` (`ui/menu.tsx`)
- **Forms**: `Input`, `Textarea`, `Field` (`ui/input.tsx`), `Switch` (`ui/switch.tsx`), `Checkbox` (`ui/checkbox.tsx`), `Radio` (`ui/radio.tsx`).
- **Overlays**: `ResponsiveDialog` / `BottomSheet` (`ui/sheet.tsx` — modal on desktop, bottom sheet on phone), `Modal` (`ui/modal.tsx`), `Popover` (`ui/popover.tsx`), `Menu` (`ui/menu.tsx`), `Tooltip` (`ui/tooltip.tsx`), `Confirm` (`ui/confirm.tsx`).
- **Async states**: `EmptyState`, `LoadingState`, `Alert`, `ListSkeleton`, `TranscriptSkeleton` (`ui/state.tsx`).
- **Icons**: `components/icons.tsx` only (iconic-pro 24px grid, shared `stroke` object). Never inline raw `<svg>` icons.

---

## Visual taste rules

- **No bordered cards.** A `color.panel` block on `color.page` is already separated by fill and radius. Adding a `color.line` border turns the page into a noisy wireframe form.
- **No double-edges on floating surfaces.** Floating popups/cards use `color.popup`, or `color.popupGlass` with `backdropFilter: "var(--popup-blur)"`, plus `"--smooth-ring-color": color.popupRing` and `shadow.ringMd` — no extra border.
- **Match neighboring chrome.** New elements should sit quietly at the same density, corner radius, and ink weight as the surface they join. If you're pinning or summarizing an existing object (e.g. a user bubble, a tab strip, a PR chip), echo that object's surface rather than inventing a new floating box.
- **Align headings to content, not outer edges.** A section label over a card or list shares the x-coordinate of the text inside the rows below it (`SettingsGroupLabel`'s inline padding matches `SettingRow`'s).
- **Use `weight.title` on headings** (500 in dark, 600 in light) so dark mode headings don't read overly heavy.
- **Copy is short, direct, sentence case, no em dashes.**

---

## Mandatory verification and visual critique loop

Do **not** use `bun scripts/capture-ui.ts` against default port `3850` for uncommitted changes — port `3850` serves the immutable live release, not your worktree.

Instead, use the isolated demo instance from `.agents/skills/verify-opensession/`:

```bash
export RUN_ID="ui-$(date +%Y%m%d-%H%M%S)-$$"
./.agents/skills/verify-opensession/bin/verify-opensession launch "$RUN_ID"
./.agents/skills/verify-opensession/bin/verify-opensession doctor "$RUN_ID"

# Capture all 4 frames (desktop + phone × dark + light)
./.agents/skills/verify-opensession/bin/verify-opensession visual-check "$RUN_ID" \
  --route /your-route --prefix feature-after
```

Need a live reference for how Open Session primitives look? Open `/design-system` on the same isolated run:

```bash
./.agents/skills/verify-opensession/bin/verify-opensession visual-check "$RUN_ID" \
  --route /design-system --prefix design-system --full-page
```

After capturing, **open all 4 PNGs with the `read` tool** and run this critique before finishing:

1. **Theme parity (dark & light):** Are surfaces monotonically lifted in both themes? Does anything look muddy, invisible, washed out, or harshly outlined in light mode or dark mode?
2. **No accidental borders / double rings:** Did any card, tile, or floating element pick up a harsh `currentColor` border or a border on top of a `shadow.ring*`?
3. **Alignment & rhythm:** Do headings line up with the content below them? Are row baselines, icon centers, and gap rhythm consistent with neighboring UI?
4. **Concentric corners:** Do inner elements have smaller radii than their container (`inner + padding ≈ outer`)? Are pills/cards squircles rather than mismatched sharp rectangles?
5. **Hierarchy & quietness:** Does the new element blend into its surrounding surface instead of shouting with excess elevation, bright borders, or extra wrapper boxes?
6. **Phone layout (390×844):** Are touch targets at least 44px? Is there zero horizontal overflow, awkward wrapping, or clipped text? Is there a clear way to dismiss dialogs/sheets?
7. **Interactive states:** If the feature has empty, loading, error, hover, or open-menu states, capture and check those too.

If any item fails, fix it, re-capture, and re-inspect. Run `cleanup "$RUN_ID"` when finished and include the before/after proof (`OPENSESSION_COMPARE` / `OPENSESSION_IMAGE` + `publish_walkthrough`).
