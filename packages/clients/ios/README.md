# Open Session native app

A shared native SwiftUI client for an Open Session server on iOS 26+ and macOS
26+. The deployment default is the `OS1DefaultServerURL` Info.plist value
generated from `project.yml`; users can override it in Settings. The v0.1
client can sign in with a token, show live sessions, stream an agent's work,
send prompts, and answer blocking questions.

Pure SwiftUI with SwiftStreamingMarkdown for CommonMark/GFM rendering. See
`project.yml` for the authoritative deployment targets.

## Features (v0.1)

- **Sessions list:** reads the web sidebar's own server-scoped projection
  (`GET /api/sessions?view=sidebar&…&prsFrom=1`, `OS1API.sessions(scope:)`)
  and keeps it current the way the web does: the app socket subscribes with
  that query (`sessions_subscribe`) and applies pushed `session_row` /
  `session_row_removed` frames in place (`SessionRowFeed`), re-reading on
  reconnect, on pins/workspace changes and on a 60s fallback clock (5s while
  no socket is live);
  flat single-line workspace rows with live/PR status marks and a running-time
  ticker, larger mobile type, and the web client's warm dark palette. Inbox
  keeps Active work in stable creation order with a nearby Snoozed shelf,
  sharing `/api/snoozes` with the web sidebar. Activity restores Merged, Needs
  action, Recent, Yesterday, and Earlier (idle rows whose PR merged collect in
  Merged at the top, as on the web); Status remains the dynamic lane view. Group
  by project is an independent switch for all three modes. The
  compact toolbar search/filter finds session metadata (title, repository,
  branch, workspace name) with the web's typo-tolerant matcher
  (`Models/FuzzyMatch.swift`, a port of `shared/fuzzy-match.ts`, scored off
  the main actor by `SidebarSearch`) and conversation text through
  `/api/sessions/search`. A hyphenated term such as `pi-durable` is a phrase
  of adjacent words. The Mac command palette and the `@` palette's people
  rows rank by the same scorer; the palette lists conversation-only hits,
  live and archived, in the server's order under "In conversations",
  between live and archived metadata matches. iOS long-press actions
  include details, rename, sharing, pull request, pin, hide, Snooze/Unsnooze,
  and Archive. Swipe right pins; swipe left offers Snooze and Archive.
  Pinned rows are lifted into a Pinned band at the top in the user's own order,
  sharing `/api/pins` with the web sidebar. Pinning is quick access rather than
  a status, so a pinned row also stays in its normal band below, and archiving
  a row drops its pin. Hiding is the personal counterpart to archiving (which
  is global): it drops the row from THIS user's sidebar — here and in the web
  one, sharing `/api/hides` — while the session keeps running for everyone else.
  A hidden row comes back while one of its sessions is blocked on a question,
  prompting in a session clears its hide, and search ignores hides, so a hidden
  row stays findable and its menu offers "Restore to sidebar". The row menu
  (phone and Mac) offers one membership action, decided by the "me" lens's own
  rule (`PeopleLens.membership`): "Hide from sidebar" for a row your sidebar
  already holds (your own or spawned work, a claim, a mention, a collaborator
  entry), "Keep in sidebar" for any other row, which claims it into
  `/api/lanes` like the web, and "Restore to sidebar" for a hidden one. A Mac
  session row hides under its workspace's key, as the web draws it. An open
  session outside your sidebar offers the same claim from its native action
  surface as "Add to sidebar".
  A row's menu also adds or removes workspace collaborators
  (`/api/workspaces/:id/collaborators`): a collaborator gets the workspace in
  their own lanes and teammate lens, its review requests are not asks of them,
  and they are never offered "Add to sidebar" for it. Rows in Inbox's Active
  section can be dragged or moved up and down into the account's
  `active-order` ui-pref, and tinted with a swatch stored as `row:<row key>`
  in the shared `/api/tab-colors` map, drawn in the platform's system colours.
  Next chat jumps only to your own unread work, and PR review runs
  (`bks-ghpr-…-review` / `-adversarial`) take no tab unless opened directly.
  A claim, snooze or hide made on another client lands here without a
  foreground: the server's `user_map_changed` frame names the map, the
  matching store re-reads it (`UserMapSync`), and the list refetches its rows.
  Each store orders its re-reads (`HydrationClock`): a slower, older GET, or
  one begun before a write this client confirmed, is dropped rather than
  applied over the newer map, and a write's own response is installed only
  when no re-read began after the write started (the server broadcasts the
  frame before it answers the PUT); otherwise the store re-reads.
  Unread rows
  read like the web sidebar's, off the same shared store (`/api/reads`): a row
  whose sessions carry activity past your last read goes semibold at full label
  strength instead of the usual dimmed medium, and reading a session here clears
  it in the browser too. Only sessions you have opened can be unread — the mark
  means "new since you read it", not "never seen". In Inbox mode, unread
  finished work from today or yesterday joins the Needs you band beside
  questions and mentions, and the row you open keeps its band until you open
  another, like the web sidebar.
  Teammate @-mentions use the server's durable `/api/mentions` store: they admit
  cross-owner work to My sessions, lift its workspace into Needs you in Inbox
  mode, and show the sender's face with an @ badge. Opening the session clears
  the mention across the native and web clients.
- **Inbox** — the server's notification inbox (`/api/notifications`): review
  requests and results, mentions, workspace invites and Desk reminders, one row
  per subject, with read and done state shared with the web. A bell in the top
  bar (iPhone) or sidebar header (Mac) opens it; rows swipe or right-click to
  read, unread, done or back. Opening a row marks it read and routes it to its
  session, workspace or PR session (or the web for anything else); reading a
  session marks its row read. Which kinds alert is an account setting under
  Settings → Notifications; banners, sound, when to notify and the icon badge
  (the inbox's unread count) stay on the device. A banner only comes from a
  live `notification` socket frame the server marked as alerting, so reconnects
  and relaunches never replay one. Agent runs and questions do not notify.
- **Add project** (`AddRepositoryView`, `RepoRegistration`) — the sidebar
  filter panel's last row opens Clone repository, Local folder (a checkout
  already on the server, by path) or New repository directly, the same flow
  Settings → Repositories pushes. Every registration is confirmed, runs one at
  a time, shows the server's own error inline, and refreshes the sidebar's
  project bands when it lands.
- **Feed** (iOS) — recent merged pull requests and commits in one page, with
  person and project filters.
- **Tasks** (iOS) — the shared `/api/todos` list, with actions to add, complete,
  reopen, and drop tasks.
