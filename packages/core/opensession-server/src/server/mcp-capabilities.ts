/**
 * Lightweight metadata for Open Session's in-process MCP servers.
 *
 * This module must stay dependency-free. The runtime prompt builder imports it,
 * while mcp-catalog.ts imports every real server factory for docs and wiring
 * checks. Keeping the shared names and summaries here lets the prompt describe
 * the live capability set without pulling that factory graph into every run.
 *
 * Every MCP tool sits behind mcp_search, so a run can only find a tool it
 * already knows to look for. The guidance below is that knowledge: it is
 * rendered into the run prompt for each mounted server (see
 * renderInternalMcpCapabilities), and it is the one place a new tool has to
 * announce itself. It was dropped from the prompt in ae4df8f32 and
 * suggest_task then went unused for weeks because no run knew it existed.
 */

export interface InternalMcpCapability {
  /** One-line catalog description used in generated docs. */
  summary: string;
  /** When to reach for this server, rendered into the run prompt whenever
   *  the server is mounted. Name the tools a run must know about unprompted;
   *  a schema can be looked up, an intention cannot. */
  guidance: string;
}

export const INTERNAL_MCP_CAPABILITIES = {
  "opensession-sessions": {
    summary: "See and steer other sessions, and spawn worker sessions.",
    // The full control set's text. A shape without send_to_session and
    // create_session (a selfImprove automation's own runs, the wake of a
    // person's wait) is described by sessionsGuidance below instead.
    // suggest_task is a drive-by channel. Follow-ups to the current work
    // used to land there too, which flooded threads with cards for things
    // the same session would have picked up anyway; those stay in the reply.
    // A summary of PRs opened by children used to list only the PRs, so
    // tweaking one meant hunting for the child session that owns it.
    guidance:
      "Create, inspect, steer, or cancel visible sessions and worker tasks. A request for a new session means a top-level one: `create_session` with `standalone: true` (or `spawn_task` where that is the only one offered), not a child or in-process worker, unless a child, worker, or sub-session is explicitly asked for. `suggest_task` is only for a drive-by finding: self-contained work unrelated to the current request that this session will not pick up (a bug seen on the way). Follow-ups and next steps go in your reply as a plain suggestion so the person decides. Suggest each at most once; do not start it. After `send_to_session`, wait for the reply with `wait_for` kind `session_turn`, not a timer. When reporting work from sessions you started, link each one (its `url`) beside its result or PR.",
  },
  "opensession-admin": {
    summary: "Manage automations, MCP connections and channel memory.",
    guidance:
      "List, create, update, or run automations and manage configured MCP connections.",
  },
  "opensession-runners": {
    summary: "Run bounded commands on trusted persistent machines (Runners).",
    guidance:
      "Use only for an OS, hardware, or toolchain unavailable locally. A Runner is trusted and persistent, not a Sandbox: list and inspect it first, run bounded commands in the session-owned workspace, and reserve or release scarce machines when needed.",
  },
  "opensession-goals": {
    summary: "Create and steer long-running, self-pacing goals.",
    guidance:
      "Create or steer a durable, self-pacing mission that should keep making progress across turns.",
  },
  "opensession-search": {
    summary: "Search and read the distilled record of past sessions.",
    guidance:
      "Search the durable record of past sessions when earlier work, decisions, or findings may answer the task.",
  },
  "opensession-self-deploy": {
    summary:
      "Promote frontend-only releases without restart, or standard-deploy other source changes.",
    guidance:
      "Deploy an ordinary frontend, backend, protocol, or dependency change to a specific commit. Deployment may be autonomous, but check status and batch a burst of commits into one rollout. A strictly frontend-only diff is bundled and promoted without restarting services; other runtime changes use the health-gated three-service rollout. Rebuild-frontend cannot publish shared-checkout source. Changes to live deploy controllers, service templates, credential installers, the run-host helper, or root-managed systemd artifacts require the documented full root deploy instead.",
  },
  "opensession-humans": {
    summary: "Ask a teammate and fold their answer back into this session.",
    guidance:
      "Ask a specific teammate for knowledge or a decision and route their answer back into this session.",
  },
  "opensession-keychain": {
    summary:
      "Borrow a teammate's credential for a stated purpose, with their approval.",
    guidance:
      "Borrow a teammate's credential with their approval; the broker returns the upstream response, secret scrubbed. `register_credential`, `update_credential` and `delete_credential` add, re-paste or remove one owned by the session's driver, via a card. `request_mac_keychain` makes one HTTPS call with a macOS Keychain item via Apple's prompt and returns only its status. No 1Password access.",
  },
  "opensession-publish": {
    summary: "Publish a directory as a durable internal web app.",
    guidance:
      "Publish a workspace directory as a durable internal web app when the deliverable needs to stay live beyond this run.",
  },
  "opensession-repos": {
    summary:
      "Attach or switch repos, link a PR to this session, label PRs, check whether a PR is ready to merge, and ask the driver to force merge one.",
    guidance:
      "Attach or switch repositories and link pull requests while preserving this session's multi-repo context. Use label_pull_request to label a PR in any registered repo, including one your shell cannot reach. Use check_pr_ready for one deterministic merge-readiness verdict (checks, reviews, conflicts, draft, branch rules) instead of transcripts or raw gh output. To merge past blockers on request, use force_merge_pull_request.",
  },
  "opensession-memory": {
    summary:
      "Durable repo / user / team memory, shared with Slack channel memory.",
    guidance:
      "Search repo, user, and team memory. Memory is git repositories of Markdown: to remember, edit the memory checkout and push, or use the file tools without a checkout. Store only what future sessions need, especially when asked to remember it.",
  },
  "opensession-web": {
    summary:
      "Search the web, read a URL as text, search what was fetched, clone a GitHub repo.",
    guidance:
      "Search the web, fetch a URL as text and search inside it, or clone a GitHub repository.",
  },
  "opensession-portals": {
    summary: "Supervised HTTP/WebSocket services for this session's workspace.",
    guidance:
      "Start and manage supervised HTTP or WebSocket services for this workspace instead of leaving an unmanaged background process.",
  },
  "opensession-scripts": {
    summary:
      "Supervised script runs (migrations, backfills, long jobs) that survive restarts and show in the session.",
    guidance:
      "Run a long script or migration with `start_script`, not a background shell job: it survives restarts, shows as a card in the session, and wakes this session when it ends.",
  },
  "opensession-gpu": {
    summary: "Jobs on an NVIDIA T4 or L4 machine.",
    guidance:
      "Run GPU work (CUDA, Vulkan, GPU tests) with `run_gpu_job`, not here.",
  },
  "opensession-desktop": {
    summary:
      "See and drive the Sandbox desktop: screenshot, click, type, keys, windows.",
    guidance:
      "Drive GUI software or a real browser on the Sandbox desktop when a task cannot be done from the shell: screenshot first, act in desktop pixels, screenshot again. The person can watch in the Desktop tab.",
  },
  "opensession-walkthrough": {
    summary:
      "Publish a walkthrough (video, before/after, writeup) onto the Review tab and the PR.",
    guidance:
      "Publish visual proof of a user-visible change to the Review tab and pull request.",
  },
  "opensession-slack": {
    summary:
      "Open an editable Slack composer (the human still presses Send), and download files attached in Slack.",
    guidance:
      "Open an editable Slack draft when the task needs human-reviewed communication. The human still presses Send. `slack_download_file` saves Slack attachments to disk; never ask for a re-upload.",
  },
  "opensession-local-files": {
    summary:
      "Ask the person watching for files from their own computer, including large video.",
    guidance:
      "`request_local_files` asks the person watching for files on their computer (large video is fine) and returns paths here.",
  },
  "opensession-local-folders": {
    summary:
      "Read, search, and edit a folder on the person's own computer while their app is open.",
    guidance:
      "File tools for a folder the person connected from their own computer; `list_local_folders` first. No shell there.",
  },
  "opensession-plain-discussion": {
    summary:
      "Reply to the customer or run a Stripe action from a Plain Ask Sidekick discussion, behind the teammate's Approve/Deny card.",
    guidance:
      "In a Plain discussion session, send a customer reply or run a proposed Stripe refund/cancellation only through these tools; each waits for the teammate's approval in Plain.",
  },
  "opensession-ask": {
    summary: "Ask the human a blocking question.",
    guidance:
      "Pause on a blocking question card when a decision only the human can make is required.",
  },
  "opensession-workflows": {
    summary: "Deterministic agent fan-out from a model-authored script.",
    guidance:
      "Author a deterministic script for the same operation across many independent items, with agent fan-out and direct MCP calls.",
  },
  "opensession-assets": {
    summary: "Per-session scratch assets, previewed in the Assets tab.",
    guidance:
      "Save uncommitted reports, diagrams, visualizations, or sample data that should be previewable from this session. Publish existing workspace files with write_asset.sourcePath, especially binary outputs such as DOCX, PDF, and ZIP files.",
  },
  "opensession-charts": {
    summary:
      "Validate a Vega-Lite spec and get the ```vega-lite fence that renders as an interactive chart.",
    guidance:
      "Show quantitative results as an interactive chart: pass a Vega-Lite spec (and optionally the rows) to make_chart, then paste the returned ```vega-lite fence into your reply. Prefer this to a hand-built HTML chart asset or a static image of a chart.",
  },
  "opensession-html": {
    summary:
      "Preview HTML in a headless browser; show a finished page inline under the turn.",
    guidance:
      "Show an answer better played with than read (a calculator, a fit check, a live chart) as a page under your turn: html_preview, then html_render.",
  },
  "opensession-comments": {
    summary: "Comment threads people left on this session's transcript.",
    guidance:
      "When a comment thread is sent to you, answer back in it with reply_to_comment_thread.",
  },
  "opensession-todos": {
    summary: "The user's Desk todo list.",
    guidance:
      "List or update the user's Desk tasks and reminders when they ask to track work.",
  },
  "opensession-schedule": {
    summary: "Schedule a prompt for this session at a future time.",
    guidance:
      "Check back on any long wait (a job you started, a release workflow, a deploy) with the direct `schedule_prompt` tool and end the turn, instead of sleeping or harness cron tools. Use `wait_for` kind `pr_checks` for PR checks, `workflow_run` for an Actions run with no PR, `session_turn` for another session's reply.",
  },
  "opensession-papercuts": {
    summary: "Append-only friction log.",
    guidance:
      "Log environment or tooling friction as it happens. Do not use it for ordinary task difficulty or planned product work.",
  },
  "opensession-report": {
    summary: "Publish this run's durable HTML report into the Reports view.",
    guidance:
      "Publish the run's finished HTML report into the durable Reports view.",
  },
  "opensession-chartmogul": {
    summary:
      "Read the company's subscription revenue from ChartMogul: metrics, MRR movements, customers and plans.",
    guidance:
      "Answer revenue, churn and customer questions from ChartMogul: chartmogul_metrics for trends, chartmogul_activities for who moved, chartmogul_customer for one account.",
  },
  "opensession-mcp-analytics": {
    summary:
      "Query the instance's PostHog project with HogQL and save charts to the PostHog page for the team.",
    guidance:
      "Query MCP tool calls in PostHog with mcp_analytics_query; save a chart worth keeping with mcp_analytics_save_chart.",
  },
  "opensession-roadmap": {
    summary:
      "The company roadmap: direction, initiatives on Now, Next and Later, and ideas with the customer and team evidence behind them.",
    guidance:
      "Read get_roadmap before judging what matters or proposing product work. File customer wishes and product ideas you come across with suggest_idea (quote the ask, say who and link it; pass idea_id when it already exists). Link work on an initiative with link_work and post progress with post_initiative_update.",
  },
  "opensession-databases": {
    summary:
      "Create, fill and query named SQLite databases kept by Open Session, browsed in the Databases view.",
    guidance:
      "Keep tabular data that a later turn, session or run will query again (collected metrics, scraped rows, triage state) in a named database: create_database with a schema, insert_rows for bulk data, query_database to read it back. Prefer it to a CSV asset when the data will be updated or joined later.",
  },
  "opensession-docs": {
    summary:
      "Find, read and write the team's Docs pages, Markdown files people edit in Library → Docs.",
    guidance:
      "Shared writing people edit (plans, specs, notes): search_pages, then read_page before write_page, keeping what you do not change. Open pages update live.",
  },
  "opensession-turn": {
    summary: 'Say "looked, nothing to report" instead of ending on silence.',
    guidance:
      "Declare a clean, silent unattended outcome when the run genuinely found nothing worth reporting.",
  },
  "opensession-health": {
    summary:
      "Read this instance's own disk, memory, load, process fleets and agent status.",
    guidance:
      "Inspect this instance's disk, memory, load, process fleets, and agent status.",
  },
  "opensession-usage": {
    summary:
      "Read used and remaining percent of every Claude, Codex and SuperGrok subscription this run may use.",
    guidance:
      "Before big work, check subscription headroom with `read_subscription_usage`: remaining percent per limit, resets, usable accounts.",
  },
  "opensession-audit": {
    summary: "Read one day's rolled-up audit digest.",
    guidance:
      "Inspect one UTC day's audit totals, run outcomes, model usage, recurring errors, papercuts, and troubled sessions.",
  },
  "opensession-self": {
    summary:
      "A self-improving automation reading and rewriting its OWN prompt.",
    guidance:
      "Read or improve this automation's own prompt. It cannot modify another automation.",
  },
  "opensession-github": {
    summary:
      "Trigger the PR behaviours (review / auto-fix / simplify / adversarial).",
    guidance:
      "Trigger the configured pull request review, auto-fix, simplify, or adversarial behavior.",
  },
  "opensession-goal-self": {
    summary: "A running goal's own cadence controls and fact ledger.",
    guidance:
      "Manage this running goal's cadence, status, and durable fact ledger.",
  },
} as const satisfies Record<string, InternalMcpCapability>;

