# Slack

The Slack agent lives in
`packages/core/opensession-server/src/agents/slack/`. It turns DMs and
@-mentions into agent runs, keeps worktree-channel sessions, handles Block Kit
actions and link unfurls, and supplies watched-channel events to automations.

## Transport

The server supports HTTP Events API intake (the default) and opt-in outbound
**Socket Mode**. Socket Mode needs no public callback URL, tunnel or inbound
port. Both transports use the same event routing, admission checks and durable
DM/mention inbox.

`SlackAgent.getRoutes()` always registers `/slack/events` and `/slack/actions`.
Both require valid signatures even when Socket Mode is enabled; without
`SLACK_SIGNING_SECRET`, every HTTP request is rejected with 401. Socket
messages are authenticated by TLS to Slack using a single-use ticket minted
with the app token, not an HTTP signature.

### Socket Mode (manual setup)

The setup dialog and generated manifest still configure **HTTP**, not Socket
Mode. For an outbound-only installation:

1. Create a Slack app with the bot scopes and event subscriptions listed below,
   enable interactivity, and turn on **Socket Mode** in Slack's app settings.
   No event or interactivity request URL is needed.
2. Under **Basic Information → App-Level Tokens**, generate an `xapp-…` token
   with `connections:write`. Install the app and copy its `xoxb-…` bot token.
3. Set `ENABLE_SLACK_AGENT=true`, `SLACK_SOCKET_MODE=true`, `SLACK_APP_TOKEN`,
   `SLACK_BOT_TOKEN` and `ALLOWED_SLACK_USER_ID` in `~/.opensession.env`.
   The app token and bot token must belong to the same app.
4. Restart Open Session. Health reports `transport: "socket"` and
   `socketMode: { state: "connected", connected: true }` after Slack's hello.
   Invite the bot to channels as needed, then test a DM, mention and button.

Only the literal `SLACK_SOCKET_MODE=true` opts in. An app token alone does not
activate the transport, so obsolete credentials left by older installations
remain inert. To return to HTTP, disable Socket Mode in Slack, unset the flag,
configure the two public request URLs and signing secret, then restart.

Events API envelopes are acknowledged only after dispatch returns; a persistence
or dispatch failure leaves them unacknowledged for Slack to redeliver. Interactive
envelopes are acknowledged **before** dispatch so slow API calls do not replay
button presses. Existing event deduplication applies across both transports.
Connection failures retry with capped, full-jitter exponential backoff. Rotation
opens the replacement and waits for Slack's hello before closing the old socket.
`link_disabled` stops all connections and retries until restart; re-enable Socket
Mode in Slack first. Shutdown cancels pending requests, handshakes and retries.

## Set up the HTTP app