- **Catch up** (`CatchUpView`, `CatchUpDeckView`, `CatchUpCardView`,
  `CatchUpQueue`, `CatchUpViewModel`) — a card deck over everything unread,
  opened from the bottom toolbar beside the Desk; an unread queue uses the
  filled accent icon. Filter and New Session remain top-right controls. One
  card per unread
  _workspace_ (the same grouping the list shows,
  built by `CatchUpQueue` from the shared `/api/reads` marks with the web
  deck's rules: yours, not archived, not an automation, not the Desk). The card
  renders the workspace's main chat with a compact title, state and repo header,
  an expand control, and an inline reply field delivered through the `Outbox`.
  Full-width **Archive**, **Keep unread**,
  and **Mark as read** buttons sit below it; swipe left still archives and swipe
  right still marks read. The whole stack is a function of one horizontal drag value: tilt,
  stamp, tint, and how far forward the card behind has come, so a half-swipe
  reverses continuously; release uses Apple's
  momentum projection to decide, then hands the finger's velocity to the
  spring. Every decision is undoable for six seconds from the top bar. The queue is frozen
  once built, and `settle` waits for both the sessions list and the read marks
  before it is willing to say "All caught up".
- **Reports** (`ReportsView.swift`, `Report.swift`) — an optional row in the
  iOS tools band. It starts hidden when the account has no explicit tools
  preference. When enabled and at least one automation has published, it opens
  one row per automation, selecting its newest document first and keeping older
  documents in that document's own bar.
- **Tool visibility** (`SidebarTools.swift`, `SupportLocation.swift`) — Feed,
  Tasks, Catch up, and Reports use the account's `sidebar-hidden-tools` ui-pref,
  which the web sidebar writes as well. Support combines that tool preference
  with `sidebar-hidden-feeds` as one sidebar / page / off choice, with
  the sidebar winning any older state where both are visible. A missing tools
  value means the shared defaults. Ids this app has no screen for ride the
  value untouched so a change here never disturbs the browser. Long-press a
  visible row to hide it; Appearance restores it.
- **Session view:** live transcript over the `/ws` WebSocket, grouped into
  turns the way the web viewer groups them: **question → folded work → answer →
  footer**. A turn's tool calls and the narration between them collapse behind
  one quiet gray header that says only `Worked for 12s`; opening it shows the
  steps and changed files flush under it, with a hairline closing the fold. The step count,
  failures and line changes head the open fold only when calls render flat;
  grouped tool rows already carry their own. The
  turn's final answer escapes the fold and renders as a normal message. An agent's
  opt-in status line (`◷ **CI**: Running`, later `✓ **CI**: All checks
passed`, the whole message and nothing else) draws as one compact row per
  task: it sits at the latest update, whatever its topic, and takes in the
  check-back fold beside it, so earlier updates and that work are one tap
  away (`Models/ProgressUpdates.swift`, mirroring the web). Once the task
  ends in an ordinary answer, its work, statuses and check-backs fold into
  one `Worked for …` row above that answer. A human message,
  a review handoff or a team note starts a new row; blockers, questions and
  anything with extra prose or attachments stay ordinary messages, and the
  stored transcript is unchanged. An answer's footer carries no touched-file
  chips: its ⋯ menu lists the changed files and opens each diff, and the
  Changes panel has the whole set; only assets the turn wrote keep chips. Comment
  threads sit beside that timeline without entering the agent context: a
  thread with no passage is a team note in the timeline (the yellow composer
  mode posts one), and a thread on a passage shows as a quoted chip under the
  row that holds it. Select text and choose Comment to start one. Threads take
  replies, an assignee, resolve and reopen, `@agent` side answers and Send to
  session; a resolved note folds to one line, and a long thread opens in a
  sheet (medium/large detents on iPhone) with its reply box pinned. Unsent
  comments survive the sheet or the session remounting (`CommentDrafts`). A
  `?thread=` link from the inbox or a banner opens that thread and scrolls the
  transcript to it (`ThreadFocus`). Draft lines starting with `>` render
  dimmed, markers fainter, so a quoted passage (an Ask about this note) reads
  apart from the question; only colour changes, on the field's own text view.
  Tool rows use the server's presentation metadata for canonical names,
  humanized MCP server/tool labels, glyph families, summaries and ±lines; the
  native derivation remains as an older-server fallback. A row is one plain
  phrase beside its glyph (`Read ToolCallRow.swift`, a shell call's command,
  `Publish walkthrough`), never the tool name plus its arguments; see
  `ToolRowTitle`. Expanding one renders
  the tool's own shape: a unified diff
  for an edit, the command for a shell call, file content for a write.
  A running turn's header and a run's running step say what is happening in
  plain words (`Running a command`, `Reading a file`), the same wording as the
  web, rather than the raw tool name.
  Routine calls fold into one run named by what it did
  (`Ran 3 commands, read 2 files`), a lone call included (`Ran 1 command`),
  and consecutive edits to the same
  file into one row — the path once, the summed ±lines, and a `×3` count —
  both opening to the individual calls. The shared Thinking messages preference
  shows none, all, or only the newest provider reasoning row, with Latest as the
  default. A reasoning row is one step like a tool row: a lightbulb,
  `Thinking` and one line of what it was about, opening to the full trace
  (open by default under Tool calls · Open). The row at the end of a running
  turn is the pulsing dot and the run's elapsed time from `0s`; the phase
  (`Working`, or `Thinking` while the turn ends on an open thought) is read
  to VoiceOver only.
  Transcript videos stream inline on both platforms. Tool-result screenshots
  and recordings marked as featured stay visible when their work fold closes,
  while incidental media remains inside the producing tool row.
  A `Task` row opens the sub-agent's own transcript in a sheet (polled while
  the worker runs, via `GET /api/sessions/:id/subagent/:agentId`), and a
  changed file in the footer's ⋯ menu opens that file's diff for the turn. A published
  walkthrough (demo recording, writeup, before/after stills) renders as a card
  under the turn that published it. A `suggest_task` proposal renders as a
  card under its work fold, open or shut: Start session creates the session
  (one request id per proposal, so retries never duplicate it) and opens it,
  the pencil opens New Session prefilled. A started card stays closed on this
  device, keyed by proposing session and transcript entry
  (`StartedSuggestedTasks`). `bks-…` session ids in agent output become
  links labelled with the referenced session's title, and tapping one opens
  that session in the app (falling back to the web app for a session this
  client hasn't polled).
  Long answers clamp with `Show full message · 12 KB` (wire-clamped entries
  refetch on demand), system events are toned by severity, and a floating pill
  offers the way back down — reading `New messages` when output arrived while
  you were scrolled up. Switching away from a session you were reading and
  back reopens it on the same passage (the block at the top and its offset,
  kept in memory per account, server and session, for the 200 most recent);
  leaving at the latest message reopens there and keeps following. Folders
  connected from someone's own computer show as chips above the composer
  with their device, read-only and offline state; the person who connected
  one can disconnect it here. Connecting and allowing edits stay on the
  device that holds the folder. On wide pointer layouts, a native rail indexes the
  current person's sent messages; hover previews one and activation jumps the
  transcript to it. It stays hidden on iPhone and compact widths. A selected
  Markdown passage stays highlighted as
  composer context, then rides with the next prompt, team note, or scheduled
  message as a block quote. When the server offers `reply_suggestions`, the
  idle composer shows optional quick-reply chips; choosing one adds its full
  text to the draft for editing rather than sending it. The Personal setting
  shares the web client's `reply-suggestions` account preference. `stream_text`
  provides token-level streaming when Settings → Personal → Preferences → Live
  typing is on; it defaults off. A horizontally scrollable session tab strip
  appears when a workspace/worktree contains multiple sessions. Its history menu
  queries only that workspace's closed siblings and restores one directly into
  the strip. A workspace down to one session draws no strip, so that history
  moves to the Closed sessions submenu of the session's overflow menu, which
  reopens a row the same way. On macOS, where the sidebar is the live-session
  switcher, the same scoped history lives in the selected session's toolbar
  instead. On iOS, the session actions menu sits in the navigation bar beside
  the title, and its Archive workspace item archives the workspace and opens
  the next unread session. With the Next chat preference on, a Liquid Glass
  action bar floats above the composer holding the Next button. On iOS the
  quick-reply row over the composer leads with the session's next step
  (`Views/SessionNextStepRow.swift`, derived in `Models/SessionNextStep.swift`
  like the web's `SessionNextStep`): the worktree's `+N −N` or the PR's number
  and headline, then one action (Create PR or Ship with alternatives behind a
  chevron, Fix checks, Resolve, Address feedback, Push, Pull, Merge,
  Auto-merge, Archive), the agent's PR review, Open portal and the assets.
  The actions
  menu carries New session in workspace, worktree details, the pull request
  panel, Add to sidebar when needed, rename,
  share, hide or restore, and archive, matching the sidebar row's long-press
  menu. The model settings menu (the toolbar's slider control on macOS, nested
  in the actions menu on iOS, and the composer's model name) has the web
  menu's shape: five models, the account's recent picks (the synced
  `recent-models` pref, which picks here also write) filled from a curated
  list (`Models/TopModels.swift`, mirroring the web's), in the order the account dragged them into on the web (the
  synced `top-model-order` pref, read-only here), More models with the rest
  grouped by provider, Effort, Speed, and an Options submenu. The new-session
  model chip and worktree details list models the same way
  (`Views/ModelMenuRows.swift`). Options holds a Weekly remaining row: what is
  left on the account the current model will run on, over a breakdown of every
  subscription account you can spend, yours first and then the shared pool,
  each with its refill day. Choosing one for the current model's pool pins it
  for the session through `/account`. Its Show usage bar switch (also in
  Settings → Preferences) is the account's synced `usage-bar` pref: when on,
  a strip above the composer shows context, spend, the account's 5-hour and
  weekly limits and which account the session runs on. The composer has no
  other usage readout: Conversation usage sits in the model menu. Context
  readouts (Conversation usage, the strip's detail) fill toward the
  engine's compaction point and break the prompt down by part (messages,
  summary, system prompt, instructions, tools, MCP tools, skills, Other).
  Completed native sessions can also fork from the current transcript tip
  or a message menu; the composer names the source and opens the new session
  after creation. A bounded cache keeps
  recently visited conversations loaded while their
  off-screen sockets remain disconnected, so returning to a page does not show
  a loading screen. Fenced Markdown, expanded tool inputs and code assets use
  the PWA's GitHub light/dark syntax palette. Native-owned code surfaces show
  plain text immediately while highlighting finishes and keep large files plain.
  ```mermaid fences render as diagrams (see "Mermaid diagrams" below), and
  the rest of the web's block catalog (`docs/blocks.md`) renders natively:
  quick-reply chips that send or fill the composer, collapsible file trees
  whose rows open the Changes panel, placed images and videos under their
  heading with captions, before/after stills (stacked on iOS, a slider on
  the Mac), Swift Charts for a
  Vega-Lite subset, locked artifact/SVG frames, slide decks, palettes, data
  grids, JSON trees, ANSI output, washed diffs, display math, callouts and
  metric cards. Every parser lives in `Models/` and falls back to the plain
  fence when it refuses the source, so a streaming block stays readable.
  JSON trees reject values deeper than 64 levels. Sortable table headers share
  the body column widths and scroll with the rows when the table overflows.
  On iOS, a Markdown table of three or more columns that would only fit as
  narrow wrapped columns scrolls sideways instead, its prose wrapping at a
  readable width; on a phone the scroll area spans the screen edge to edge.

  ```
- **Workspace details**: tapping the session title pushes a native overview
  page onto the conversation's stack (back chevron or edge swipe returns to
  the chat; the sidebar row menu shows the same page as a sheet). It leads with a large title and state pills (run or PR state, +/−
  lines that open Changes), then a merge card (headline such as "Ready to
  merge", reviewers and the checks rollup, base ← head with a merge-method
  menu, and a `SlideToMerge` track: the slide is the confirmation, and a PR
  with conflicts, failing or running checks, a draft or requested changes
  still asks first; VoiceOver activates it as a button). A PR GitHub reports
  as BLOCKED reads "Blocked" or "Review required", slides to auto-merge, and
  keeps Force merge in the method menu; with auto-merge on it reads "Merges
  when ready" and has no slide. A refused merge shows the server's sentence
  on the card. Then a
  Deployments list (the PR's preview environment plus deploy checks such as
  Vercel; a merged PR keeps its preview until production has the merge,
  re-fetching every minute while the session is on screen, then links
  production), and a Demos carousel of the conversation's and assets' pictures and
  recordings, videos first. Below that: repository and branch metadata, local
  git status, changed files, workspace context, document and data assets as
  Files rows, model/reasoning controls, and live remote
  sandbox status. Sandboxed workspaces expose explicit pause, wake, and
  confirmed recreate controls without embedding the web client. A code session
  on this machine gets a Runtime section instead, with "Move to Daytona/Box"
  for the Ready Sandboxes (`POST /api/sessions/:id/sandbox/attach`); the same
  rows sit under Move to Sandbox in the session overflow menu and in a Mac
  toolbar menu. The server's 428 (uncommitted files or unpushed commits that a
  fresh clone would not have) becomes a confirmation with its own sentence and
  a Move anyway. Runner, automation, Ask, repo-less, preparing and materialized
  Sandbox sessions never see the rows. If provisioning fails before creating a
  Sandbox ID, the overflow menu allows another move without reopening the
  session; stale host snapshots still cannot enable a second move. Its Effective
  config section resolves the next turn's model, engine, account, MCP access,
  instructions, and permissions, with the source under every displayed value.
- **Session panels** — on iOS, Assets, individual assets, PR, Changes, Portals,
  Terminal, and Agents open ONE LEVEL DEEPER on the stack that is already there,
  not as tabs and not as sheets: the chevron and the edge swipe are the way
  back, and nothing is left open to close later. Portals opens and controls
  exposed services. Terminal creates a new shell in the session's worktree and
  closes it when the panel disconnects. A `SessionPanel` names the kind;
  `SessionPanelView` draws it, so a new kind lands in every host at once. Pushed through the `openPanel`
  environment action from the transcript and the overflow menu, and directly
  by the overview page's own rows, which push one level deeper so the chevron
  comes back to the overview.
- **Agent runs**: the Agents panel reads every workflow a session started and
  updates each run immediately from `workflow_update` socket frames. A 3-second
  poll remains while a run is live for compatibility with older servers.
- **Action cards** — when the agent needs a person, the session ends with a
  card: register, replace or delete a keychain credential (the secret goes
  straight to the keychain over HTTP, never to the agent), answer a keychain ask for a
  credential you own, or confirm a force merge (only the driver confirms, with
  a second confirmation; anyone signed in may cancel). Script runs show state,
  credential call counts, a polled output tail, Stop and Close. Close hides an
  ended card at once and asks about a running one (hide and keep running, or
  hide and stop); hides stay on the device for a week, per server and account
  (`HiddenScriptRuns`). `SessionActionCardsModel`
  owns them per session and re-reads all of them on every handshake. A You
  should know note offers Learn more, Ask about this (quotes it under the
  draft), I knew this and Turn off (press twice); Preferences has the toggle.
- **Changes** — every file the worktree has touched, and the diff of any one of
  them, reached from the overflow menu or the overview page (whose file rows
  open that file directly, and whose "Show all N files" replaces what used to
  be a note pointing at the browser). One `GET /api/sessions/:id/diff` answers
  the file list and the whole worktree's patch together, so a file's diff is a
  split of what is already in hand (`PatchSplitter`) rather than a request per
  row — the split runs once per load, off the main actor, into a path-keyed
  index. A session spanning several repos gets a repo switcher; binary files
  and a truncated patch say so rather than pushing an empty page.
- **File paths in the transcript are links** (`FileLinks`) — a path an agent
  names in its own prose opens that file's diff, so the file you are reading
  about is one tap away instead of a trip through the overflow menu. Only
  paths the session's own tools touched are linked, registered per session
  from the transcript, which keeps a link and its target in step: the link
  always lands on a diff that exists, and prose that merely looks like a path
  is never touched. Any trailing part of a path is a way to say it
  (`pr.ts` → `packages/core/opensession-server/src/server/pr.ts`) unless it names two touched files, in which
  case it names neither. Rewritten to markdown just before rendering, so
  copying a message still yields what the agent actually wrote — and a path in
  backticks loses them, because the renderer keeps a code span's own styling
  over the link's and a tappable thing has to look tappable. This reaches the
  rows that render markdown; a user bubble is plain `Text`.
- **Slack-started sessions**: a mention's opening prompt (who asked, the
  thread between `---` rules, the ask and the delivery notes) is parsed by
  `SlackThreadPrompt`, a port of the web's `lib/slack-thread-prompt.ts`. The
  bubble shows only the ask under a "Thread in #channel" card
  (`SlackThreadCard`) listing the thread's messages, with a video playing in
  the message that posted it and an **Open in Slack** link out. The ask-mode
  instruction, attachment and uploads notes and the reply note are dropped
  from what any bubble shows; the agent's text is untouched.
