/**
 * Search over the Settings nav.
 *
 * Settings is a couple of dozen sections deep and their names are the *place*
 * a setting lives, not the words anyone arrives with: "dark mode" is in
 * Preferences, "cron" in Automations. So each section carries a
 * few aliases — the notable settings inside it plus the words people reach for
 * — and a query matches a section's label, its group, or one of those.
 *
 * Keywords are deliberately hand-written rather than scraped from the panels:
 * a panel's rows are loaded lazily and its copy changes for reasons that have
 * nothing to do with findability, so an index built from them would be both
 * unavailable at nav-render time and noisy. Keep an entry short — the terms
 * someone would type, not a summary of the page.
 */

export const SETTINGS_KEYWORDS = {
  myAccounts: [
    // Your profile lives at the top of this page, so its words have to find
    // it here.
    "profile",
    "avatar",
    "picture",
    "photo",
    "profile picture",
    "my name",
    "change my name",
    "rename",
    "display name",
    "timezone",
    "my email",
    "download",
    "mac app",
    "desktop app",
    "iphone app",
    "time zone",
    "mention",
    "role",
    "sign out",
    "log out",
  ],
  keychain: [
    "credentials",
    "secrets",
    "passwords",
    "logins",
    "api keys",
    "grants",
    "access request",
  ],
  preferences: [
    "default model",
    "default repository",
    "code workspace",
    "checkout",
    "worktree",
    "output style",
    "concise",
    "send with",
    "enter key",
    "steer",
    "queue",
    "follow-up",
    "suggestions",
    "quick replies",
    "predicted reply",
    "autocomplete",
    "links",
    "browser tab",
    "in-app browser",
    "previews",
    "microphone",
    "dictation",
    "output device",
    "personal prompt",
    "standing instructions",
  ],
  appearance: [
    "theme",
    "accent",
    "dark mode",
    "light mode",
    "color-blind",
    "time format",
    "24-hour",
    "12-hour",
    "clock",
    "am pm",
    "new layout",
    "steps",
    "thinking",
    "tool calls",
    "you should know",
    "pin",
    "transcript",
    "sidebar",
    "layout",
    "colors",
  ],
  notifications: [
    "push",
    "desktop notifications",
    "sound",
    "alerts",
    "reviews",
    "review requests",
    "team review requests",
    "code owners",
    "codeowners",
    "mentions",
    "collaborators",
    "reminders",
    "inbox",
  ],
  shortcuts: [
    "keyboard",
    "key bindings",
    "rebind",
    "hotkey",
    "chord",
    "command menu",
    "archive shortcut",
  ],
  general: [
    "sign in",
    "login",
    "authentication",
    "github",
    "workspace name",
    "instance name",
    "branding",
    "product name",
    "agent name",
    "identity",
    "persona",
    "default repo",
  ],
  setup: ["onboarding", "getting started", "checklist", "first run"],
  repos: [
    "acceleration",
    "dependency cache",
    "faster starts",
    "warm",
    "repositories",
    "projects",
    "checkout",
    "worktree",
    "branch",
    "clone",
  ],
  members: ["team", "people", "teammates", "access"],
  providers: [
    "providers",
    "default model",
    "openai key",
    "voice backend",
    "engine",
    "pi",
    "claude accounts",
    "codex",
    "xai",
    "grok",
    "supergrok",
    "api key",
    "fallback",
    "usage",
    "spend",
    "cost",
    "tokens",
    "credits",
    "limits",
    "quota",
  ],
  runners: ["run hosts", "machines", "workers", "capacity", "detached runs"],
  library: ["templates", "prompts", "skills", "starters", "commands"],
  sandboxes: [
    "daytona",
    "boat",
    "box",
    "tart",
    "mac vm",
    "macos",
    "use.computer",
    "usecomputer",
    "modal",
    "gpu",
    "t4",
    "l4",
    "isolation",
    "compute",
    "idle sleep",
    "resume script",
    "setup script",
    "sandbox agent",
  ],
  integrations: [
    "tools",
    "webhooks",
    "credentials",
    "github app",
    "private key",
    "client secret",
  ],
  connections: ["integrations"],
  accounts: [
    "slack",
    "github account",
    "oauth",
    "sign in",
    "connect account",
    "reconnect",
    "act as me",
    "personal token",
  ],
  workspaceConnections: [
    "mcp servers",
    "tools",
    "agents",
    "add mcp server",
    "apps",
    "plain",
    "linear",
    "stripe",
    "webhooks",
    "feed projects",
  ],
  memory: ["memories", "facts", "remember", "scopes"],
  automations: ["scheduled", "cron", "triggers", "watchers", "jobs"],
  goals: ["standing goals", "objectives"],
  security: ["scans", "deepsec", "vulnerabilities", "findings"],
  ingress: [
    "webhooks",
    "public",
    "github",
    "plain",
    "cloudflare tunnel",
    "caddy",
    "dns",
    "oidc",
    "workload identity",
  ],
  storage: [
    "assets",
    "s3",
    "r2",
    "bucket",
    "object storage",
    "cloudflare",
    "server health",
    "cpu",
    "memory",
    "disk",
  ],
  deploys: ["releases", "restart", "version"],
  machines: ["compute", "where sessions run", "hosts"],
  server: ["server", "instance", "admin", "operator"],
  papercuts: ["friction", "annoyances"],
  audit: ["history", "events", "who did what"],
};

const SETTINGS_KEYWORD_LOOKUP = new Map<string, string[]>(
  Object.entries(SETTINGS_KEYWORDS),
);

export type SectionLike = {
  key: string;
  label: string;
  group?: string;
  /** The parts shown on this section's page (Keychain on Account): a
   *  query that finds one finds the page, named under it. */
  parts?: SectionPart[];
};

type SectionPart<K extends string = string> = { key: K; label: string };

export type SectionHit<T extends SectionLike> = {
  item: T;
  /** The keyword that matched, when the label itself did not — shown under
   *  the row so a result that looks unrelated explains itself. */
  hint?: string;
  /** The part of the page the query found, which a click opens. */
  part?: T["key"];
};

/**
 * Filter sections against a query. An empty query returns everything with no
 * hints, so callers can render one list either way.
 */
export function matchSections<T extends SectionLike>(
  items: T[],
  query: string,
): SectionHit<T>[] {
  const q = query.trim().toLowerCase();
  if (!q) return items.map((item) => ({ item }));
  const hits: SectionHit<T>[] = [];
  for (const item of items) {
    if (
      item.label.toLowerCase().includes(q) ||
      item.group?.toLowerCase().includes(q)
    ) {
      hits.push({ item });
      continue;
    }
    const hint = SETTINGS_KEYWORD_LOOKUP.get(item.key)?.find((keyword) =>
      keyword.includes(q),
    );
    if (hint) {
      hits.push({ item, hint });
      continue;
    }
    const part = partHit(item.parts ?? [], q);
    if (part) hits.push({ item, ...part });
  }
  return hits;
}

/** The part of a page a query names, by its label or one of its keywords
 *  ("Keychain · api keys"). */
function partHit<K extends string>(
  parts: SectionPart<K>[],
  q: string,
): { hint: string; part: K } | undefined {
  for (const part of parts) {
    if (part.label.toLowerCase().includes(q))
      return { hint: part.label, part: part.key };
    const keyword = SETTINGS_KEYWORD_LOOKUP.get(part.key)?.find((entry) =>
      entry.includes(q),
    );
    if (keyword) return { hint: `${part.label} · ${keyword}`, part: part.key };
  }
  return undefined;
}
