---
name: systemize
description: Turn a one-screen UI note ("this empty state is not good", "these buttons should be round", "doesn't fit the rest of the app") into a fix for the whole pattern. Fixes the screen, finds every other copy, moves the shape into the shared primitive, records the ruling in docs/design-system.md, and adds an audit signal so it cannot drift back. Use for any web UI feedback about how something looks or behaves, especially a screenshot with one line.
argument-hint: "[<the note, or nothing to use the current request>]"
---

# Systemize

`/systemize → fix this screen → name the pattern → fix every copy → primitive → ruling → guard`

A note about one screen is almost always a note about a pattern. The same
empty state, loading state, corner, header or sidebar label is drawn in other
places, often differently. Fixing only the screen in front of you means the
next session meets the same problem somewhere else and the person reviewing
says it again. This skill closes that loop.

Read `.agents/skills/opensession-ui/SKILL.md`, the frontend `AGENTS.md`, and
the `## Patterns` section of `docs/design-system.md` first. The Patterns
section holds the rulings already made; follow them, do not reopen them.

## 1. Fix the screen in front of you

Find the component behind the screenshot or route. Make the change the note
asks for, using the primitive and rulings that already exist. If a ruling
covers it, the fix is to apply that ruling here.

## 2. Name the pattern

Say, in one line, which pattern this is: page, empty, loading, window and
corners, sidebar and chrome, popups and overlays, or a new one. Write down
the rule the note implies in terms a later change can check ("a page-sized
empty state rests just above the middle", not "make it nicer").

If the note is vague ("this ui can be better", "doesn't fit"), compare the
screen with the closest surface that already looks right, list the concrete
differences (surface, title size, spacing, corner, primitive), and say which
neighbour you are matching.

## 3. Find every other copy

Search for the other places that draw the same pattern:

- `bun scripts/ui-audit.ts --files <signal>` when a signal already counts it.
- `rg` for the primitive, its props, and the hand-rolled shapes that stand in
  for it (`<LoadingState>Loading`, a bare `text-faint` "No … yet" line, a
  hand-written radius).
- Capture the routes that use it with `verify-opensession visual-check`.

Report the count. If there are many, fix them in this change when they are
mechanical; otherwise fix the ones on the same surface and list the rest.

## 4. Move the shape into the primitive

The difference belongs in `src/frontend/ui/`, not at each call site. Extend
the primitive with a small, general variant or placement, or change its
default, so every caller gets the fix. A call site should not need a
className to look right.

## 5. Record the ruling

Add one dated line under the pattern in `docs/design-system.md` → `Patterns`.
Update or remove a ruling it replaces rather than leaving both. Keep it in
this repository's terms: no names, no private context.

When the person picks between options ("go with B"), the pick is a ruling.
When they say a direction ("small is often better"), that is a ruling too.

## 6. Add the guard

If the drift can be detected in source, add a signal to
`scripts/ui-audit.ts` with a test in `scripts/ui-audit.test.ts`, and set its
budget in `scripts/ui-audit-budget.json` to the count on a clean tree. The
budget only goes down. Mention the signal in the ruling. If it cannot be
detected statically, say so in the ruling and add the route to the visual
check instead.

## 7. Prove it

Capture before and after for this screen and at least one other place the
pattern changed, desktop and phone, dark and light. Run `bun run check`.

## Report

Lead with what changed for the person. Then one short block:

- **Pattern:** the name and the ruling as written in the doc.
- **Also fixed:** the other places, or how many are left and where.
- **Guard:** the audit signal and its budget, or why there is none.

## Working beside other sessions

Several sessions often work on the same pattern at once. Before step 4,
check whether another running session owns it (`list_sessions`, or
`search_history` for the primitive name). If one does, send it your ruling
and the copies you found with `send_to_session` instead of changing the
primitive in parallel.