- **Assets** — the session's scratch artifacts (`GET /api/sessions/:id/assets`)
  reached five ways: the "Open" chip on a `write_asset` tool row (straight to
  that file), the chips under the turn's answer, the name of the file in the
  answer's own prose (`AssetLinks`, the same rewrite as `FileLinks` on its own
  scheme), the overview page's Files and Demos, and the overflow menu.
  HTML and media render in a `WKWebView` pointed at the raw route — the
  session token rides in as a cookie scoped to that session's assets path, so
  relative references between assets resolve — while markdown and code render
  natively.
- **Prompting** — durable sends enter the on-device `Outbox` before the
  composer clears, then use the idempotent REST prompt route so delivery has an
  acknowledgement. The local message appears in the transcript immediately;
  offline retries and refusals keep their status and actions attached to that
  bubble, including across relaunches. Server-accepted busy sends move into the
  queue, exactly like the web UI. A message the conversation accepted but no
  run has picked up yet (`queue_update.pendingDeliveryIds`) fades like an
  unsent one and offers Edit and Delete: `take_queued_prompt` /
  `delete_queued_prompt` with its `entryId`. Delete's empty row upsert drops
  it; Edit's `queued_prompt_taken` refills the composer. Stop sends `cancel`
  for the watched session.
  The floating glass composer uses a
  progressive material fade so transcript content recedes cleanly beneath it;
  its full surface focuses the field and keeps a comfortable keyboard gap.
  Typing `@` in either this input or the new-session prompt opens the same
  inline people, tools, workspaces, sessions, and files palette as the web UI.
