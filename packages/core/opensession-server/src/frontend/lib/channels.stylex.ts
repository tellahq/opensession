import * as stylex from "@stylexjs/stylex";

/**
 * The Channels, inbox and support area's own measures and markers: lengths
 * only this area lays out against, which the shared scales in
 * ui/tokens.stylex.ts do not carry. Each group says what it measures.
 */

/** The notification inbox (lib/inbox-classes.ts): the bell's popover and the
 *  Inbox page's rows. */
export const inboxScale = stylex.defineConsts({
  /** The popover: wide enough for a title and its second line, and never
   *  taller than the window leaves under the bar. */
  popupWidth: "420px",
  popupMaxHeight: "min(640px, calc(100vh - 96px))",
  /** Where a row's separator starts: past the 32px picture and its gap, so
   *  the rule runs under the text rather than the picture. */
  ruleStart: "56px",
  ruleStartPhone: "58px",
  /** A phone row's swipe actions: as wide as the drag has pulled them. */
  swipeReadWidth: "var(--swipe-read-w, 0px)",
  swipeDoneWidth: "var(--swipe-done-w, 0px)",
  swipeOffset: "translateX(var(--swipe-x, 0))",
  /** The kind badge rides 4px past the picture's corner. */
  badgeBleed: "-4px",
  /** The gap around a badge is cut out of the picture under it: a hole
   *  centred on the badge, 1.5px wider than it. */
  avatarCut:
    "radial-gradient(circle at calc(100% - 4px) calc(100% - 4px), transparent 9.5px, #000 10px)",
  /** The bell's unread dot, cut out of its shoulder the same way. */
  bellCut:
    "radial-gradient(circle at calc(100% - 4px) 4px, transparent 5.5px, #000 6px)",
});

/** The popover's list: its rows take the menu's row shape inside it. */
export const inboxPopupListMarker = stylex.defineMarker();
/** An inbox row's `<li>`: its first-child and previous-sibling state hides
 *  the row's separator. */
export const inboxRowItemMarker = stylex.defineMarker();
/** An inbox row: its hover and focus fade the time for Done, and its
 *  `data-unread` sets the title a weight up. */
export const inboxRowMarker = stylex.defineMarker();

/** A Plain ticket (components/PlainThreadPanel.tsx and the Support pages). */
export const plainScale = stylex.defineConsts({
  /** An inline screenshot in a message, capped so it stays a thumbnail. */
  attachmentMaxHeight: "220px",
  /** The bar's error line beside the ticket's commands. */
  errorMaxWidth: "160px",
  /** A long internal note, folded: its foot fades out. */
  noteFoldMask: "linear-gradient(to bottom, #000 60%, transparent)",
  /** A ticket menu's loading or empty line: the wider menu step. */
  menuWide: "240px",
  /** An assignee's picture in a menu row, and the blank that stands in
   *  for it on Unassign. */
  menuAvatar: "18px",
  /** The phone queue's one scroll: clear of the floating bar on top and of
   *  the home indicator below. */
  phoneListTop: "calc(var(--header-h) + 8px)",
  phoneListBottom: "max(24px, env(safe-area-inset-bottom, 0px))",
  /** A phone ticket's one menu, kept clear of the screen's edges. */
  phoneMenuMaxWidth: "min(300px, calc(100vw - 24px))",
  /** A queue row's right-click submenu: the current value at its end. */
  shortcutValue: "120px",
  /** The queue's assignee name beside a ticket. */
  assigneeMax: "140px",
  /** The queue's label filter menu. */
  labelMenuMaxHeight: "min(480px, 70vh)",
  /** The same list as a ticket's context submenu. */
  labelSubmenuMaxHeight: "min(420px, 70vh)",
});

/** A Support queue row: its name and subject brighten with its hover and its
 *  `data-active` (the open ticket). */
export const supportRowMarker = stylex.defineMarker();

/** The Support swipe deck (components/SupportTinder.tsx). */
export const tinderScale = stylex.defineConsts({
  /** The deck and its action row: one ticket's reading width. */
  deckWidth: "640px",
  /** The next card's peek hangs this far under the top one. */
  peekBelow: "-6px",
});

