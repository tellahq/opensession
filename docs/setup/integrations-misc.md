# Misc integrations: Stripe, ChartMogul, WorkOS, observability, push, voice

## Boot guards

Optional boot-loaded integrations are declared in
`packages/core/opensession-server/src/server/integrations/registry.ts` and
loaded by `loadIntegrations()` from `opensession.ts`. MCP-only integrations,
push, transcription, AWS credentials, and account health do not use this
registry.

- Every registry integration is **off by default**.
- Flags: `ENABLE_PLAIN_AGENT`, `ENABLE_LINEAR_AGENT`, `ENABLE_SLACK_AGENT`,
  `ENABLE_STRIPE_AGENT`, `ENABLE_GRAFANA_POLLER`, `ENABLE_GITHUB_AGENT`, and
  `ENABLE_CODESTORAGE`.
- **Only the literal string `true` enables via env.** For example,
  `ENABLE_SLACK_AGENT=1` does not enable Slack; any set value other than
  `true` disables it.
- The env flag wins when set. Otherwise `integrations.<id>.enabled` in
  `config.json` decides. Onboarding writes both settings explicitly.

Most enabled integrations still load when required credentials are missing:
outbound calls fail, and webhook handlers with no signing secret reject input.
The setup UI and `opensession doctor` report registry credentials marked as
required. Grafana instead starts as a no-op without its URL or token. Stripe is
skipped entirely without `STRIPE_WEBHOOK_SECRET`; code.storage is skipped
without its required config. Change boot flags or boot-loaded credentials, then
restart Open Session.

## Stripe

Two separate pieces:

1. **Dispute webhook agent** (`packages/core/opensession-server/src/agents/stripe/`): route `POST
/stripe/webhook` on [Public ingress](install.md#public-ingress),
   verified with `STRIPE_WEBHOOK_SECRET`. It only acts on
   `charge.dispute.created`, firing the `stripe:charge.dispute.created`
   automation event with a minimal payload (the automation re-fetches details
   via MCP). Everything else is acked and ignored.
2. **Stripe MCP server** (the effective `mcp-config.json`): add an HTTP
   server with a **restricted key** (`rk_live_…`) in its authorization header:

   ```json
   {
     "mcpServers": {
       "stripe": {
         "type": "http",
         "url": "https://mcp.stripe.com",
         "headers": { "Authorization": "Bearer rk_live_…" }
       }
     }
   }
   ```

   Use a restricted key with write on Refunds + Subscriptions (+ Invoices if
   you want invoice voiding, + Customers if you want customer balance
   adjustments) only and read on core billing resources. Stripe
   enforces that ceiling server-side. The MCP config path resolves from
   `OPENSESSION_MCP_CONFIG`, then `paths.mcpConfig`, then
   `<checkout>/mcp-config.json`.

On top of the key ceiling, the money-moving tools are **confirm-listed** in
`STRIPE_CONFIRM_TOOLS`
(`packages/core/opensession-server/src/server/runner-shared.ts`):
`mcp__stripe__create_refund`, the retained cancel/update subscription names,
and the raw-API mutators `mcp__stripe__stripe_api_execute` and
`mcp__stripe__stripe_api_write`. The current Stripe MCP exposes
`stripe_api_write`; the older names remain blocked in case a server still
exposes them.

Pi has no per-call approval card, so standard interactive and unattended paths
strip these tools from the model's tool list while leaving Stripe reads
available. Unattended runs propose the exact action in their internal note;
interactive runs ask the human to carry it out separately. The one execution
exception is Plain's fail-closed approval flow: a verified teammate explicitly
approves a previously proposed refund or cancellation in the same Plain thread,
and a dedicated run receives the mutators for that action.

### Stripe two-party approvals

Stripe can hold refunds and subscription cancellations for a second person's
approval ([two-party approvals](https://docs.stripe.com/account/approvals)).
When the API key is **agent-tagged**, a refund or cancellation that matches an
approval rule returns an `approval_required` error and waits in the Dashboard
under Settings > Approvals > Requests. With that in place, set:

```json
{ "integrations": { "stripe": { "approvalsEnforced": true } } }
```

Every agent run (interactive sessions, automations and their sessions,
goals, Plain, GitHub and Linear runs) then keeps `create_refund`,
`cancel_subscription` and the raw-API writer. Plain discussion sessions call
them directly instead of `execute_stripe_action`, so the teammate approves
once, in Stripe. `update_subscription` stays stripped everywhere because
Stripe cannot hold subscription updates. Workflow scripts' direct MCP calls
never reach the Stripe server.

The server also narrows the raw writer (`stripe-approvals.ts`): only
`PostRefunds`, `DeleteSubscriptionsSubscriptionExposedId` and the requester's
`PostV2CoreApprovalRequestsId` / `PostV2CoreApprovalRequestsIdCancel` go
through, plus draft invoices, invoice voids and customer balance adjustments;
any other operation fails before it reaches Stripe. A void (`PostInvoicesInvoiceVoid`) runs immediately:
Stripe approval rules cannot hold it, so nobody reviews it. It moves no money,
and Stripe only voids `open` or `uncollectible` invoices. Runs are told to void
only an open invoice they have a clear reason to void, such as one left open
on a subscription they just had cancelled, and to report it done once Stripe
returns status `void`. A run may create an invoice with `PostInvoices` only as a
`send_invoice` draft (the server forces `auto_advance: false`), and add
`PostInvoiceitems` only to a draft it created earlier in the same turn, so an
item never lands on a subscription's next charge. Stripe neither sends nor
charges a draft: a person finalizes it in the Dashboard, then sends it or
marks it paid outside Stripe (for example an invoice for a payment that
Checkout already took). A customer balance
adjustment (`PostCustomersCustomerBalanceTransactions`) can grant or remove
credit by any amount. Stripe cannot hold it either, so it runs at once and
nobody reviews it; nothing is charged or paid out until the balance meets the
customer's next invoice. Runs are told to read the balance first and adjust it
only when their instructions or a teammate call for it. Runs are told to
treat `approval_required` as queued for review, add a reason to the request,
and share its Dashboard approval link with its expiry. The server appends the
session link to that reason. A request nobody reviews before `expires_at`
(24 hours in practice, not the 14 days the docs mention) lapses without
refunding.

#### Approval alerts

To hear about requests, add an event destination in Stripe (Workbench >
Webhooks) with **thin** payloads, the six `v2.core.approval_request.*` events
(`created`, `rejected`, `canceled`, `expired`, `succeeded`, `failed`) and the
same `POST /stripe/webhook` URL. Append its signing secret to
`STRIPE_WEBHOOK_SECRET`, comma-separated, and name a Slack channel:

```json
{
  "integrations": {
    "stripe": { "approvalsEnforced": true, "approvalsSlackChannel": "C0123" }
  }
}
```

New requests post to that channel with the reason, the approval link and the
deadline; later outcomes reply in the same thread. When a request is rejected,
expires, succeeds or fails, the session that asked for it gets a message and
tells the person. The server fetches each request with `STRIPE_API_KEY` if
set, otherwise with the Stripe MCP server's key. The Slack bot must be in the
channel.

Before turning it on:

1. Use an **agent-tagged** restricted key for the Stripe MCP. Stripe's default
   rules only apply to agent-tagged keys; an untagged key refunds immediately.
2. Keep "Refund is created" and "Subscription is canceled" set to
   **Require approval** with no amount threshold you are not willing to lose,
   and name reviewers other than the people driving sessions.
3. Give the key "Charges and Refunds" write (without it refunds fail with
   `more_permissions_required`, which the Stripe MCP reports only as "Error
   POSTing to endpoint") and nothing else it does not need. The server limits
   the raw writer to held operations, but the key is the outer bound.
4. Test it: from a session, refund a small live charge through the MCP key and
   confirm Stripe returns `approval_required` and creates a pending request,
   and that nothing moves until a reviewer approves it.

The flag is an operator attestation. Open Session does not check the key or
Stripe's rules itself.

## ChartMogul

Library → ChartMogul shows the company's subscription revenue (MRR, ARR,
customers, ARPA, churn, MRR movements and the latest customer activity) and
has an Ask bar that starts a session about it. It is not a registry
integration: there is no flag and no restart.

- Connect it on the page itself by pasting a ChartMogul API key. A read-only
  key is enough. The page checks the key against ChartMogul before keeping it.
- The key is the instance's, stored as `CHARTMOGUL_API_KEY` in the env file
  (`~/.opensession.env`), so everyone signed in sees the same page. The env
  file is read again within seconds, so a key connected, changed or removed
  on the page applies at once in every process.
- Interactive sessions get read-only `opensession-chartmogul` tools
  (`chartmogul_metrics`, `chartmogul_activities`, `chartmogul_customers`,
  `chartmogul_customer`, `chartmogul_plans`) once a key exists. Automations do
  not.
- The summary is cached for five minutes and shared by everyone opening the
  page. The page's ⋯ menu refreshes it.
- `CHARTMOGUL_API_URL` points the client at a stand-in API for tests and demo
  instances.

## PostHog

Library → PostHog shows how agents use an MCP server, from the
`$mcp_tool_call` events that PostHog's MCP analytics SDK records: sessions,
tool calls, error rates per tool, calls over time, and session journeys (the
first four tools each session calls, where sessions end, and which end on a
failed call). Pick a tool to see the journeys of the sessions that called it.
An Ask bar starts a session with the page's numbers. Like ChartMogul, there
is no flag and no restart.

- Connect it on the page with a PostHog personal API key (read access to
  Query and Project is enough), the project ID and the region. The page
  checks both against PostHog before keeping them.
- They are the instance's, stored as `POSTHOG_PERSONAL_API_KEY`,
  `POSTHOG_PROJECT_ID` and `POSTHOG_API_HOST` in the env file, so everyone
  signed in sees the same page.
- For a self-hosted PostHog, set `POSTHOG_API_HOST` yourself; connecting on
  the page keeps a host that is not PostHog Cloud's.
- Summaries are cached for five minutes per range and tool, and shared.
- Under the fixed cards, the dashboard carries charts anyone can add or
  remove for everyone: four standard ones (sessions over time, clients,
  slowest tools, errors by type) and charts teammates' sessions saved. The
  Charts list under it holds the rest, each a click from the dashboard.
  Saved charts live as one JSON file each in `mcp-analytics/charts/` under
  the state directory, and the dashboard's order in
  `mcp-analytics/dashboard.json`.
- Interactive sessions get `opensession-mcp-analytics` once PostHog is
  connected: `mcp_analytics_query` runs read-only HogQL, and
  `mcp_analytics_save_chart` saves a line, bar or table chart to the page
  after running it once. Chart queries bind `{event}`, `{since}` and
  `{bucket}`, so they follow the page's range. Automations do not get it.

## WorkOS

No WorkOS server ships in this repo. Add your own stdio or HTTP WorkOS MCP to
the effective `mcp-config.json`; this instance's stdio wrapper is
operator-provided and loads its own credentials. Automation runs and
interactive resumes of automation-owned sessions strip the explicit
write/destructive and impersonation tools listed in
`packages/core/opensession-server/src/server/automation-denied-tools.ts`.
WorkOS lookup tools remain available when the automation's MCP allowlist names
the server. Review that deny list when the WorkOS MCP adds mutators; matching is
by explicit tool name, not by a wildcard.

## Grafana poller

`packages/core/opensession-server/src/agents/grafana-poller/` polls Loki for failure signatures and spins up
investigation automations with a Slack control card per fresh failure.

| Var                             | Default | Notes                                                                                                |
| ------------------------------- | ------- | ---------------------------------------------------------------------------------------------------- |
| `GRAFANA_URL`                   | —       | required; without it (or the token) startup logs "poller disabled" and the agent is a complete no-op |
| `GRAFANA_SERVICE_ACCOUNT_TOKEN` | —       | bearer token for the datasource proxy                                                                |
| `LOKI_DATASOURCE_UID`           | `loki`  | queried via `/api/datasources/proxy/uid/<uid>/loki/api/v1/query`                                     |

Configure each enabled automation with a `grafanaPoll` object. Required fields
are `lokiQuery` (an instant LogQL query; `$LOOKBACK` is replaced),
`dedupLabel`, and `cardTitle`. `slackChannel` (a channel ID) posts a Slack
control card per investigation, which needs a working Slack integration and bot
token; leave it empty for no card, and the run gets a null `slackThreadTs` and
decides in its prompt what is worth posting. Optional defaults are `lookback: "20m"`, `pollMinutes: 15`,
`dedupDays: 7`, and `namespace: "prod"`; set `namespace: ""` to accept every
namespace. The engine wakes every minute and polls each automation when due.
Adding or changing a poll is configuration, not a code edit or restart.

Fresh installs keep dedup state in
`~/.opensession/grafana-poll/<automationId>/`. If the legacy
`~/.opensession-grafana-poll` exists and the new path does not, Open Session
continues using the legacy path.

## Fathom Analytics

Open Session includes a read-only local Fathom MCP. Create a site-specific API
token in [Fathom's API settings](https://app.usefathom.com/api), then add the
server to the effective `mcp-config.json`:

```json
{
  "mcpServers": {
    "fathom": {
      "command": "opensession",
      "args": ["fathom-mcp"],
      "env": {
        "FATHOM_API_TOKEN": "<site-specific-read-only-token>",
        "FATHOM_SITE_ID": "<site-id>"
      },
      "allowedUsers": ["Grant"]
    }
  }
}
```

This command works in compiled and source installations. Source contributors
can also run `bun scripts/mcp-fathom.ts` directly.

Put credentials only in the local, gitignored config and keep it mode `0600`.
Do not put them in chat, a commit, or `mcp-config.example.json`. The site ID is
pinned at process startup; tools cannot select another site. The server permits
only fixed Fathom `GET` endpoints and exposes `list_sites`, `traffic_summary`,
`traffic_breakdown`, and `current_visitors`. Open Session watches MCP config,
so no service restart is needed. Start a new session after saving the entry.

Reports use the site's configured timezone and inclusive calendar dates. The
server currently sends the final date as `23:59:59`; cross-check the first live
report against the Fathom dashboard because Fathom does not explicitly document
the `date_to` boundary resolution.

## Sentry, Tinybird, and Braintrust

MCP-only, with no integration agent or dedicated server env vars. Configure
them as HTTP MCP servers in the effective `mcp-config.json`:
`https://mcp.sentry.dev/mcp`, `https://mcp.tinybird.co?token=<token>`, and
`https://api.braintrust.dev/mcp` with a Braintrust API key in its
`Authorization: Bearer` header. These entries are shown in
`mcp-config.example.json`. Omit them and runs simply do not receive those
tools.

The [Braintrust MCP](https://www.braintrust.dev/docs/integrations/developer-tools/mcp)
is hosted and read-write: it can query logs, author prompts and scorers,
configure Loop automations, and run evals. It only reaches an automation when
that automation's `mcpServers` allowlist names `braintrust`; add
`allowedUsers` to the entry if it should be limited to specific people.

## Web push

`packages/core/opensession-server/src/server/push.ts`. No key provisioning is
required: VAPID keys are generated when push is first used. On a fresh install,
keys live in `~/.opensession/push/vapid.json` and per-user subscriptions in
`~/.opensession/push/subscriptions.json`; an existing legacy
`~/.opensession-push` remains in use when the new directory is absent. Dead
subscriptions are pruned after a 404/410 response.

Each user must opt in per device under **Settings → Notifications** and grant
browser notification permission. Push requires a secure HTTPS origin; on iOS,
the PWA must be installed. The VAPID contact is
`integrations.push.vapidSubject`, defaulting to
`mailto:admin@example.com`. Set a real `mailto:` or HTTPS subject so push
services can contact the operator; restart Open Session if you change it after
push was first used in the current process.

## Voice / transcription

`packages/core/opensession-server/src/server/transcribe.ts` tries providers in order, falling through on
failure:

1. OpenAI (`OPENAI_API_KEY`; `gpt-4o-mini-transcribe`)
2. Groq (`GROQ_API_KEY`; `whisper-large-v3-turbo`)
3. Local whisper.cpp — `WHISPER_CLI` (default
   `~/tools/whisper.cpp/build/bin/whisper-cli`) + `WHISPER_MODEL` (default
   `~/tools/whisper.cpp/models/ggml-small-q5_1.bin`), with `ffmpeg` for
   audio conversion. Build whisper.cpp yourself; it's outside the repo.

The endpoint accepts at most 25 MiB per clip. Providers are optional: if no
hosted key works and the local binary or model is unavailable, dictation
returns an error and the rest of the app is unaffected.

### Session voice calls (web)

Open a normal session and press the handset beside the dictation microphone.
Allow microphone access, then ask about the thread: what happened, why something
changed, or what an answer means. GPT Realtime answers directly from a bounded
recent transcript excerpt, including assistant replies and tool results. The
voice conversation stays separate: ordinary discussion is not posted to the
thread and does not run the coding agent. Explicit tasks and messages you ask
to send are handed to the agent directly. It remembers the voice discussion
for this call. Starting a new call starts a fresh discussion.

The call stays pinned to the thread it started in. Switching to another session
or panel does not end it: a floating call panel shows a circular waveform driven
by the real microphone and speaker levels, with **Return to thread** and
**End call** controls. The companion keeps discussing the original thread, not
whatever is on screen. The audio-reactive orb uses a theme-aware shader with a
lightweight fallback and respects reduced motion. User and AI speech use the
same balanced swelling and surface motion: purple for the microphone, and the
accent color (or blue when needed for contrast) for AI playback. Its padded,
transparent canvas keeps the glow round without square clipping. During setup,
a neutral connecting pulse appears before audio is available.

**Pause** mutes the microphone and spoken replies without ending the call.
**Resume** continues the same voice conversation. No new requests are accepted
while paused; work already queued or started continues. Paused calls
skip the three-minute idle cutoff but still have the thirty-minute maximum.

**Reasoning helpers.** When a question needs more thinking than the realtime
model can do well while speaking, the companion consults a helper on its own,
choosing the tier by difficulty; it does not ask permission for this. `luna`
(`gpt-5.6-luna`) handles quick transcript reasoning, `terra` (`gpt-5.6-terra`)
deeper analysis, and `conversation` runs the hardest questions on the thread's
own effective main model: the session's stored model, or the instance
interactive default when none is set, with a preset's pinned effort applied
exactly as a normal agent turn would. Every helper is tool-less and bounded to
the same transcript excerpt plus the spoken question. Helpers cannot read new
repository state, run commands, edit files, change the session model, or post
to the thread. The companion says it is checking, keeps talking, and explains
the answer when it arrives. A failed helper is reported plainly and never
handed to the session agent instead.

**Agent work.** Only genuinely new investigation, tool use, or repository work,
or an explicit wish to send the question to the thread, goes to the session
agent. An explicit request goes straight to the agent, without an extra approval
question. The message contains only the task details and constraints, not a
"Please propose a task for the agent" preamble. Ambiguous intent gets a short
clarification; ordinary discussion and unsolicited suggestions do not start work.
You can send more tasks while earlier ones are running. Each uses the normal
durable steering path, reaching an active agent at its next supported boundary
rather than waiting for the previous task to finish. Idle agents start normally;
normal delivery recovery still applies when steering is unavailable. The
companion acknowledges briefly without restating your request, and reports
results when they arrive. Unsent composer text, quotes, and attachments stay
untouched.

Calls use the same instance-wide OpenAI API key configured in
**Settings → Preferences → Desk voice**. You do not need to enable Desk's voice
mode. A signed-in web identity and a browser with microphone/WebRTC support are
required. OpenAI API usage for the realtime call and the Luna/Terra helpers is
billed separately from the session agent; the `conversation` helper uses the
session model's own provider account like any tool-less one-shot.

`gpt-realtime` handles the transcript discussion itself. Its work tool,
`request_voice_help`, names a target: `luna`, `terra`, `conversation`, or
`session_agent`. There is no direct tool execution or transcript writer, and it
cannot change the session model, permissions, or MCP inventory. The server
exchanges SDP at `/api/sessions/:id/voice` and supplies a bounded public transcript
excerpt, excluding reasoning and hidden engine context. Helper questions post to
`/api/sessions/:id/voice/helper` with `{ model: "luna" | "terra" | "conversation", prompt }`;
the route requires a signed-in web identity, accepts exactly those three targets
(`session_agent` and raw model ids are rejected), runs one bounded, tool-less
call over the same excerpt, and answers `{ text, model, engineModel }` without
writing anything. Luna and Terra are stateless low-effort Responses calls;
`conversation` is a throwaway one-shot Pi session with no local or MCP tools and
no Open Session transcript. One helper runs per person per session at a time.
The permanent API key never reaches the browser. User-requested agent tasks use the
existing authenticated, durable outbox, so normal session safety and automation
restrictions still apply. No native iOS or Chrome extension behavior changes.

Turn detection uses semantic VAD at high eagerness, so a reply starts soon
after you stop speaking; speaking over a reply interrupts it. Desk voice keeps
its own longer-waiting setting.

Press the handset or the floating panel's **End call** to end the call. A clear
spoken farewell, such as "bye" or "doei", also closes it automatically through
`end_voice_call`, without another confirmation. Quoted farewells, questions
about the word "bye", and "don't hang up" are not closing requests. Closing
releases audio, not the agent's work. Speaking
over a reply stops narration, not the agent's work. Hiding the browser tab,
closing the page, losing the voice connection, or starting another call also
releases the microphone. Calls end after three idle minutes (not while paused
or while a helper or agent request is pending) or thirty minutes total. Dictation is unavailable while a
call is active. Use the chat's existing controls for approval questions and
stopping agent work.

### Desk voice calls

The Desk overlay's voice mode (Settings → Desk voice) uses its own OpenAI
key, stored instance-wide from that settings panel rather than from the
environment. Two engines share it:

- **Web: GPT-Live** (`src/server/desk-voice-live.ts`). The browser posts its
  WebRTC offer to `/api/desk/voice/live`; the server creates the
  `gpt-live-1` session, attaches a sideband WebSocket, and returns the SDP
  answer. Reasoning and tools run through Responses delegation on the
  instance's chosen backend; every function call executes on this server as
  the verified user and transcripts are mirrored from the sideband. The
  browser data channel is restricted to `session.close`. Billing is per
  second of call time plus backend tokens; the server closes a call after 3
  minutes of silence or 30 minutes total.

  **Voice backend.** Settings → Desk voice picks between `gpt-5.6-terra`
  (the default, OpenAI's recommended Live backend) and `gpt-5.6-luna` (the
  cost-sensitive option). The choice is instance-wide, stored beside the
  API key in `stateDir("desk")/voice.json` (0600), read at the start of each call, and
  exposed as `backendModel` on `GET /api/desk/voice/status`;
  `PUT /api/desk/voice/backend` accepts only those two ids. The Desk
  composer's model pill sets the typed Desk's model and reasoning effort; it
  has no effect on a call, so it is disabled while one is up.

  **Diagnostics.** Established web calls produce two audio-free, transcript-free
  lines in `stateDir("desk")/voice-diag.jsonl`, joined by `liveSessionId`.
  On legacy installations this is `~/.opensession-desk/voice-diag.jsonl`. The browser
  posts one at teardown (`origin: "client"`): backend model, whether
  `session.started` was seen, why the client ended and OpenAI's
  `session.closed` reason, duration, counts of input and output transcript
  deltas and delegations, the last error string, and whether the microphone
  permission was granted. The server writes the other when the call
  finalizes (`origin: "server"`): its close reason and duration plus the
  backend token totals (input, cached, output, reasoning) summed from the
  delegation's `response.completed` or `response.done` events, deduplicated
  by response id. A failed start may have only the client line, with no
  session id or backend yet. Delivery is best effort. The totals also appear in the
  `[desk-voice-live] ... ended` log line.

- **iOS: GPT Realtime** (`src/server/desk-voice.ts`). The device connects to
  OpenAI with an ephemeral secret from `/api/desk/voice/secret` and relays
  tool calls and transcripts through `/api/desk/voice/tool` and
  `/transcript`.

## AWS creds for runs (`AGENT_AWS_REGION`)

`packages/core/opensession-server/src/server/aws-creds.ts` mints short-lived
EC2 instance-role credentials for eligible host runs and previews. Pi receives
a rotating shared-credentials-file pointer; other callers receive temporary
keys. Both receive `AWS_REGION` / `AWS_DEFAULT_REGION`, resolved as
`AGENT_AWS_REGION` → `AWS_REGION` → `integrations.aws.region` →
`us-east-1`.

The credentials have the permissions of the attached instance role; Open
Session does not make a broad role read-only. Attach a read-only or otherwise
least-privileged role. The mint uses `sudo -n systemd-run` to run the IMDSv2
request outside the blocked agent cgroups as an unprivileged user.

On Linux system-scope installs, `opensession.service` and every detached
run-host system unit deny `169.254.169.254`; the executor denies all network.
`OPENSESSION_PI_DETACH=0` is the rollback switch that keeps Pi turns in the
gateway service cgroup, where the gateway's deny still applies. User-scope
installs disable detached run hosts and cannot reliably apply
`IPAddressDeny=`. Therefore `opensession service install` probes the metadata
endpoint before installing user scope and refuses if it responds. Apply the
printed uid-scoped firewall rule and rerun. Only on a host with no cloud role
to protect, set `OPENSESSION_ALLOW_IMDS=1` to skip that installer check.

**Off by default.** The mint is EC2-specific and needs passwordless sudo, so it
only runs when you turn it on:

| Setting                                                       | Meaning                                                                                                                                                                            |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AGENT_AWS_CREDS`                                             | Only the literal `true` enables, any other value disables. Checked first, so it is also the off switch on a host that pins a region.                                               |
| `integrations.aws.enabled`                                    | Used when `AGENT_AWS_CREDS` is unset.                                                                                                                                              |
| `AGENT_AWS_REGION` / `integrations.aws.region`                | With neither of the above set, pinning a region for agent runs enables the mint.                                                                                                   |
| `AGENT_AWS_MINT_USER` / `integrations.aws.mintUser`           | The unprivileged account the transient unit runs as. Defaults to the account the server runs as. This selects the unit's UID/GID; it does not grant sudo.                          |
| `AGENT_AWS_UNTRUSTED_RUNS` / `integrations.aws.untrustedRuns` | Off by default. `true` also vends the credentials to automation runs and Plain discussion sessions, which hold untrusted ticket text. Turn on only with a read-only instance role. |

The service installer's fixed run-host helper permission does not grant the
separate `sudo -n systemd-run` access this mint needs. Provision a narrowly
scoped passwordless sudo policy for the exact `mintCommand()` in
`aws-creds.ts`. If a user-scope install uses the printed owner-based firewall
rule, that rule also blocks a mint running as the service user; use system scope
or a separate unprivileged mint user that is not covered by the rule.

A bare `AWS_REGION` does not enable anything: it names the region for a run
that already has credentials, and it is set on plenty of machines with no
instance role to mint.

**Runners.** The instance-role session never leaves the host. A Runner's run
hosts instead ask the server for credentials
(`GET /run-hosts/<hostId>/aws-credentials`, authenticated with the run's
dial-back token), and the server answers only when an administrator gave that
Runner an IAM role in Settings → Runners: it assumes the role with the minted
instance session and vends the role session. See
[runners.md](../runners.md#aws-access-from-a-runner) for the trust policy.

With the mint off, `getAgentAwsEnv` / `ensureAgentAwsCredsFile` return `{}`
without spawning anything, and runs proceed without AWS. That is the expected
state on a laptop or plain VPS. When enabled, credentials are cached until five
minutes before expiry; the first mint or a refresh may make a sudo attempt and
up to three 3-second IMDS requests. If minting fails because there is no role,
no sudo rule, or a sandbox blocks IMDS, the run receives no AWS credentials and
the failure is logged.

## Account health (`integrations.accountHealth`)

This monitor starts on every non-development boot, runs first after 10 minutes,
then hourly. It checks both model-account pools and the configured GitHub App
credential, and attempts to refresh idle Codex tokens before alerting. Standing
issues re-alert daily; state is stored in
`~/.opensession/account-health.json` on fresh installs.

Delivery requires a working `SLACK_BOT_TOKEN` and resolvable teammates in the
identity configuration. Personal Claude-account alerts go to that account's
`owner`. Pool-wide, Codex, and GitHub App alerts go to
`integrations.accountHealth.notifyUser`, falling back to the first configured
team member. Restart after changing that setting. The model-account pools are
documented in [engines.md](engines.md#configure-model-access).