export type InternalMcpServerName = keyof typeof INTERNAL_MCP_CAPABILITIES;

/**
 * The opensession-sessions guidance for the tools a run really carries.
 * `toolNames` is what createSessionsMcpServer built; unknown (a lazy entry
 * not built yet, which is only ever the interactive full set) or a shape with
 * the control tools gets the shared text. A narrower shape gets text that
 * names only its own tools, so the prompt never sends a run after
 * send_to_session or create_session that it does not have.
 */
export function sessionsGuidance(toolNames?: readonly string[]): string {
  const full = INTERNAL_MCP_CAPABILITIES["opensession-sessions"].guidance;
  if (!toolNames) return full;
  const has = new Set(toolNames);
  if (has.has("send_to_session") && has.has("create_session")) return full;
  const parts = [
    "Inspect visible sessions with `list_sessions` and `get_session`. This session cannot message, answer, cancel, or create other sessions directly.",
  ];
  if (has.has("spawn_task"))
    parts.push(
      "Start a worker task with `spawn_task` (also the way to start a new session someone asks for), follow it with `task_status`, and stop it with `cancel_task`.",
    );
  else if (has.has("task_status"))
    parts.push("Follow tasks this session started with `task_status`.");
  if (has.has("request_review"))
    parts.push(
      "In a Code session, have a change reviewed before it ships with `request_review` instead of writing a review brief for `spawn_task`.",
    );
  if (has.has("suggest_task"))
    parts.push(
      "`suggest_task` is only for a drive-by finding: self-contained work unrelated to the current request that this session will not pick up. Follow-ups go in your reply as a plain suggestion.",
    );
  if (has.has("wait_for"))
    parts.push(
      "To wait for a task, use `wait_for` kind `session_turn`, not a timer.",
    );
  parts.push(
    "When reporting work from sessions you started, link each one (its `url`) beside its result or PR.",
  );
  return parts.join(" ");
}