/** The Channels place (components/channels/). */
export const channelScale = stylex.defineConsts({
  /** A call's faces overlap by this much. */
  faceOverlap: "-4px",
  /** A message's picture in a feed workspace's Slack pane. */
  paneAvatar: "28px",
  /** Your picture on the phone list's You row (YouMenu). */
  youAvatarRow: "28px",
  /** The emoji picker: nine ~36px cells and their gaps, inside the window. */
  emojiPopupWidth: "356px",
  emojiPopupMax: "calc(100vw - 16px)",
  emojiGridMaxHeight: "320px",
  /** A workspace emoji's image in the picker: a standard glyph's size. */
  emojiPickerImage: "1em",
  /** Bold in the composer's styled layer: drawn thicker without getting
   *  wider, so the text still lines up with the caret above it. */
  draftBold: "0.035em 0 0 currentColor",
  /** A person's presence dot hangs 2px off their photo's corner, cut out
   *  of the sidebar by a 2px ring. */
  presenceBleed: "-2px",
  presenceRing: "0 0 0 2px var(--sidebar-bg)",
  /** The same cut, out of the page (your own picture, on the phone list). */
  presenceRingPage: "0 0 0 2px var(--bg)",
  /** The same cut, out of a desktop dialog's raised panel. */
  presenceRingRaised: "0 0 0 2px var(--bg-raised)",
  /** A long message folds to about 24 lines until "Show more", as Slack's. */
  longMessageMaxHeight: "36em",
  /** Its last lines fade out, so the cut reads as more to come. */
  longMessageFade:
    "linear-gradient(to bottom, black calc(100% - 3em), transparent)",
  /** A sidebar section's caption: the lane caption's height. */
  captionHeight: "var(--sidebar-cap-h, 28px)",
  /** The pad that puts a caption or a note back on the rows' rail. */
  railPad: "calc(var(--sidebar-icon-left, 16px) - var(--sidebar-nav-x, 10px))",
  /** A thread beside its conversation on a desktop. */
  threadWidth: "min(420px, 42%)",
  /** The phone list clears the floating top bar. */
  belowHeader: "var(--header-h, 0px)",
  /** The join prompt's words wrap above Join below this width. */
  joinTextBasis: "240px",
  /** A picture in a message: at most 480 wide and 360 tall. */
  pictureMaxWidth: "min(100%, 480px)",
  pictureMaxHeight: "360px",
  /** A message's "3 replies" line. */
  repliesMaxWidth: "600px",
  /** A message on its way to Slack, dimmed. */
  pendingOpacity: "0.6",
  /** An author's photo under the pointer: a touch lighter. */
  avatarHover: "0.9",
  /** A channel draft grows with its lines up to this, then scrolls. */
  draftMaxHeight: "40vh",
  /** Inline code and a custom emoji, sized to ride in a line of text. */
  inlineCode: "0.88em",
  inlineEmoji: "18px",
  /** Message text's weight: a session's chat prose's (.markdown). */
  proseWeight: "450",
  /** The image viewer's header, and its pager clear of the home indicator. */
  viewerHeaderMin: "56px",
  /** A file card in a message, and how much of a document's first page it
   *  shows. */
  fileCardMaxWidth: "360px",
  filePreviewMaxHeight: "240px",
  viewerPagerBottom: "max(6px, env(safe-area-inset-bottom))",
  /** A custom emoji sits on the text's bottom edge. */
  inlineEmojiAlign: "text-bottom",
  /** A Channels dialog on a desktop, and the narrower link dialog. */
  dialogWidth: "480px",
  dialogNarrowWidth: "440px",
  /** The jump-to-date dialog: one field and two buttons. */
  dialogCompactWidth: "360px",
  /** A dialog's list: members, people, conversations. */
  dialogListMaxHeight: "360px",
  /** The details dialog's bookmarks and pins. */
  pinsMaxHeight: "440px",
  /** A person's profile card, kept clear of a phone's edges. */
  /** Where a message's text starts: past the avatar gutter. */
  messageText: "64px",
  /** From a message card's edge to its messages' photos: the card's 4px of
   *  air and the row's own 20px. */
  cardMessageInset: "24px",
  /** The search box before the sort control wraps under it. */
  queryBasis: "240px",
  /** A drafts row runs 12px past its list on each side, so its wash lines
   *  up with the page's other rows. */
  draftRowWidth: "calc(100% + 24px)",
  /** Room kept at a drafts row's end for its action. */
  draftActionRoom: "48px",
  personCardWidth: "320px",
  personCardMaxWidth: "calc(100vw - 24px)",
});

/** A huddle's dock (components/huddle/). */
export const huddleScale = stylex.defineConsts({
  /** Where the dock rests on a desktop: dragged, then held by
   *  useDockPlacement in `--dock-right` / `--dock-bottom`. */
  dockRight: "var(--dock-right)",
  dockBottom: "var(--dock-bottom)",
  /** A phone's dock sits clear of the tab bar and the home indicator. */
  dockBottomPhone: "calc(5.5rem + env(safe-area-inset-bottom))",
  dockWidth: "320px",
  /** Wider while it shows a shared screen. */
  dockWidthWatching: "420px",
  /** A member's name beside their face. */
  memberNameMax: "96px",
  /** The ring round a member's face: a 1px cut in the dock's colour, then
   *  2px of green while they speak. It follows the avatar's own corner. */
  avatarRadius: "calc(32% * var(--rp))",
  ringQuiet: "0 0 0 1px var(--bg-raised), 0 0 0 3px transparent",
  ringSpeaking: "0 0 0 1px var(--bg-raised), 0 0 0 3px var(--green)",
  /** The chat's scrollback. */
  chatMaxHeight: "220px",
  /** A shared screen: your own small preview, the large view's cap, and the
   *  black a video letterboxes on. */
  ownPreviewWidth: "96px",
  largeVideoMaxHeight: "78vh",
  screenBackdrop: "#000",
});

/** A channel message row: its hover and focus show the gutter time, the
 *  add-reaction pill and the action bar. */
export const channelMessageMarker = stylex.defineMarker();
/** A message's "3 replies" line: its hover swaps when for "View thread". */
export const repliesMarker = stylex.defineMarker();
/** A code block in a message: its hover shows Copy. */
export const codeBlockMarker = stylex.defineMarker();

/** An app's blocks and link previews in a message (components/channels/RichContent.tsx). */
export const richScale = stylex.defineConsts({
  /** A card or a run of blocks: one message's reading width. */
  cardWidth: "640px",
  /** A post on X in its own frame. */
  postWidth: "552px",
  /** A video: a tall one stands this narrow, a wide one fills up to this. */
  tallVideoWidth: "256px",
  wideVideoWidth: "480px",
  /** The well a video plays on. */
  codeWell: "var(--code-well)",
  /** The play button over a video's still, and how much it grows. */
  playDisc: "56px",
  playGrow: "1.05",
  /** A thumbnail beside a card's text. */
  thumb: "72px",
});
/** A video's still: its hover grows the play button. */
export const playMarker = stylex.defineMarker();
/** A quoted excerpt of a message (the forward dialog): its links, tags and
 *  code take the excerpt's dim ink instead of their own. */
export const slackMutedMarker = stylex.defineMarker();