- **Dictation** — the composer's mic (first of the trailing controls, ahead of
  stop, every session) is speech to text, not a call: `Dictation.swift` runs
  `SFSpeechRecognizer` over an `AVAudioEngine` tap and streams the utterance
  into the draft, appended to whatever was already typed. It asks for
  on-device recognition wherever the hardware supports it, since drafts carry
  customer and ticket detail that the server-side route would send to Apple.
  The recognizer object is owned by `SessionInputBar`, not the button: a long
  dictation wraps the composer to its two-row layout, which swaps the branch
  the button renders in and would otherwise destroy its state mid-sentence.
- **Session creation** — a full-height prompt editor with attachments and a
  compact single-row iOS toolbar for repository, mode, and model settings. The
  same controls move into a keyboard-aware safe-area row while the prompt is
  focused, with an 8pt gap above the keys and a trailing keyboard-dismiss button.
  Dragging the editor down dismisses the keyboard before the sheet can move.
  Opening a file with OS from Files or another app starts a fresh composer with
  that file attached. Images use the vision channel; other files upload to the
  session's staged file channel before Start becomes available.
- **AskUserQuestion:** blocking questions render as an inline card with option
  buttons + free-text answer, wired to `answer_question`. After you submit, the
  card becomes a read-only receipt showing the question and your answer. The
  card's X dismisses without answering: it sends `answers: null`, the asking
  run proceeds on its own judgment, and the server's `ask_resolved` (sent even
  for a card it no longer holds) retires the card on every open client.