1. Configure an HTTPS origin under **Settings → Domains and ingress → Public callbacks**. It must route
   to the fail-closed gateway on `127.0.0.1:3860`; see
   [Public ingress](install.md#public-ingress).
2. Open **Settings → Integrations → Slack → Set up** and click
   **Create Slack app**. The generated manifest comes from
   `src/frontend/lib/slack-manifest.ts` and includes the bot scopes, bot event
   subscriptions, interactivity, the two request URLs, the assistant surface,
   and the public UI hostname used for session-link unfurls. The JSON is also
   copyable for Slack's **App Manifest** page.
3. Create the app from that manifest and install it to the workspace.
4. Copy the `xoxb-…` bot token from **OAuth & Permissions** and the signing
   secret from **Basic Information** into the Open Session dialog. Set
   `ALLOWED_SLACK_USER_ID` to the trusted operator's Slack member ID.
5. Enable Slack, save, and restart Open Session. Saving writes credentials and
   the explicit enable flag to `~/.opensession.env`; the loaded module and its
   process-level credentials change only after restart.
6. Invite the bot to every existing channel whose history it should read. Then
   test a DM, an @-mention, and a Block Kit action.

A manifest cannot contain credentials. For a manually managed installation,
put the same values in `~/.opensession.env`, set
`ENABLE_SLACK_AGENT=true`, and run `opensession restart`. Alternatively,
`integrations.slack.enabled: true` in `~/.opensession/config.json` enables the
agent only when `ENABLE_SLACK_AGENT` is absent. If the env flag exists, only the
literal value `true` enables it; see
[integration boot guards](integrations-misc.md#boot-guards).

## Environment variables

| Variable                     | Required                 | Purpose                                                                                                                                                                    |
| ---------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ENABLE_SLACK_AGENT`         | to enable by environment | Only the literal `true` enables Slack. When absent, `integrations.slack.enabled` decides                                                                                   |
| `SLACK_BOT_TOKEN`            | yes                      | Bot user token (`xoxb-…`) for the agent's Slack Web API calls. Missing or invalid credentials produce warnings and failed Slack operations rather than stopping the server |
| `SLACK_SIGNING_SECRET`       | HTTP only                | Verifies both HTTP endpoints. Missing or invalid signatures fail closed with 401; request timestamps must be within five minutes                                           |
| `SLACK_SOCKET_MODE`          | for Socket Mode          | Only the literal `true` enables outbound Socket Mode                                                                                                                       |
| `SLACK_APP_TOKEN`            | for Socket Mode          | App-level token (`xapp-…`) with `connections:write`; never a bot token                                                                                                     |
| `ALLOWED_SLACK_USER_ID`      | strongly recommended     | Restricts ordinary DMs and mentions and sets the `isAdmin` gate for admin, session-control and human-ask tools. Unset means every sender admitted by routing is an admin   |
| `WORKTREE_HOOK_SECRET`       | only for worktree hooks  | Value callers send as `x-worktree-secret` to the two `/worktree/*` routes. Missing means every hook request is rejected with 403                                           |
| `SLACK_MENTION_INTENT_MODEL` | no                       | Mention intent classifier; default `claude-haiku-5-5`                                                                                                                      |
| `SCHEDULE_WHEN_MODEL`        | no                       | Natural-language parser used by one-off scheduling tools; default `claude-haiku-5-5`                                                                                       |

The setup dialog manages the bot token, signing secret, allowed user and
worktree-hook secret. It does not expose Socket Mode or the two model overrides. Set those
directly in `~/.opensession.env` and restart.

## HTTP intake and routes

With the Slack integration enabled, its exact routes are registered on public
ingress:

- `POST /slack/events`: Events API callbacks and Slack's `url_verification`
  challenge.
- `POST /slack/actions`: Block Kit actions and modal submissions.
- `POST /worktree/create-channel` and `POST /worktree/archive-channel`: shared-
  secret worktree-channel hooks.
- `POST /github/webhook`: a compatibility fallback only when the separate
  GitHub integration is disabled. When GitHub is enabled it owns this route;
  see [GitHub](github.md).

`/slack/events` and `/slack/actions` verify Slack's v0 HMAC over the exact body.
Slack request bodies are capped at 1 MiB; worktree-hook bodies at 64 KiB.
DM, mention, watched-channel and unfurl event IDs are persisted for a
five-minute deduplication window. DM and mention handlers enqueue work
asynchronously after dispatch; interactive actions are dispatched before their
200 response.

The generated manifest subscribes to:

- `app_mention`
- `assistant_thread_started`
- `link_shared`
- `message.channels`, `message.groups`, `message.im`, and `message.mpim`

Plain channel messages are used for watched-channel automations. They do not
mirror every message from a channel into an Open Session session.

## Bot scopes

The generated manifest currently grants these bot scopes:

- Writing: `chat:write`, `chat:write.customize`, `files:write`,
  `reactions:write`, `assistant:write`
- History: `channels:history`, `groups:history`, `im:history`, `mpim:history`
- Events, links, and emoji: `app_mentions:read`, `links:read`, `links:write`,
  `emoji:read`
- Channels and people: `channels:read`, `groups:read`, `im:read`,
  `channels:manage`, `groups:write`, `channels:join`, `im:write`, `users:read`

These cover posting and updating messages, assistant streaming and status,
reactions, session-link unfurls, response-media uploads, channel management,
history and user lookup. The bot must be a channel member to read that
channel's history. Open Session joins channels it creates or manages; invite it
to pre-existing channels yourself.

Slack responses can upload at most 10 files, each no larger than 20 MiB.
Inbound prompt image handling inlines at most six images and skips an image
over 4 MiB. Other attachments up to 50 MiB, such as PDFs and documents, are
saved to disk and reach the run as file attachments with their paths, the same
way a web composer upload does.

Agents can fetch Slack attachments themselves with `slack_download_file` on the
`opensession-slack` server. With no arguments it downloads every file in the
thread the session started from and returns the paths; `file_id`, or `channel`
with `thread_ts`, picks other files. It uses the bot token and the same 50 MiB
cap. The session's own Slack threads are read with the bot token. Another
thread, or a file outside them, is read and downloaded with the session
owner's own Slack connection (Settings → Connections), so it reaches only what
they can see in Slack. The owner is the session's verified creator (the
signed-in web login, or a Slack sender with a trusted mapping), and only a
turn that owner sent may use it: another sender, a loop or a scheduled
check-back is refused, as is a session with no connection. A Sandbox session gets a copy in its
own scratch dir; a Runner workspace is reported as unreachable rather than
given a host path. If part of the search fails (a thread that cannot be read,
a page that fails part-way, a thread longer than the first 1,000 messages),
the files already found are kept and the result says what is missing. Downloading attachments, here
and on intake, needs the bot's `files:read` scope, which the generated
manifest does not list yet: add it to the Slack app.

When a session's opening run fails during setup, its next run starts a fresh
engine that never read the opening message. That run receives the message
again: its text, its saved attachments as the turn's attachments (copied to a
Sandbox or Runner like any other, within the 16 MiB payload budget), and its
inline images as the turn's images. A larger file, such as a screen recording,
is copied into a Sandbox's scratch dir; on a Runner it is marked unavailable
rather than listed by a path the agent cannot open.
Only files inside the session's own uploads folder are carried; a path the
message text names anywhere else is not.
It is told to use `slack_download_file` for any file that is gone.

## Who can drive it

`ALLOWED_SLACK_USER_ID` is checked in
`packages/core/opensession-server/src/agents/slack/handlers.ts`:

- Ordinary DMs and ordinary channel mentions are ignored when the sender does
  not match the configured ID.
- A mention in a managed worktree channel may come from any channel member.
- A mention, or a DM reply, in a thread already linked to an Open Session
  session steers that session. An exact teammate reply to a pending human ask
  is also accepted. These narrow reply paths run before the ordinary allowlist.
- `isAdmin = !ALLOWED_SLACK_USER_ID || sender === ALLOWED_SLACK_USER_ID`.
  Admin access unlocks automation and MCP-connection changes, session-control
  mutations, and creating or cancelling teammate asks. A non-admin whose
  message reached a bypass path keeps memory, read-only session and human-ask
  subsets, the current-user question handler, and the Slack-loop GitHub PR
  action tools.

External MCP servers still apply their own `allowedUsers` gate at the runner
layer. Configure `identity.team` with each member's `slackId` so Slack senders
resolve to the same people used for commit attribution and connector access.

## What triggers what

- A new top-level **DM** starts a code-mode Slack session using the default
  repository's configured checkout policy; replies in that DM thread continue
  it.
- A regular-channel **@-mention** is classified as a dedicated PR action, an
  ask in the selected repository without a new worktree, or a code task using
  that repository's configured checkout policy.
- A **worktree-channel @-mention** drives the one session associated with that
  channel, across its Slack threads.
- A mention or DM reply in a **session-linked Slack thread** is queued into the
  linked Open Session session and replies back into that thread. A reply
  beginning with `retrigger` reruns the linked automation when applicable.
- A **top-level message in a watched channel** fires matching channel-watch
  automations. Thread replies, bot messages, and messages that mention the bot
  do not fire that watch path.
- A **shared Open Session link** for the configured UI hostname is unfurled with
  in-process session data.
- `assistant_thread_started` sets the suggested prompts for Slack's assistant
  surface.

## Channel memory

Slack-loop memory is scoped like Slack visibility and injected into each run:

- public channel: shared `workspace` scope
- private channel: writable `channel-<id>` scope plus read-only workspace scope
- DM: writable `user-<id>` scope plus read-only workspace scope

The `remember`, `list_memory`, and `forget` tools manage those scopes. Memory
v2 is the default and stores records in
`~/.opensession/memory/memory-v2.sqlite` (or `OPENSESSION_MEMORY_DB`). Legacy
and shadow modes, selected with `OPENSESSION_MEMORY_MODE=legacy|shadow`, use
one JSON file per scope in `~/.opensession/memory/`. Existing
`~/.opensession-memory/` state remains the fallback when the grouped directory
does not exist.

## Channel and identity configuration

No destination channel or user is compiled into the agent. Optional destinations
and display metadata live in `~/.opensession/config.json`:

| Setting                                     | Used for                                                                                                                                                                  |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `integrations.slack.workspaceId`            | Building `app.slack.com` deep links when Slack channel references are rendered in transcripts                                                                             |
| `integrations.slack.channelNames`           | Mapping `C…` channel IDs to names in transcripts, the Slack-channel list for feed UI, and the suggested channels at the top of the Slack composer's picker                |
| `integrations.github.docsSyncChannel`       | Channel scanned after a docs-sync PR merges so Open Session can find its existing bot announcement and add a check reaction; this setting does not post the announcement  |
| `integrations.github.shippedChangesChannel` | Default channel for sharing merged visual changes; it must also appear in `integrations.slack.channelNames`. The picker also searches every channel the sender belongs to |
| `grafanaPoll.slackChannel`                  | Destination on each Grafana-poll automation; see [Grafana poller](integrations-misc.md#grafana-poller)                                                                    |

Slack IDs map to people through `identity.team[].slackId`; extra display-only
mappings can go in `identity.slackNames`. Without a roster, only exact raw-ID
fallbacks work; names, aliases, cross-provider identities, commit attribution
and teammate resolution cannot identify Slack senders.

## Separate Slack connections

Two optional facilities are separate from inbound Slack-agent setup:

- The repository's `scripts/mcp-slack.ts` is a direct Slack MCP server. When
  you add it to `mcp-config.json`, its per-server environment requires
  `SLACK_BOT_TOKEN` and `SLACK_TEAM_ID`; `SLACK_CHANNEL_IDS` optionally limits
  channel listing to a comma-separated set. Apply normal MCP `allowedUsers`
  gating. Its `slack_upload_file` tool shares a local file (image, video,
  anything up to 1 GB) from `/tmp/slack-uploads` in a channel or
  thread, and needs the bot token's `files:write` scope. `slack_post_message`
  and `slack_reply_to_thread` take the same kind of paths in `images` and post
  the text and up to 10 images as one message, with no review step. They
  find the posted message's `ts` through the conversation's history scope
  (`channels:history` and the like), not `files.info`, so `files:read` is not
  needed. The in-process `compose_message` tool stays the reviewed path: it
  only posts after the signed-in person presses Send. Every post, reply,
  upload and reaction uses the bot token, joining a public channel the bot
  isn't in yet. When a run acts for a person, it sets `SLACK_POST_VIA` to their
  Slack id, and every run sets `OPENSESSION_SESSION_URL` to its session's
  link, so each post ends with a "via @person in session" line linking back
  to the session. Reviewed posts end with the same line. A personal grant
  arrives as `SLACK_USER_TOKEN` and is used only for reads.
- Personal Slack grants widen what agents and channel pickers can read for
  signed-in people; agent and reviewed posts still go out as the bot. Set
  `SLACK_OAUTH_CLIENT_ID` and `SLACK_OAUTH_CLIENT_SECRET`, register
  `<OPENSESSION_UI_BASE>/api/connections/mcp-oauth/callback` as the Slack OAuth
  redirect, then connect under **Settings → Connections**: your own account
  under Your accounts, or a workspace grant from the Slack server's menu.
  These variables are not needed for the inbound bot agent.