/** Tool names a mounted opensession-sessions server carries, without
 *  building a lazy entry (see lazyServerRecord): a getter is left unread. */
function mountedSessionsToolNames(
  inProcessMcp: Record<string, unknown>,
): readonly string[] | undefined {
  const entry = Object.getOwnPropertyDescriptor(
    inProcessMcp,
    "opensession-sessions",
  );
  const names = (entry?.value as { toolNames?: unknown } | undefined)
    ?.toolNames;
  return Array.isArray(names) ? (names as string[]) : undefined;
}

/**
 * The `## Tools` section of the run prompt: one guidance line per mounted
 * internal server, in catalog order whatever order the mount map has, so the
 * bytes are identical for every run with the same shape and the prompt-cache
 * prefix stays shared. Servers the run does not carry are not mentioned;
 * unknown keys (external MCP connections) are skipped. Empty when nothing
 * internal is mounted.
 */
export function renderInternalMcpCapabilities(
  inProcessMcp: Record<string, unknown> | undefined,
): string {
  const mounted = new Set(Object.keys(inProcessMcp ?? {}));
  const lines = (
    Object.keys(INTERNAL_MCP_CAPABILITIES) as InternalMcpServerName[]
  )
    .filter((name) => mounted.has(name))
    .map(
      (name) =>
        `- \`${name}\`: ${
          name === "opensession-sessions"
            ? sessionsGuidance(mountedSessionsToolNames(inProcessMcp ?? {}))
            : INTERNAL_MCP_CAPABILITIES[name].guidance
        }`,
    );
  if (!lines.length) return "";
  return (
    "## Tools\nThese servers are in reach through `mcp_search` (find the exact tool and its " +
    "schema) and `mcp_call`. What each is for:\n" +
    lines.join("\n")
  );
}