- **Review progress** — the PR code page tracks which files you reviewed
  and which changed after you did. GitHub PRs use GitHub's viewed state
  (`GET /api/pr-viewed-files`, whose `changed` list is GitHub's DIRTY state);
  hosts without it (`capabilities.viewedState: false`) and the worktree
  Changes view keep marks on the device, each storing the file's diff hash, so
  an edit turns a reviewed file into "changed since review"
  (`Models/PrReviewProgress.swift`). Groups, folders, mark all, reset and
  invert go out as one `paths` batch, falling back to one request per file on
  servers that predate it. The review guide's sections are the one grouping:
  the guide lens reads them one step at a time, with file-type groups while
  the guide is written or if it fails, and a stale guide (`stale: true`, after
  a push) is labelled outdated and re-asked every 15s for a few minutes. Files
  later loads no longer include are listed as removed, and resolved review
  threads (`GET /api/pr-review-threads`) show per file and can be hidden.
  `OS1_PR_REVIEW_FRESHNESS_FIXTURE=pushed|stale|worktree` (DEBUG) renders
  those states for screenshots. With `OS1_OPEN_PR=1`, `OS1_OPEN_PR_REVIEW=1`
  opens the Review sheet and `OS1_OPEN_PR_FINISH_REVIEW=1` the pending-review
  sheet with one fixture note (DEBUG).
- **PR links in GitHub** (iOS) — Settings → Personal → Preferences → Links →
  Open pull requests in GitHub (device-local, `os1.links.prsInGitHubApp`, off
  by default) sends PR chips and github.com PR URLs in a transcript to the
  GitHub app through its universal link, instead of the Review panel or the
  in-app browser. Without the app installed they fall back to the in-app
  browser (`GitHubAppLinks`).
- **A session's own PR in its chat** is a plain link, not a chip (the
  `transcriptOwnPrs` environment, as the web's `ownPrs`): the status pill would
  only repeat the toolbar, but a tap still opens the Review panel. A session
  with several PRs has no single own PR, so all of its mentions keep their
  chips, as do mentions of any other PR.
- **PR panel** — sessions with a pull request expose a row in the title-opened
  overview page and the overflow menu; it opens a panel with state, review
  decision, conflicts, every check with its status, and reviewers, via
  `GET /api/sessions/:id/pr`. While the PR is open it also carries the web
  panel's actions, on the same routes: **Review** (approve / request changes /
  comment with a summary, plus the "squash and merge after approving"
  shortcut, `POST …/pr-review`; ⌘↩ submits it, and the code page's pending
  review sheet, from the summary too, through `ReviewSubmitGate`), **Merge** (squash, merge commit or rebase,
  behind a confirmation that names what it would land on top of — conflicts,
  failing checks, a draft, requested changes — then held for a five-second
  undo window with a countdown before `POST …/pr-merge` goes out; closing the
  panel inside the window takes it back too, see `DeferredMerge`), and
  **Close pull request** (`POST …/pr-close`). An open draft also gets
  **Ready for review** (status row and actions menu, `POST …/pr-ready`); each
  draft related PR row gets its own **Ready** button that sends its repo and
  branch. `PrReadyTarget` also covers the sessionless
  `POST /api/pr-preview-ready` route. The session overflow menu also
  exposes squash, merge-commit and rebase merge actions directly, with the same
  warnings and confirmation. PR surfaces can copy the GitHub link or open an
  editable Slack post that appends the link and defaults to the server-selected
  channel (`#os`, then `#engineering`, then the first configured channel), and
  sends through the signed-in person's Slack account. After merge, that sheet
  becomes the shipped-change composer: it suggests copy from the walkthrough,
  preloads its after image, accepts up to 10 images, and reconnects Slack when
  the person's existing grant lacks image access. Agent-requested Slack
  composers save edited copy, channel, and images while pending, including on
  dismiss or background. They settle into a sent or cancelled receipt; sent
  receipts keep the channel and an **Open in Slack** link. Typing `@` in any
  of these sheets offers workspace people from `GET /api/slack/users`; the
  field shows `@Name` while saves and sends carry Slack's `<@U…>` token
  (`SlackMentionDraft` tracks each picked name's range, so duplicate names and
  unknown ids survive edits), and a reopened draft reads back as names once
  the roster lands. A workspace row's
  long-press menu also rolls the
  cached PR state into one next action: merge when ready, fix failed checks,
  resolve conflicts, address feedback, view running checks, or archive after it
  lands. `git_pushed` and matching `pr_updated` socket frames re-fetch these
  PR surfaces immediately, including attached, linked, and discovered branches.
  Each action needs a GitHub credential server-side,
  which with web sign-in on is the signed-in person's own token,
  so an unconnected account gets the server's "connect your GitHub account"
  sentence in the panel rather than a status code. It is
  pushed as a panel (`PrPanelView(chrome: .pushed)` drops its own navigation
  stack and Done button); the sheet form is what the Mac still uses.
- **New session** (`NewSessionView.swift`): the repo sits across the top, the
  prompt fills the middle, and run controls sit in the footer. On iOS, Code is
  the quiet default, so there is no default New branch chip. Ask and Sandbox
  choices from `GET /api/sandbox/status` sit under More options, while dictation
  stays at the trailing edge. Sandbox names match the web palette, and the host
  is sent as an explicit `local` so the menu and session always agree. The Mac
  keeps its mode and Sandbox chips where the wider footer has room. A fresh
  code session in a repo that can ship (not Code Storage, not a local checkout,
  not joining a workspace) also offers **Ships as**: Pull request or Direct to
  the default branch, seeded from the repo's `publicationMode` and reset on a
  repo change. `shipMode` is sent only when it differs from that default, so a
  repository keeps its configured behavior. Choosing a
  Runner is not offered because the web palette also dropped runner-at-create.
  On macOS, when the prompt is empty, **Start from a recipe** loads
  `/api/library` and prefills the editable prompt, mode, and any still-available
  model.
  Start opens the conversation at once under a temporary `pending-` id with the
  prompt already in place. When the server answers, the same view model takes
  the real id (`SessionViewModel.adoptCreatedSession`, re-keyed in
  `SessionViewModelCache`), so the opening bubble never reloads or moves. A new
  conversation's first frame uses the last measured transcript height, and a
  transcript within two screens scrolls to its content's end rather than to a
  row, which could overshoot a short one past its top. In DEBUG,
  `OS1_NEW_CHAT_FIXTURE=create` starts a real Ask session from
  `OS1_NEW_CHAT_PROMPT` after `OS1_NEW_CHAT_DELAY` seconds (any other value
  resolves the temporary id to that existing session) for recording the
  hand-off.
