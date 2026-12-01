/**
 * The support conversation's surfaces — a Plain thread as it renders in the
 * ticket pane, the workspace Conversation tab and the swipe deck.
 *
 * Every block here used to be drawn inside a hairline: a message, a note, an
 * attachment and each action all carried a box of their own, so a thread was
 * four nested outlines deep on a page whose only job is to be read.
 * `src/frontend/AGENTS.md` has the rule — a block sitting on its own fill is
 * already separated from the page, and an edge around it adds a second one. So
 * a message is a plate, a note takes the yellow wash the transcript already
 * gives a team note (lib/tinted-surface.ts), and the actions are the Button
 * primitive at its quiet weight.
 *
 * Both sides read the way a Channels message does: an avatar, a name, then
 * the words, with no surface. Plating both sides put two facing walls of grey
 * down the page, and a bubble for our side made a support thread read as a
 * chat between two people rather than as a record read top to bottom.
 */

/** A message: the speaker's avatar beside the head and the message, the way
 *  a Channels message sits (components/channels/ChannelMessageRow.tsx). */
export const plainEntryRow = "flex gap-3";

/** The speaker's picture, a squircle tile like a Channels message's, nudged
 *  down so its top meets the name's cap height. */
export const plainEntryAvatar = "mt-0.5 rounded-md";

/** An internal note's words. Washed rather than plated, so it reads as an
 *  aside on the thread instead of another message in it. The wash itself is
 *  inline: `color-mix` on a token can't be a compiled utility. */
export const plainEntryNote = "flex flex-col gap-1 rounded-xl px-4 py-3";

/** The name / channel / time line over a message. */
export const plainEntryHead = "flex flex-wrap items-baseline gap-x-2 gap-y-0.5";

/** Who spoke, at the reading size, bold: a Channels message's name. */
export const plainEntryName = "text-body font-bold text-fg";

/** Channel and time, in one faint run: two separate spans read as two facts
 *  when they are one aside. */
export const plainEntryMeta = "text-meta text-faint tabular-nums";

/** The message itself, at the transcript's reading size — this is the page's
 *  content, not a preview of it. Rendered markdown, the same as a session
 *  message: a customer writing `**test**` means it, and a pasted stack trace
 *  belongs in a fence rather than in the prose. `breaks: true` on the shared
 *  renderer (lib/markdown.ts) keeps an email's hard line breaks, which is why
 *  this no longer needs `whitespace-pre-wrap`: that would double every one. */
export const plainEntryBody =
  "markdown break-words text-body leading-relaxed text-fg " +
  "[&>:first-child]:mt-0 [&>:last-child]:mb-0";