- **Action Button / Siri / Spotlight — "Start an Agent"** — one App Intent
  (`Intents/StartAgentIntent.swift`), and it deliberately OPENS the app
  (`openAppWhenRun = true`) rather than collecting the idea in the system's
  text dialog and firing a session off in the background: dictation mishears,
  and an idea usually wants a glance at which repo and model it is about to
  run on. The press brings the app forward with the new-session sheet already
  open and the mic already listening — speak, watch the words land, fix what
  the recogniser got wrong, and still have the repo/mode/model chips and
  attachments before you send. The intent parks its request on `QuickCapture`
  (it can run before any view exists on a cold launch) and the sessions list
  consumes it once. The mic itself is a `ComposerDictationButton` in the
  sheet's footer — it only auto-starts when speech + mic permission already
  exist, so a first press isn't two system prompts stacked over the composer.
  `AgentShortcuts` registers it with no setup: Siri phrases ("Start an agent
  in OS"), Spotlight, and the Action Button's shortcut picker
  (iPhone Settings > Action Button > Shortcut > OS > Start an
  Agent) — those all read the app's label, which is OS. Settings >
  Shortcuts inside the app signposts all of it.
- **Action Button / Siri / Spotlight — "Talk to Desk"** — a second App Intent
  (`Intents/TalkToDeskIntent.swift`) for talking instead of typing. On iPhone
  it runs in the BACKGROUND: the press leaves you where you were and the Desk
  call starts behind a Live Activity. It is an `AudioRecordingIntent`, which is
  what lets a background app open the mic, on the condition that a Live
  Activity is up for the whole call. When the call cannot start from the
  background (the app is already open, the mic was never allowed, Live
  Activities are off) the intent continues in the foreground instead: it parks
  on `DeskCallRequest`, the sessions list opens the Desk, and the Desk sheet
  shows the call screen (`DeskVoiceEngine.open()`). A second press from
  outside the app hangs up. Running the intent is the opt-in, so it works with
  the Show Desk and Desk voice preferences off, and the Desk header keeps its mic button while
  that call runs. `AgentShortcuts` registers it beside "Start an Agent".
- **Desk call Live Activity** (`OS1Widgets/DeskCallLiveActivity.swift`, driven
  by `DeskCallActivityController`) — every Desk call, however it started, shows
  in the Dynamic Island and on the Lock Screen: what the Desk is doing, the
  call timer, and mute and hang-up buttons (`LiveActivityIntent`s that run in
  the app through `DeskCallHooks`, since the widget extension has no voice
  engine). Tapping it opens the call screen (`os1-native://desk-call`). The
  Desk call is one shared engine (`DeskVoiceEngine.desk`) so it can run with no
  Desk sheet on screen. With the Live Activity up, a Desk call keeps the mic
  and speaker in the background (`UIBackgroundModes: audio`); without one it
  still ends when the app leaves the screen, so a hidden call can never hold
  the mic. The system hides the Island while the app is open, so inside the
  app the old rules stay: closing the Desk sheet hangs up, and coming back to
  the app during a call opens the call screen. Session calls keep the old rule
  and always end in the background.
- **Widgets** (`OS1Widgets/`, its own iOS app-extension target) — the same
  press from three more places: a Home Screen widget (systemSmall), a Lock
  Screen one (accessoryCircular/accessoryRectangular), and a Control Center
  control, which is also what the Action Button's picker lists under Controls
  — so binding it needs no shortcut at all. Every one of them runs
  `StartAgentIntent`, the file the extension shares with the app. The
  extension holds no token and shares no container with the app: it is a door,
  not a dashboard, so a widget can never show stale sessions or fail offline.
  A second bundle id means a second App Store profile ("OS1 Widgets App
  Store"), which CI fetches from App Store Connect at build time
  (`ci/fetch-provisioning-profile.mjs`) rather than carrying as a secret.
- **Live Activities** — an optional, device-local switch under Settings →
  Notifications shows one aggregate of the signed-in person's running and
  unread sessions on the Lock Screen and Dynamic Island. It renders at most
  three privacy-sensitive active titles plus the active and unread counts,
  opens an individual session through `OpenSessionIntent`, and stays visible
  after the last run finishes while work remains unread. Foreground state is
  reconciled from the existing sessions poll and shared `/api/reads` marks;
  background starts and updates use ActivityKit push tokens registered with
  `/api/live-activities/*`. A separate device-local switch can put that same
  unread session count on the iPhone Home Screen and Dock icon without enabling
  alert banners or sounds.
- **Connection care** — client-initiated pings every 10s and reconnects when
  no inbound frame arrives for 30s. The server never initiates pings. An
  announced server restart uses a 250ms retry cadence until the replacement
  handshake arrives; ordinary outages retain the calmer 2s backoff. The UI
  shows a reconnect banner only after a drop outlives 8s of foreground time
  (`SessionViewModel.presentedConnectionState`; recovery, an announced
  restart and a real load failure show at once, and background time does not
  count), and keeps an optimistic local echo of prompts until the server's
  copy arrives.
- **Settings** — native SwiftUI Tools, Personal, and Workspace administration,
  plus multi-organization server/GitHub/token configuration and a connection
  test. Settings → Memory lists the memory repositories (git) with each one's
  private remote and sync state (including conflicts), recent changes (diff,
  originating session, confirmed revert) and files, above the per-scope entry
  editor. The top-bar logo on iOS and the row above Feed on macOS switch servers
  and show the active connection; each account keeps its own keychain token, and
  passive WebSockets remain connected for inactive accounts
  while the app is active so mentions can badge the picker. Cross-device
  composer and session preferences refresh at launch and when the app foregrounds.
  On macOS, custom account keyboard bindings drive the supported app commands and
  their command-menu hints; iOS keeps its system shortcut and widget guide.
  A live question's options wear A, B, C, and a bare letter typed anywhere in
  the key window that is not a text field answers with that row; **Answer the
  Question** (⌘I, rebindable as the web's `ask-focus`) moves focus from the
  composer onto the card, where the arrows and Return pick (`AskKeyBridge`,
  `AskLetterShortcuts`). For questions without options, the command focuses
  the free-text answer field instead.
  **Team Note** (⌘⇧N, rebindable as the web's `composer-note`) switches the
  key window's composer between a prompt and a team note from anywhere in
  that window and puts the caret in it; it keeps the draft, never sends, and
  does nothing under a sheet or on key repeat (`ComposerNoteBridge`).
  Personal → **Keychain** (a pane of its own on macOS) mirrors the web's:
  requests only a credential's owner can answer (`canAnswer`; a grouped
  scripted run is one answer naming every credential, owner and call cap),
  the person's own requests waiting on an owner, active grants with revoke,
  and credentials, deletable when `mine`. It adds API credentials (optionally
  status only) and logins (sign-in page, username, password). The models hold
  no secret, and the add request goes over an ephemeral `URLSession` so the
  typed secret never reaches the on-disk URL cache.
  Infrastructure → **Runners** lists the machines this instance trusts, read
  only: each one's status, hardware, workspace roots, toolchains and what it is
  working on. Connecting, revoking and permissions stay in the web settings —
  a Runner is paired by a command typed on the machine itself. The status word
  comes from the same `RunnerStatus` vocabulary the Runner card in Workspace
  details uses, so a machine reads the same way in both places.
- **Desk** — a standing per-user concierge session (`POST /api/desk/ensure`
  get-or-creates it), summoned as a sheet from a toolbar button next to the
  sessions list (iOS: `lamp.desk` toolbar item; macOS: the same button in the
  sidebar header). Those buttons and the palette's "Open the Desk" show only
  with Show Desk on (Settings → Personal → Preferences, off by default), the
  account's `desk` ui-pref shared with the web (`Models/DeskPref.swift`).
  It's an ordinary `SessionView` under a compact header, so
  everything the session view already does — streaming, tool folds, questions
  — works there too. Voice mode is opt-in under Settings → Personal →
  Preferences and syncs through the account's `desk-voice` ui-pref.
  `DeskVoiceEngine` asks the server for a short-lived Realtime client secret,
  then connects directly to OpenAI over a raw WebSocket. The long-lived OpenAI
  key never reaches the app, and the call is torn down whenever the app leaves
  the foreground.
- **Support** (`SupportView.swift`, `SupportViewModel.swift`) — the Plain
  queue lives in exactly one chosen location. `In the sidebar` draws a `Plain`
  source row on iOS and macOS; `Its own page` draws the iOS `Support` tool row
  and the macOS header/palette entry; `Off` draws neither and stops polling.
  Appearance writes both `sidebar-hidden-tools` and `sidebar-hidden-feeds` in
  one update so the web and native clients stay on the same choice. Two
  screens: the Todo queue in Plain's four
  priority lanes (`GET /api/plain/threads`), and one ticket's timeline
  (`GET /api/plain/threads/:id`) with the customer on the left, us on the
  right, and notes full-width in between. The composer's Reply / Internal note
  control posts to `…/reply`; the ⋯ menu covers done, snooze (1h/4h/1d/3d/1w)
  and reopen. Attachments come through the server's proxy — Plain's own signed
  URLs expire in ~3 minutes, and the proxy needs our bearer token, so images
  are fetched as data rather than handed to `AsyncImage`.
  Send the raw text: the reply's sign-off and the `**Name (via …):**` prefix on
  a note are added server-side (`routes/plain.ts`), and the app unpicks that
  prefix again when rendering (`SupportNote.unpick`). The reply response's
  `sentAs` is surfaced, because `"system"` means it went out as the workspace
  bot rather than as you. A reply emails a real person and the route has no
  idempotency key, so sends are one at a time and never retried automatically.
  Polling only (20s on an open thread, stopped when it closes) — Plain has no
  push, and `/ws` carries session events. Not ported: assign, labels,
  priority, rename, mark-spam, and the triage hand-off.
- **Voice call** — the call itself is a full-screen surface
  (`DeskVoiceCallView`): one orb that scales with real metered loudness — the
  mic while you talk, the model's own output while it answers — the spoken
  line as live captions under it, and mute / captions / hang-up controls.
  Barge-in is server-side VAD, so talking over the model just interrupts it.
  Minimizing (the chevron) leaves the call running and returns you to the Desk
  transcript, which fills in as turns finalize; either lit mic — composer or
  header — comes back to the call, and hanging up is the only thing that ends
  it. The Desk sheet's call is always the Desk's (`ensureDeskSession`).
- **Session call** — the composer's phone button is the web's session call:
  the same engine with a `SessionVoiceLink`, whose secret comes from
  `POST /api/sessions/:id/voice {transport: "websocket"}` (the server builds
  the instructions from the thread). `request_voice_help` asks a
  transcript-only helper (`/voice/helper`) or, for `session_agent`, sends the
  task through the outbox as a steer; when that run ends its last answer goes
  back to the call to explain. Offered on open Open Session and Slack threads,
  never in note mode.
  Mute is local — capture and metering continue, frames stop leaving the
  device. The orb's level is sampled off the realtime audio threads at ~15Hz
  rather than pushed per buffer, and honors Reduce Motion.

## SVG images

Transcript SVGs (an `OPENSESSION_IMAGE` file, an upload, a local path the
server serves from `/media`) are untrusted markup. `DisplayableImageData`
sniffs them before any image decoder runs and `SVGSanitizer` rebuilds them from
an allowlist: no script, `foreignObject`, event handlers, external `href`s,
outside `url()`s, stylesheet imports or entity declarations. The Mac then hands
the clean markup to `NSImage`, which draws SVG itself. `UIImage` cannot, so the
phone's `SVGRasterizer` draws it as an `<img>` (WebKit's no-script, no-fetch
image mode) in a throwaway web view that also has JavaScript off, a
`data:`-only CSP, a content rule list blocking every network and file scheme,
a non-persistent store and one permitted navigation, and snapshots it to PNG.
Raster images pass through untouched. Thumbnails, figures, compare sliders,
walkthrough stills, the info filmstrip and the full-screen viewer all go
through it, so each keeps its own caching and retry tile.

## Mermaid diagrams

A ```mermaid fence in an assistant message renders as a drawn diagram, the same
way the web client does it — and with the same fallback: source mermaid cannot
parse keeps its code fence, which is also what an in-flight message looks like
while it streams. Like the web, an ER diagram that fails only because an
attribute is named `pk`/`fk`/`uk` or typed like `Vec<Track>` gets one retry
with those words backtick-quoted (`MermaidRepair`); the cache key and the code
fence keep the source as written.

There is no native mermaid. The layout engines (dagre for flowcharts, one per
diagram type besides) are most of the library, so fidelity means running the
same JavaScript the web runs: `MermaidRenderer` keeps ONE offscreen `WKWebView`,
renders diagrams through it one at a time, and snapshots each result to a PNG
that it caches by (source, theme). The transcript itself never holds a web
view — a row shows a plain `Image`, so lazy scrolling stays SwiftUI-fast and a
diagram seen once costs nothing to see again. On iOS the picture is tappable
into the full-screen viewer and pinch-zooms in place, like any other image.

mermaid ships in the app (`Resources/mermaid/`, ~3.5MB) rather than being
fetched, so diagrams draw offline and against any server; refresh that copy
when the repo's mermaid dependency moves (see the README next to it).

Three things about the offscreen page are load-bearing, each learned by
looking at a wrong picture: it must be hidden by being COVERED rather than
faded (a snapshot captures the view's alpha, so a 1%-opacity page yields a
1%-opacity diagram); the PNG must carry the scale it was captured at (PNG has
no scale, so a 3x snapshot otherwise claims to be three times its true size and
the row clips it); and the web view's scroll view needs
`contentInsetAdjustmentBehavior = .never`, or the safe-area inset pushes the
page down and the snapshot loses the bottom of the diagram.

## Signing in

Settings has in-app GitHub device-flow sign-in (`GitHubAuth.swift` —
`POST /api/auth/device`, then `/api/auth/device/poll` with `native: true`;
the server mints a web-session token and returns it in the poll body). Each
organization's token is kept in a separately keyed keychain item and rides as
`Authorization: Bearer <token>` everywhere, including its WebSocket upgrade.
Pasting a token manually still
works as a fallback: tokens are the `opensession_auth` cookie values minted
at web sign-in, stored server-side in `~/.opensession/web-sessions.json`.

## Tailscale per organization

iOS can't see or switch another app's VPN, so the switch always happens in
Tailscale (`TailscaleHandoff.swift`). Each organization can name its
Tailscale account and a Shortcuts shortcut that switches to it (connection
form). A MagicDNS server name (`host.tailnet.ts.net`) identifies the tailnet
without either. A successful list load records which tailnet the device is
on; switching to an organization on another one runs its shortcut
(`shortcuts://x-callback-url/run-shortcut` with the account name as text
input; `x-success` returns via the iOS-only `os1-native://` scheme), and the
list's Tailscale diagnosis offers a button to the shortcut or to Tailscale.
Settings offers to add a shared shortcut once `sharedShortcutLink` names its
iCloud link (signing a shortcut needs an iCloud account).

## Build

On a Mac:

```sh
brew install xcodegen
cd packages/clients/ios
xcodegen generate
open OS1.xcodeproj
```

Run the `OS1` scheme on iOS 26+ or `OS1Mac` on macOS 26+. Validate changes
against both schemes.

## Architecture

````
OS1/
  OS1App.swift               App entry; forces Settings on first run
  NativePreferences.swift    Cross-device preference hydration/cache
  NativeNotifications.swift  Device-local banners, sound and the inbox icon badge
  NotificationInboxStore.swift  Server inbox state, marks, live frames, deep links
  PlatformCompat.swift       iOS/macOS API bridging shims
  Models/
    Session.swift            Tolerant subset of the server's UnifiedSession
    NotificationInbox.swift  Inbox wire model, filters and destinations
    TranscriptEntry.swift    Transcript entry (REST + WS frames)
    AskQuestion.swift        Pending AskUserQuestion
    AttachedImage.swift      Composer image attachments
    AttachedFile.swift       Open-in and staged file attachments
    ModelCatalog.swift       Workspace model catalog + engine routing
    ToolPresentation.swift   Canonical tool names, families, summaries, ±lines
    SubagentTranscript.swift A Task call's sub-agent conversation payload
    SessionWalkthrough.swift The published demo carried on the session row
    SessionLinks.swift       `bks-…` ids in output -> in-app links + titles
    PathLinks.swift          Path -> markdown link rewrite, shared machinery
    FileLinks.swift          Touched paths in prose -> that file's diff
    AssetLinks.swift         Written scratch files in prose -> AssetOpen
    PrDetails.swift          PR panel payload
    SettingsModels.swift     Settings payloads (tools/personal/workspace)
    MemoryRepos.swift        Memory repository, history, remote payloads
    RepoRegistration.swift   Add project sources, setup/repos bodies, one-at-a-time model
    WorkspaceRunner.swift    Instance Runner list + the shared status words
    SandboxOffering.swift    What run environments a new session may choose
    SandboxMove.swift        Which sessions may move into a Sandbox later, and
                             the attach route's 428 as an answer
    AccentTheme.swift        The app's primary colour: one table of light/dark
                             fills, a derived glyph colour, and the store the
                             Appearance picker writes
  Networking/
    ServerConfig.swift       URL/name (UserDefaults) + token (keychain)
    Keychain.swift           Minimal Security wrapper
    GitHubAuth.swift         GitHub device-flow sign-in
    OS1API.swift             REST reads (sessions, transcript, health)
    SettingsAPI.swift        Settings reads/writes
    ServerEvent.swift        WS frame parsing (unknown types -> .ignored)
    OS1Socket.swift          WebSocket: bearer auth, ping loop, typed events
  ViewModels/
    SessionsListViewModel.swift  5s polling + memoized sidebar grouping
    SessionViewModel.swift       watch/stream/prompt/ask state machine
    TranscriptBlocks.swift       Turn grouping (fold/answer/footer) + fold state
    SessionViewModelCache.swift  Bounded recently visited conversation cache
  Views/
    OS1VisualStyle.swift      Shared web palette, session width, and repo tile
                              (`accent`/`onAccent` come from `AccentTheme`)
    SessionsListView.swift   List + status rows + settings sheet
    FeedView.swift           Recent merged pull requests and commits
    TasksView.swift          Shared task list
    ReportsView.swift        Automation reports and document history
    SessionView.swift        Transcript, streaming bubble, ask card, input bar
    NewSessionView.swift     Full-height create-session editor
    LibraryView.swift        Startable recipes and templates
    TranscriptRow.swift      Per-block rendering: bubbles, notices, clamping
    TurnBlockView.swift      Work fold header + turn footer + asset chips
    ProgressStatusRow.swift  One agent status row with its update history
    ToolCallRow.swift        Tool rows, bespoke bodies, unified-diff rendering
    SubagentView.swift       A Task call's sub-agent transcript, in a sheet
    SessionPanel.swift       Pushed session details + the openPanel action
    AssetsView.swift         Assets list + one asset, per-kind preview
    ChangesView.swift        Changed files and diffs, with on-device review marks
    PortalsView.swift        Exposed services and controls
    TerminalView.swift       Session-scoped shell
    WalkthroughCard.swift    Published walkthrough: demo video, writeup, stills
    MarkdownBody.swift       Streaming/durable markdown rendering, block switch
    Blocks/                  One view per block kind (choices, tree, compare, …)
    AskQuestionCard.swift    Options, free text answer, dismiss
    PrPanel.swift            Pull-request overview, actions, and review entry
    PrReviewCanvas.swift     Committed diff, inline pending comments, guide steps
    PrReviewProgressViews.swift  Review progress, changed-since-review, step chips
    WorktreeInfoView.swift   Workspace details sheet
    DeskSheet.swift          Desk sheet: header + voice controls over SessionView
    DeskVoiceCallView.swift  Full-screen voice call: orb, captions, call controls
    SettingsView.swift       Native settings index + connection controls
    RunnersSettingsView.swift  Read-only list of the instance's Runners
    Native*SettingsViews.swift  Native Tools, Personal, Workspace panels
    MemoryRepoSettingsViews.swift  Memory repositories: remote, changes, files
    AddRepositoryView.swift  Add project: clone, local server folder, new repository
    MacSettings.swift        macOS settings window
    Glass · ImageAttachments · UserAvatar · WebIcon  smaller shared views
    SVGImage.swift           SVG sniffing, allowlist sanitizer, displayable bytes
    SVGRasterizer.swift      Sandboxed WebKit SVG-to-PNG for the phone
  Mermaid/
    MermaidSegmenter.swift   Splits ```mermaid fences out of message markdown
    MermaidHostPage.swift    Locates the bundled renderer page
    MermaidRenderer.swift    Offscreen WebKit render + snapshot + cache
    MermaidRepair.swift      ER attribute quoting for the one parse retry
    MermaidFixtures.swift    Debug-only diagrams for tests and screenshots
    MermaidDiagramView.swift The diagram row: code fence, then the picture
````

## Protocol notes (from the server source)

- Public paths are prefix-less: REST at `/api/...`, WebSocket at `/ws`.
- Comment threads: `GET/POST /api/sessions/:id/threads`, `PATCH .../threads/:tid`
  (status, assignee, `null` unassigns), `POST .../comments`,
  `PATCH|DELETE .../comments/:cid`, `POST .../agent`. Each mutation is
  broadcast as `comment_thread` (or `comment_thread_deleted`) to the session's
  watchers, so a response and its echo land in either order
  (`SessionComments.apply` keeps the newer `updatedAt`). A session-level thread
  is also broadcast app-wide as the legacy `session_note`; on a threads server
  that frame is an echo and is dropped. Comment notifications ride the
  mentions alert group.
- WS handshake: server sends `{"type":"hello","bootId":...}` first; the client
  sends `watch` only after that, so it can't race the upgrade.
- `transcript_init` replaces the tail, `transcript_history` prepends,
  `transcript_append` upserts by entry id (overlap expected, ~1s cadence).
  The app advertises seq and change-seq support, retains each frame's resume
  watermark, and includes it on every re-watch. Reconnects therefore replay
  only the missed gap instead of replacing history pages already on screen.
- When Settings → Personal → Preferences → Live typing is on, `stream_text`
  deltas render immediately. It defaults off; otherwise each durable part
  appears through `transcript_append`.
- `credential_registration_request`, `keychain_asks_changed` and
  `force_merge_request` carry no viewer identity, so they only trigger a
  re-read of `/api/keychain/registrations`, `/api/keychain/asks` and
  `/api/force-merge`, which answer with this viewer's permissions. The
  `*_resolved` frames clear the matching card, and a read that started before
  a resolution cannot bring it back. `script_runs` replaces the run list.
- `local_folders` carries the session's whole folder list; it is re-read from
  `GET /api/local-folders?sessionId=` on every handshake, and
  `POST /api/local-folders/disconnect {sessionId,key,user}` answers 403 to
  anyone but the person who connected the folder.
- `reply_suggestions` carries a session id and optional `{label,text}` choices.
  A JSON `null` suggestion payload clears the current row; a new stream or send
  clears it locally so stale replies cannot follow the next turn.
- Entries can arrive clamped (`contentClamped`); full content is at
  `GET /api/sessions/:id/entry/:entryId`. The assistant's **Show full message**
  action and expanded clamped tool results fetch it on demand.
- `presence` lists everyone watching the session, one name per socket. The
  header facepile drops our own name and dedupes devices; names resolve to
  GitHub pictures through `GET /api/people` (`TeamDirectory`).
- `{"type":"away","away":true}` is presence, not subscription: the app sends it
  whenever the scene is no longer active, so leaving the app removes its owner's
  face while the watch stays put and the transcript keeps streaming for unread
  counts and notifications. Returning to the active scene sends `away: false`.
- Presence is held while the app is active on the selected session. Reading
  without touching the screen does not make the face expire; changing sessions
  moves it, and leaving the app removes it.

## Next milestones

- Image attachments in assistant markdown
- Push-style updates for the sessions list (it polls today)
