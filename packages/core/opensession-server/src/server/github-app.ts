/**
 * GitHub App installation tokens (server-to-server).
 *
 * The org's GitHub App (the same one behind per-user sign-in,
 * github-auth.ts) mints short-lived installation access tokens from its
 * private key. Separate read, write, and repository-scoped permission sets
 * come from shared/github-app-permissions.ts.
 *
 * Key file: ~/.opensession/github-app.pem (0600), override with
 * OPENSESSION_GITHUB_APP_KEY (a file path). The JWT issuer is the App client
 * id from github-auth.ts.
 *
 * One App may be installed on several accounts. The installation that serves
 * a call is selected from the repository owner (`acme/app` mints against the
 * acme installation); `integrations.github.installationOwner` is only the
 * default for calls that name no repository. Tokens are cached on globalThis
 * per installation and permission scope; they live 1h and refresh 5 min
 * early. GitHub App authority fails closed when identity, key, installation
 * selection, or permissions are invalid. It never falls back to ambient gh,
 * SSH credentials, or a connected human.
 */
import { createSign } from "node:crypto";
import { mkdir, readFile, rm, stat } from "node:fs/promises";
import { dirname } from "node:path";
import { githubAppIdentity, githubUserAuthSettings } from "./github-auth";
import { githubCliAccount } from "./github-cli-account";
import { stateDir } from "./paths";
import { configuredIntegration } from "./config";
import { githubGitCredentialEnv } from "./github-git-credential";
import {
  additionalGithubAppForOwner,
  additionalGithubAppKeyPath,
  additionalGithubApps,
  githubWebhookPath,
  missingGithubAppMessage,
  type AdditionalGithubApp,
} from "./github-app-registry";
import { writeFileAtomicAsync } from "./shared/atomic-write";
import {
  GITHUB_APP_CHECKS_PERMISSIONS as CHECKS_PERMISSIONS,
  GITHUB_APP_DEPLOYMENTS_PERMISSIONS as DEPLOYMENTS_PERMISSIONS,
  GITHUB_APP_CODE_PERMISSIONS as CODE_PERMISSIONS,
  GITHUB_APP_READ_PERMISSIONS as READ_PERMISSIONS,
  GITHUB_APP_WRITE_PERMISSIONS as WRITE_PERMISSIONS,
  withReadOnlyContents,
} from "../shared/github-app-permissions";

let keyPathOverride: string | undefined;

function keyPath(): string {
  return (
    keyPathOverride ||
    process.env.OPENSESSION_GITHUB_APP_KEY ||
    stateDir("github-app.pem")
  );
}

/** Test seam: isolate key mutations from the operator's real key file. */
export async function __setGithubAppKeyPathForTest(
  path: string | undefined,
): Promise<void> {
  keyPathOverride = path;
  await loadGithubAppKeyState();
}

// Whether the private key file exists, per key path. Synchronous readers
// (githubAppConfigured sits on hot request and run paths) get the last
// answer without touching the disk; a read older than KEY_STATE_REFRESH_MS
// re-checks in the background, so a key installed or removed by another
// process is noticed within a second. This process's own writes update it
// at once.
const KEY_STATE_REFRESH_MS = 1_000;
const keyState = new Map<
  string,
  { present: boolean; checkedAt: number; pending?: Promise<boolean> }
>();

function refreshKeyState(path: string): Promise<boolean> {
  const current = keyState.get(path);
  if (current?.pending) return current.pending;
  const pending = stat(path).then(
    () => true,
    () => false,
  );
  const entry: {
    present: boolean;
    checkedAt: number;
    pending?: Promise<boolean>;
  } = {
    present: current?.present ?? false,
    checkedAt: current?.checkedAt ?? -Infinity,
    pending,
  };
  keyState.set(path, entry);
  return pending.then((present) => {
    if (keyState.get(path) === entry) {
      entry.present = present;
      entry.checkedAt = performance.now();
      entry.pending = undefined;
    }
    return keyState.get(path)!.present;
  });
}

function setKeyState(path: string, present: boolean): void {
  keyState.set(path, { present, checkedAt: performance.now() });
}

/** Re-check whether the App key exists, fresh from disk. Runs at import; a
 * caller that just changed the key file outside this module awaits it. */
export function loadGithubAppKeyState(): Promise<boolean> {
  return refreshKeyState(keyPath());
}

/** The key's text, or null when no key file exists. */
async function readKey(path: string): Promise<string | null> {
  try {
    const key = await readFile(path, "utf8");
    setKeyState(path, true);
    return key;
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") throw error;
    setKeyState(path, false);
    return null;
  }
}

type AppTokenCache = {
  token: string;
  expiresAt: number; // ms epoch
};

const g = globalThis as {
  /** Installation tokens keyed by client id, installation id, and permission
   * scope. A read-only token and a write token carry different permission
   * sets, and each installation mints its own, so none share a slot. */
  __ghAppTokenCache?: Map<string, AppTokenCache>;
  /** Selectors already warned about, so a broken installation logs once. */
  __ghAppTokenWarned?: Set<string>;
  __ghAppLastMintOk?: boolean;
  __ghAppLastMintIdentity?: string;
  __ghBotIdentity?: {
    login: string;
    identity: { name: string; email: string };
  };
  __ghAppInstallationsCache?: {
    clientId: string;
    at: number;
    installations: GithubAppInstallationAccount[];
  } | null;
  /** The same directory for each additional App, keyed by client id. */
  __ghExtraAppInstallationsCache?: Map<
    string,
    { at: number; installations: GithubAppInstallationAccount[] }
  >;
};

/** The App a call authenticates as: the primary App (`id` null, the classic
 * `integrations.github` fields and github-app.pem) or one of the additional
 * per-account Apps (github-app-registry.ts). */
interface AppCredentials {
  id: string | null;
  clientId: string | null;
  keyPath: string;
}

function primaryAppCredentials(): AppCredentials {
  return {
    id: null,
    clientId: githubUserAuthSettings().clientId,
    keyPath: keyPath(),
  };
}

function additionalAppCredentials(app: AdditionalGithubApp): AppCredentials {
  return {
    id: app.id,
    clientId: app.clientId,
    keyPath: additionalGithubAppKeyPath(app.id),
  };
}

/** The App that serves repositories under `owner`: the additional App that
 * belongs to that account when one is configured, the primary App otherwise.
 * With no additional Apps this is always the primary App, exactly as before. */
function appForOwner(owner?: string | null): AppCredentials {
  const extra = owner ? additionalGithubAppForOwner(owner) : null;
  return extra ? additionalAppCredentials(extra) : primaryAppCredentials();
}

function tokenCache(): Map<string, AppTokenCache> {
  return (g.__ghAppTokenCache ??= new Map());
}

/** Drop every cached token and the installation directory: they belonged to
 * a previous key or App identity. */
function clearAppCaches(): void {
  g.__ghAppTokenCache = new Map();
  g.__ghAppInstallationsCache = null;
  g.__ghExtraAppInstallationsCache = new Map();
}

/** The owner half of `owner/name`, or null when the value is not exactly one
 * owner and one repository. */
export function githubRepoOwner(ghRepo: string | undefined): string | null {
  if (!ghRepo) return null;
  const [owner, repo, extra] = ghRepo.split("/");
  return owner && repo && extra === undefined ? owner : null;
}

// READ_PERMISSIONS / WRITE_PERMISSIONS are the canonical sets imported at the
// top of the file (shared/github-app-permissions) — the same definition the
// create-app URL grants, so a mint never asks for a scope the App was not
// granted. Still installation-scoped, so an out-of-org write fails at GitHub's
// side as well (security-model.md, GitHub credential scoping). If the App does
// not hold a set, minting fails closed.

function appJwt(clientId: string, key: string): string {
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o: object) =>
    Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iat: now - 60, exp: now + 540, iss: clientId })}`;
  const sig = createSign("RSA-SHA256")
    .update(unsigned)
    .sign(key)
    .toString("base64url");
  return `${unsigned}.${sig}`;
}

export interface GithubAppInstallationAccount {
  /** GitHub's numeric installation id, the token-mint selector. */
  id: number;
  /** Account login, e.g. "my-organization". */
  login: string;
  /** GitHub account type: "User" or "Organization". */
  type: string;
}

/** App-JWT headers, or null when the App identity or key is missing. */
async function appAuthHeaders(
  app: AppCredentials = primaryAppCredentials(),
): Promise<Record<string, string> | null> {
  const { clientId } = app;
  if (!clientId) return null;
  const key = await readKey(app.keyPath);
  if (key === null) return null;
  return {
    Authorization: `Bearer ${appJwt(clientId, key)}`,
    Accept: "application/vnd.github+json",
  };
}

/** Every account the App is installed on, listed with the App JWT alone (no
 * installation token involved, so this answers even when the default owner
 * matches no installation). Null when the App identity or key is missing or
 * GitHub cannot answer: "unknown", never "none". Briefly cached because the
 * setup picker refetches each time it opens; `fresh` bypasses the cache when a
 * just-installed account is expected. */
export async function listGithubAppInstallations(
  opts: { fresh?: boolean } = {},
): Promise<GithubAppInstallationAccount[] | null> {
  return listAppInstallations(primaryAppCredentials(), opts);
}

/** Every account any configured App reaches: the primary App's
 * installations plus each additional App's own account. Null exactly when the
 * primary App's directory is unknown, as with listGithubAppInstallations; with
 * no additional Apps the two answer the same. Token minting for each listed
 * login (githubToken({ owner })) picks the App that serves it. */
export async function listEveryGithubAppInstallation(
  opts: { fresh?: boolean } = {},
): Promise<GithubAppInstallationAccount[] | null> {
  const primary = await listGithubAppInstallations(opts);
  const extras = additionalGithubApps();
  if (!primary || !extras.length) return primary;
  const byLogin = new Map(primary.map((i) => [i.login.toLowerCase(), i]));
  const lists = await Promise.all(
    extras.map((app) => listAdditionalGithubAppInstallations(app, opts)),
  );
  extras.forEach((app, index) => {
    const own = lists[index]?.find(
      (i) => i.login.toLowerCase() === app.owner.toLowerCase(),
    );
    if (own) byLogin.set(own.login.toLowerCase(), own);
  });
  return [...byLogin.values()];
}

/** The installation directory of one additional App (normally just its
 * owner's account; a private App cannot be installed anywhere else). */
export async function listAdditionalGithubAppInstallations(
  app: AdditionalGithubApp,
  opts: { fresh?: boolean } = {},
): Promise<GithubAppInstallationAccount[] | null> {
  return listAppInstallations(additionalAppCredentials(app), opts);
}

function cachedInstallations(
  app: AppCredentials,
): GithubAppInstallationAccount[] | null {
  if (!app.clientId) return null;
  const cached =
    app.id === null
      ? g.__ghAppInstallationsCache?.clientId === app.clientId
        ? g.__ghAppInstallationsCache
        : null
      : g.__ghExtraAppInstallationsCache?.get(app.clientId);
  return cached && Date.now() - cached.at < 60_000
    ? cached.installations
    : null;
}

function hasCachedInstallations(app: AppCredentials): boolean {
  if (!app.clientId) return false;
  return app.id === null
    ? !!g.__ghAppInstallationsCache
    : !!g.__ghExtraAppInstallationsCache?.has(app.clientId);
}

function cacheInstallations(
  app: AppCredentials,
  installations: GithubAppInstallationAccount[],
): void {
  if (!app.clientId) return;
  if (app.id === null) {
    g.__ghAppInstallationsCache = {
      clientId: app.clientId,
      at: Date.now(),
      installations,
    };
  } else {
    (g.__ghExtraAppInstallationsCache ??= new Map()).set(app.clientId, {
      at: Date.now(),
      installations,
    });
  }
}

async function listAppInstallations(
  app: AppCredentials,
  opts: { fresh?: boolean },
): Promise<GithubAppInstallationAccount[] | null> {
  const { clientId } = app;
  if (!clientId || !(await refreshKeyState(app.keyPath))) return null;
  const cached = opts.fresh ? null : cachedInstallations(app);
  if (cached) return cached;
  try {
    const headers = await appAuthHeaders(app);
    if (!headers) return null;
    const installations: GithubAppInstallationAccount[] = [];
    for (let page = 1; ; page++) {
      const res = await fetch(
        `https://api.github.com/app/installations?per_page=100&page=${page}`,
        { headers, signal: AbortSignal.timeout(15_000) },
      );
      const body: unknown = await res.json().catch(() => null);
      if (!res.ok || !Array.isArray(body)) return null;
      for (const installation of body) {
        if (!installation || typeof installation !== "object") continue;
        const id = "id" in installation ? installation.id : undefined;
        const account =
          "account" in installation &&
          installation.account &&
          typeof installation.account === "object"
            ? installation.account
            : null;
        const login = account && "login" in account ? account.login : undefined;
        const type = account && "type" in account ? account.type : undefined;
        if (typeof id !== "number" || typeof login !== "string" || !login)
          continue;
        installations.push({
          id,
          login,
          type: typeof type === "string" ? type : "",
        });
      }
      if (body.length < 100) break;
    }
    // An empty directory is not cached: a just-installed App can take a moment
    // to appear, and callers retry that edge.
    if (installations.length) cacheInstallations(app, installations);
    return installations;
  } catch {
    return null;
  }
}

/** The account pinned as the App's default installation, from config
 * (installationOwner, with the setup-era appOrg as fallback). Empty when
 * nothing is pinned yet. Only calls that name no repository use it. */
export function configuredGithubInstallationOwner(): string {
  const github = configuredIntegration("github");
  return String(github.installationOwner || github.appOrg || "").trim();
}

/** Which installation a call is for: an explicit repository owner, or the
 * configured default (numeric installationId, then installationOwner). Part
 * of every cache key so a changed default never reuses another
 * installation's token. */
function installationSelector(owner?: string): string {
  if (owner) {
    const extra = additionalGithubAppForOwner(owner);
    return `${extra ? `app:${extra.id}:` : ""}owner:${owner.toLowerCase()}`;
  }
  const github = configuredIntegration("github");
  const configuredId =
    typeof github.installationId === "number" ? github.installationId : "";
  return `default:${configuredId}:${configuredGithubInstallationOwner().toLowerCase()}`;
}

type SelectedInstallation = { id: number; owner: string };

/** Resolve the installation for an owner (or the default). An owner the App is
 * not installed on fails closed; so does a missing default when the App is
 * installed on several accounts. */
async function selectInstallation(
  owner: string | undefined,
  headers: Record<string, string>,
  app: AppCredentials = primaryAppCredentials(),
): Promise<SelectedInstallation> {
  if (app.id !== null) return selectAdditionalAppInstallation(owner, app);
  const github = configuredIntegration("github");
  const configuredId =
    typeof github.installationId === "number"
      ? github.installationId
      : undefined;
  if (!owner && configuredId) {
    const res = await fetch(
      `https://api.github.com/app/installations/${configuredId}`,
      { headers },
    );
    const installation = (await res.json().catch(() => null)) as {
      account?: { login?: string };
    } | null;
    const login = installation?.account?.login;
    if (!res.ok || !login)
      throw new Error(`cannot resolve installation owner (${res.status})`);
    return { id: configuredId, owner: login };
  }
  const wanted = (owner || configuredGithubInstallationOwner()).toLowerCase();
  const pick = (installs: GithubAppInstallationAccount[]) =>
    wanted
      ? installs.find((i) => i.login.toLowerCase() === wanted)
      : installs.length === 1
        ? installs[0]
        : undefined;
  let installs = await listGithubAppInstallations();
  let selected = installs ? pick(installs) : undefined;
  // A miss may be a stale directory (the App was just installed on this
  // account). Look once more before refusing.
  if (!selected && g.__ghAppInstallationsCache) {
    installs = await listGithubAppInstallations({ fresh: true });
    selected = installs ? pick(installs) : undefined;
  }
  if (!installs) throw new Error("cannot list GitHub App installations");
  if (!installs.length) throw new Error("no installations");
  if (!selected) {
    throw new Error(
      wanted
        ? missingGithubAppMessage(owner || wanted)
        : "multiple GitHub App installations; configure integrations.github.installationOwner",
    );
  }
  return { id: selected.id, owner: selected.login };
}

/** An additional App serves exactly its owner's installation. */
async function selectAdditionalAppInstallation(
  owner: string | undefined,
  app: AppCredentials,
): Promise<SelectedInstallation> {
  const wanted = owner?.toLowerCase();
  if (!wanted) throw new Error("an additional GitHub App needs an owner");
  const pick = (installs: GithubAppInstallationAccount[] | null) =>
    installs?.find((i) => i.login.toLowerCase() === wanted);
  let installs = await listAppInstallations(app, {});
  let selected = pick(installs);
  if (!selected && hasCachedInstallations(app)) {
    installs = await listAppInstallations(app, { fresh: true });
    selected = pick(installs);
  }
  if (!installs) throw new Error("cannot list GitHub App installations");
  if (!selected) throw new Error(missingGithubAppMessage(owner!));
  return { id: selected.id, owner: selected.login };
}

/**
 * Installation access token, or null when the App identity, key, installation
 * selection, or permissions are invalid. `owner` selects the installation for
 * that repository owner; without it the configured default installation
 * serves. Callers treat null as a closed credential boundary.
 */
export interface GithubInstallationCredential {
  token: string;
  /** Stable across token refresh and permission sets; never contains a token. */
  rateLimitKey: string;
}

/** Which permission set a service mint asks for. `checks` exists only for the
 *  approval gate's check runs (GITHUB_APP_CHECKS_PERMISSIONS), `deployments`
 *  only for the session link on PRs (GITHUB_APP_DEPLOYMENTS_PERMISSIONS). */
type MintScope = "read" | "write" | "checks" | "deployments";

function mintScope(opts: {
  write?: boolean;
  checks?: boolean;
  deployments?: boolean;
}): MintScope {
  if (opts.checks) return "checks";
  if (opts.deployments) return "deployments";
  return opts.write ? "write" : "read";
}

const MINT_PERMISSIONS: Record<MintScope, Record<string, string>> = {
  read: READ_PERMISSIONS,
  write: WRITE_PERMISSIONS,
  checks: CHECKS_PERMISSIONS,
  deployments: DEPLOYMENTS_PERMISSIONS,
};

export async function githubAppInstallationToken(
  opts: { write?: boolean; owner?: string } = {},
): Promise<string | null> {
  return (await installationCredential(opts))?.token ?? null;
}

async function installationCredential(opts: {
  write?: boolean;
  checks?: boolean;
  deployments?: boolean;
  owner?: string;
}): Promise<GithubInstallationCredential | null> {
  const app = appForOwner(opts.owner);
  const { clientId } = app;
  const selector = installationSelector(opts.owner);
  const identity = `${clientId || ""}:${selector}`;
  // Health snapshots follow the default installation only: one organization
  // the App is not installed on must not report the whole credential dead.
  const noteHealth = (ok: boolean) => {
    if (opts.owner) return;
    g.__ghAppLastMintOk = ok;
    g.__ghAppLastMintIdentity = identity;
  };
  const headers = await appAuthHeaders(app).catch(() => null);
  if (!headers) {
    noteHealth(false);
    return null;
  }
  try {
    const installation = await selectInstallation(opts.owner, headers, app);
    const rateLimitKey = `installation:${clientId}:${installation.id}`;
    const scope = mintScope(opts);
    const cacheKey = `${clientId}:${installation.id}:${scope}`;
    const cached = tokenCache().get(cacheKey);
    if (cached && cached.expiresAt - Date.now() > 5 * 60_000) {
      noteHealth(true);
      return { token: cached.token, rateLimitKey };
    }
    const tok = await mintInstallationToken(installation.id, headers, {
      permissions: MINT_PERMISSIONS[scope],
    });
    tokenCache().set(cacheKey, {
      token: tok.token,
      expiresAt: tok.expires_at
        ? Date.parse(tok.expires_at)
        : Date.now() + 55 * 60_000,
    });
    g.__ghAppTokenWarned?.delete(selector);
    noteHealth(true);
    return { token: tok.token, rateLimitKey };
  } catch (e) {
    noteHealth(false);
    const warned = (g.__ghAppTokenWarned ??= new Set());
    if (!warned.has(selector)) {
      warned.add(selector);
      console.warn(
        `[github-app] installation token unavailable (${selector}): ${String(e).slice(0, 200)}`,
      );
    }
    return null;
  }
}

/**
 * One installation-token mint. A set that asks for contents:write against an
 * installation that only holds contents:read is refused as a whole (mints are
 * all-or-nothing), which would take reviews and comments down with pushes.
 * Retry once with contents narrowed to read and warn: the token still
 * comments and reviews, and a push fails with a clear 403 instead of every
 * App operation failing at once.
 */
async function mintInstallationToken(
  installationId: number,
  headers: Record<string, string>,
  body: { repositories?: string[]; permissions: Record<string, string> },
): Promise<{ token: string; expires_at?: string }> {
  const mint = async (permissions: Record<string, string>) => {
    const res = await fetch(
      `https://api.github.com/app/installations/${installationId}/access_tokens`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ ...body, permissions }),
      },
    );
    const tok = (await res.json()) as { token?: string; expires_at?: string };
    return { ok: res.ok && !!tok.token, status: res.status, tok };
  };
  const first = await mint(body.permissions);
  if (first.ok) return first.tok as { token: string; expires_at?: string };
  const narrowed = withReadOnlyContents(body.permissions);
  if (narrowed !== body.permissions) {
    const retry = await mint(narrowed);
    if (retry.ok) {
      const warned = (g.__ghAppTokenWarned ??= new Set());
      const key = `contents-write:${installationId}`;
      if (!warned.has(key)) {
        warned.add(key);
        console.warn(
          `[github-app] installation ${installationId} refused contents:write (${first.status}); minted with contents:read. Branch pushes fail until the App's Contents permission is restored to read and write.`,
        );
      }
      return retry.tok as { token: string; expires_at?: string };
    }
  }
  throw new Error(
    `mint failed (${first.status}): ${JSON.stringify(first.tok).slice(0, 120)}`,
  );
}

/** The selected GitHub credential for REST/GraphQL calls. GitHub App
 * installation tokens are the only service credential. `repo` (`owner/name`)
 * or `owner` selects the installation for that owner; a malformed repo fails
 * closed. Without either, the configured default installation serves. */
export async function githubToken(
  opts: { write?: boolean; repo?: string; owner?: string } = {},
): Promise<string | null> {
  return (await githubInstallationCredential(opts))?.token ?? null;
}

/** Return the token together with the identity selected for its mint. */
export async function githubInstallationCredential(
  opts: {
    write?: boolean;
    /** Mint the approval gate's checks-only set instead of read/write. */
    checks?: boolean;
    /** Mint the session-deployment set instead of read/write. */
    deployments?: boolean;
    repo?: string;
    owner?: string;
  } = {},
): Promise<GithubInstallationCredential | null> {
  if (!githubConfiguredCredential()) {
    // A server one person runs has no App: it acts as them throughout.
    const own = await githubCliAccount();
    return own
      ? { token: own.token, rateLimitKey: `user:${own.login.toLowerCase()}` }
      : null;
  }
  const owner =
    opts.repo !== undefined ? githubRepoOwner(opts.repo) : opts.owner || null;
  if (opts.repo !== undefined && !owner) return null;
  return installationCredential({
    ...(opts.write ? { write: true } : {}),
    ...(opts.checks ? { checks: true } : {}),
    ...(opts.deployments ? { deployments: true } : {}),
    ...(owner ? { owner } : {}),
  });
}

/** The `owner/name` a GitHub REST path addresses (`/repos/{owner}/{name}/…`),
 * so a call built from a path still mints against that owner's installation.
 * Null for paths outside `/repos/`. */
export function githubRepoFromApiPath(path: string): string | null {
  const match = path.match(/^\/repos\/([^/?#]+)\/([^/?#]+)(?:[/?#]|$)/);
  return match ? `${match[1]}/${match[2]}` : null;
}

/** Whether the App has the complete identity needed for service work.
 * Installation owner is optional: repository calls select by repository owner,
 * while repo-less calls use the default owner when one is configured. */
export function githubConfiguredCredential(): boolean {
  return githubAppConfigured() && !!githubAppIdentity().slug;
}

/** Last observed App availability for synchronous health snapshots. Startup and
 * every default-installation GitHub request update this state through
 * installation-token minting. */
export function githubAppCredentialHealth():
  | "operational"
  | "unavailable"
  | "unchecked" {
  if (!githubConfiguredCredential()) return "unavailable";
  const identity = `${githubUserAuthSettings().clientId || ""}:${installationSelector()}`;
  if (
    g.__ghAppLastMintIdentity !== identity ||
    g.__ghAppLastMintOk === undefined
  )
    return "unchecked";
  return g.__ghAppLastMintOk ? "operational" : "unavailable";
}

/** Whether a private key is stored for the GitHub App. */
export function githubAppPrivateKeyConfigured(): boolean {
  const path = keyPath();
  const state = keyState.get(path);
  if (!state || performance.now() - state.checkedAt >= KEY_STATE_REFRESH_MS)
    void refreshKeyState(path);
  return state?.present ?? false;
}

/** Whether a GitHub App can mint installation tokens (client id + private key). */
export function githubAppConfigured(): boolean {
  return !!githubUserAuthSettings().clientId && githubAppPrivateKeyConfigured();
}

/** Point the App-level webhook at the public callback gateway after ingress is
 * configured. The manifest already granted the event subscriptions and stored
 * this shared secret; authenticating as the App lets Domains connect the URL
 * later without sending the operator back through GitHub's settings UI. */
export async function updateGithubAppWebhook(
  publicOrigin: string,
  secret: string,
  extra?: AdditionalGithubApp,
): Promise<void> {
  const origin = new URL(publicOrigin);
  if (origin.protocol !== "https:" || origin.pathname !== "/") {
    throw new Error("GitHub webhooks require a public HTTPS origin");
  }
  if (!secret || /[\r\n\0]/.test(secret)) {
    throw new Error("GitHub webhook secret is missing or invalid");
  }
  const app = extra ? additionalAppCredentials(extra) : primaryAppCredentials();
  const { clientId } = app;
  const key = clientId ? await readKey(app.keyPath) : null;
  if (!clientId || key === null) {
    throw new Error("GitHub App credentials are not configured");
  }
  const response = await fetch("https://api.github.com/app/hook/config", {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${appJwt(clientId, key)}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "opensession",
    },
    body: JSON.stringify({
      url: `${origin.origin}${githubWebhookPath(extra?.id)}`,
      content_type: "json",
      secret,
      insecure_ssl: "0",
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`GitHub rejected the webhook update (${response.status})`);
  }
}

/** Persist the App's private key (0600) at the key path — the piece the device-flow
 *  setup never captured, so installation tokens (bot/agent, checks-read) could
 *  never mint. The App-manifest flow returns this PEM at creation. Drops any
 *  cached installation token, which belonged to a previous key. Honors the
 *  OPENSESSION_GITHUB_APP_KEY override so an ops-managed key is never clobbered. */
export async function writeGithubAppKey(pem: string): Promise<void> {
  if (process.env.OPENSESSION_GITHUB_APP_KEY)
    throw new Error(
      "OPENSESSION_GITHUB_APP_KEY is set; not overwriting an ops-managed key",
    );
  const path = keyPath();
  await writeFileAtomicAsync(
    path,
    pem.endsWith("\n") ? pem : `${pem}\n`,
    0o600,
  );
  setKeyState(path, true);
  clearAppCaches();
}

/** Remove only a UI-managed key. An ops-managed path is external authority and
 * must never be mutated by the Settings removal flow. */
export async function removeGithubAppKey(): Promise<void> {
  // The App config may be UI-managed while its key path is ops-managed. In
  // that mixed mode, preserve the external file but still invalidate tokens.
  if (!process.env.OPENSESSION_GITHUB_APP_KEY) {
    const path = keyPath();
    await rm(path, { force: true });
    setKeyState(path, false);
  }
  clearAppCaches();
}

/** Keep the key and matching config mutation in one recoverable transaction.
 * `undefined` leaves the key alone, `null` removes it, and a string replaces
 * it. If the config commit fails, restore the exact prior key atomically. */
export async function commitGithubAppKeyMutation<T>(
  key: string | null | undefined,
  commitConfig: () => T | Promise<T>,
): Promise<T> {
  if (
    key === undefined ||
    (key === null && process.env.OPENSESSION_GITHUB_APP_KEY)
  ) {
    if (key === null) clearAppCaches();
    return commitConfig();
  }
  if (key !== null && process.env.OPENSESSION_GITHUB_APP_KEY)
    throw new Error(
      "OPENSESSION_GITHUB_APP_KEY is set; not overwriting an ops-managed key",
    );

  const path = keyPath();
  const previous = await readKey(path);
  if (key === null) await removeGithubAppKey();
  else await writeGithubAppKey(key);
  try {
    return await commitConfig();
  } catch (error) {
    if (previous === null) await rm(path, { force: true });
    else await writeFileAtomicAsync(path, previous, 0o600);
    setKeyState(path, previous !== null);
    clearAppCaches();
    throw error;
  }
}

/** Whether an additional App's private key is on disk, fresh from disk. */
export function loadAdditionalGithubAppKeyState(
  app: AdditionalGithubApp,
): Promise<boolean> {
  return refreshKeyState(additionalGithubAppKeyPath(app.id));
}

/** Store or remove an additional App's private key around a config commit,
 * restoring the previous key when the commit fails (the same transaction
 * shape as commitGithubAppKeyMutation). `null` removes the key. */
export async function commitAdditionalGithubAppKeyMutation<T>(
  id: string,
  key: string | null,
  commitConfig: () => T | Promise<T>,
): Promise<T> {
  const path = additionalGithubAppKeyPath(id);
  const previous = await readKey(path);
  if (key === null) {
    await rm(path, { force: true });
    setKeyState(path, false);
  } else {
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    await writeFileAtomicAsync(
      path,
      key.endsWith("\n") ? key : `${key}\n`,
      0o600,
    );
    setKeyState(path, true);
  }
  clearAppCaches();
  try {
    return await commitConfig();
  } catch (error) {
    if (previous === null) await rm(path, { force: true });
    else await writeFileAtomicAsync(path, previous, 0o600);
    setKeyState(path, previous !== null);
    clearAppCaches();
    throw error;
  }
}

/**
 * A one-repository installation token for Runner workspace materialization.
 * It is intentionally separate from the read-only check token above: the
 * Runner receives it only in its one workspace_prepare frame and discards its
 * askpass helper immediately after git finishes. It is never persisted in a
 * session file, host spec, URL, transcript, or Runner registry.
 */
export function githubRepositoryMatchesInstallation(
  ghRepo: string,
  installationOwner: string | undefined,
): boolean {
  const owner = githubRepoOwner(ghRepo);
  return (
    !!owner &&
    !!installationOwner &&
    owner.toLowerCase() === installationOwner.toLowerCase()
  );
}

/** The repository names (no owner) one run's token covers: `ghRepo` first,
 * then each of `alsoRepos` under the same owner, deduplicated. An
 * installation token belongs to one installation, so a repository under a
 * different owner can never ride along; it is dropped with a warning. */
export function githubRunTokenRepositories(
  ghRepo: string,
  alsoRepos: readonly string[] = [],
): string[] {
  const owner = githubRepoOwner(ghRepo)?.toLowerCase();
  const names = [ghRepo.split("/")[1]];
  for (const other of alsoRepos) {
    const [otherOwner, name, ...rest] = other.split("/");
    if (!name || rest.length || otherOwner?.toLowerCase() !== owner) {
      console.warn(
        `[github-app] ${other} left out of the ${ghRepo} run token: not under the same owner`,
      );
      continue;
    }
    if (!names.some((n) => n.toLowerCase() === name.toLowerCase()))
      names.push(name);
  }
  return names;
}

export async function githubAppRepositoryToken(
  ghRepo: string,
  opts: {
    readOnly?: boolean;
    /** More `owner/name` repositories the same token should reach: a
     *  session's attached repositories. Same owner only
     *  (githubRunTokenRepositories). */
    alsoRepos?: readonly string[];
  } = {},
): Promise<string | null> {
  if (!githubConfiguredCredential()) return null;
  const owner = githubRepoOwner(ghRepo);
  const repo = ghRepo.split("/")[1];
  if (!owner || !repo) return null;
  const app = appForOwner(owner);
  const headers = await appAuthHeaders(app).catch(() => null);
  if (!headers) return null;
  const repositories = githubRunTokenRepositories(ghRepo, opts.alsoRepos);
  try {
    // The installation is the one for this repository's owner, minted by the
    // App that serves that owner. An owner no App is installed on fails
    // closed here, and GitHub refuses the mint anyway when the installation
    // cannot see the repository.
    const installation = await selectInstallation(owner, headers, app);
    if (!githubRepositoryMatchesInstallation(ghRepo, installation.owner)) {
      throw new Error(`installation belongs to ${installation.owner}`);
    }
    // Code runs can push their branch, reply, and inspect the failing checks
    // and Actions logs they are expected to repair. Read-only callers
    // (ask-mode runs) get the read set: the same visibility with no write
    // capability behind it.
    const permissions = opts.readOnly ? READ_PERMISSIONS : CODE_PERMISSIONS;
    try {
      const token = await mintInstallationToken(installation.id, headers, {
        repositories,
        permissions,
      });
      return token.token;
    } catch (error) {
      // GitHub refuses the whole mint when the installation cannot see one
      // of the attached repositories. The run still gets its own repository
      // rather than nothing.
      if (repositories.length === 1) throw error;
      console.warn(
        `[github-app] token for ${owner}/${repositories.join(",")} refused (is the App installed on every one of them?); minting ${ghRepo} alone: ${String(error).slice(0, 160)}`,
      );
      const token = await mintInstallationToken(installation.id, headers, {
        repositories: [repo],
        permissions,
      });
      return token.token;
    }
  } catch (error) {
    console.warn(
      `[github-app] repository token unavailable for ${owner}/${repo}: ${String(error).slice(0, 160)}`,
    );
    return null;
  }
}

/**
 * Env overlay that makes `gh` authenticate with the installation token
 * (GH_TOKEN beats hosts.yml), or null when unavailable.
 */
export async function githubAppEnv(
  repo?: string,
): Promise<Record<string, string> | null> {
  const token = await githubToken(repo ? { repo } : {});
  return token ? { GH_TOKEN: token } : null;
}

/** For runs GitHub itself starts: an App token or none. A person's own login
 *  (github-cli-account.ts) reaches everything they can, so work that reads
 *  other people's words never holds it. */
async function appOnlyToken(opts?: {
  write?: boolean;
}): Promise<string | null> {
  return githubConfiguredCredential() ? githubToken(opts) : null;
}

/** Ephemeral Git + gh capability for one trusted GitHub code run. The token is
 * process-local and never written into Git config, URLs, session files, or the
 * run journal. */
export async function githubServiceCredentialEnv(
  ghRepo?: string,
  alsoRepos?: readonly string[],
): Promise<Record<string, string>> {
  const token = ghRepo
    ? await githubAppRepositoryToken(ghRepo, { alsoRepos })
    : await appOnlyToken({ write: true });
  // Even a failed mint carries the process-local SSH-to-HTTPS rewrite. That
  // turns an existing git@github.com origin into a non-interactive HTTPS
  // failure instead of escaping through a host SSH key.
  return githubGitCredentialEnv(token || "");
}

/** Read-only sibling of githubServiceCredentialEnv for runs that inspect
 * GitHub state through `gh` while processing untrusted repository content:
 * same fail-closed env shape (including the SSH-to-HTTPS rewrite), minting
 * the repository-scoped read permission set so nothing behind the token can
 * write. */
export async function githubServiceReadOnlyEnv(
  ghRepo?: string,
  alsoRepos?: readonly string[],
): Promise<Record<string, string>> {
  const token = ghRepo
    ? await githubAppRepositoryToken(ghRepo, { readOnly: true, alsoRepos })
    : await appOnlyToken();
  return githubGitCredentialEnv(token || "");
}

/**
 * Give a run's GitHub env the right credential for every repository it spans
 * that an additional per-account App serves (github-app-registry.ts). Each
 * such owner gets an owner-scoped git credential: the person's own sign-in to
 * that App when the run acts as them (`personal`) and they have one, else the
 * App's repository-scoped installation token. When the session's own
 * repository is one of them, GH_TOKEN/GITHUB_TOKEN follow it too, so `gh`
 * targets that account. Everything served by the primary App is untouched,
 * and with no additional Apps this returns `env` as is.
 */
export async function withAdditionalAppRunCredentials(
  env: Record<string, string>,
  input: {
    ghRepo?: string | null;
    attachedRepos?: readonly string[];
    user?: string | null;
    personal: boolean;
    readOnly?: boolean;
  },
): Promise<Record<string, string>> {
  const apps = additionalGithubApps();
  if (!apps.length) return env;
  const groups = new Map<
    string,
    { app: AdditionalGithubApp; repos: string[] }
  >();
  for (const repo of [input.ghRepo, ...(input.attachedRepos ?? [])]) {
    const owner = githubRepoOwner(repo ?? undefined);
    if (!repo || !owner) continue;
    const app = additionalGithubAppForOwner(owner);
    if (!app) continue;
    const group = groups.get(owner.toLowerCase());
    if (group) {
      if (!group.repos.some((r) => r.toLowerCase() === repo.toLowerCase()))
        group.repos.push(repo);
    } else groups.set(owner.toLowerCase(), { app, repos: [repo] });
  }
  if (!groups.size) return env;
  const { githubAppUserTokenForRun } = await import("./github-auth");
  const primaryOwner = githubRepoOwner(
    input.ghRepo ?? undefined,
  )?.toLowerCase();
  const entries: Array<{ owner: string; token: string }> = [];
  let primaryToken: string | null = null;
  for (const [owner, { app, repos }] of groups) {
    const personal =
      input.personal && !input.readOnly
        ? githubAppUserTokenForRun(app.id, input.user)?.token
        : null;
    const token =
      personal ||
      (await githubAppRepositoryToken(repos[0]!, {
        alsoRepos: repos.slice(1),
        ...(input.readOnly ? { readOnly: true } : {}),
      }));
    if (!token) {
      console.warn(`[github-app] ${missingGithubAppMessage(app.owner)}`);
      continue;
    }
    entries.push({ owner: app.owner, token });
    if (owner === primaryOwner) primaryToken = token;
  }
  const { withOwnerCredentials } = await import("./github-git-credential");
  const out = withOwnerCredentials(env, entries);
  return primaryToken
    ? { ...out, GH_TOKEN: primaryToken, GITHUB_TOKEN: primaryToken }
    : out;
}

/** Env var carrying the read-only sibling-repository token of an automation
 * run (Automation.readRepos). Not GH_TOKEN: gh only honors that one, so a
 * script opts in per command with `GH_TOKEN=$GH_READ_TOKEN gh …`. */
export const GH_READ_TOKEN_ENV = "GH_READ_TOKEN";

/**
 * One read-only installation token covering `ghRepo` and every repository in
 * `readRepos` (all `owner/name` under the same owner). A second mint rather
 * than a wider first one: an installation token carries one permission set
 * for every repository it lists, so folding the read repos into the code
 * mint would hand the run contents:write on repositories it should only
 * read. Fails closed: when the App is not installed on one of the
 * repositories GitHub refuses the whole mint, and the caller gets null,
 * never a token minted without `repositories`.
 */
export async function githubAppReadReposToken(
  ghRepo: string,
  readRepos: string[],
): Promise<string | null> {
  if (!githubConfiguredCredential()) return null;
  const owner = githubRepoOwner(ghRepo);
  const repos = [ghRepo, ...readRepos];
  const names = repos.map((r) => r.split("/")[1]);
  if (
    !owner ||
    repos.some(
      (r) => githubRepoOwner(r)?.toLowerCase() !== owner.toLowerCase(),
    ) ||
    names.some((n) => !n)
  ) {
    console.warn(
      `[github-app] read token refused: ${repos.join(", ")} are not all under ${owner || "one owner"}`,
    );
    return null;
  }
  const app = appForOwner(owner);
  const headers = await appAuthHeaders(app).catch(() => null);
  if (!headers) return null;
  try {
    const installation = await selectInstallation(owner, headers, app);
    if (!githubRepositoryMatchesInstallation(ghRepo, installation.owner)) {
      throw new Error(`installation belongs to ${installation.owner}`);
    }
    const token = await mintInstallationToken(installation.id, headers, {
      repositories: names,
      permissions: READ_PERMISSIONS,
    });
    return token.token;
  } catch (error) {
    console.warn(
      `[github-app] read token unavailable for ${repos.join(", ")} (is the App installed on every one of them?): ${String(error).slice(0, 160)}`,
    );
    return null;
  }
}

/** `{ GH_READ_TOKEN }` for a run whose automation lists sibling repositories
 * to read, or `{}` when the mint is refused. Only ever added on top of the
 * run's primary credential env: the primary GH_TOKEN and the git credential
 * wiring are untouched, and this token is process-local the same way, never
 * written to git config, URLs, session files, or the run journal. */
export async function githubServiceReadReposEnv(
  ghRepo: string,
  readRepos: string[] | undefined,
): Promise<Record<string, string>> {
  if (!readRepos?.length) return {};
  const token = await githubAppReadReposToken(ghRepo, readRepos);
  return token ? { [GH_READ_TOKEN_ENV]: token } : {};
}

/**
 * The git author/committer identity for commits an agent run makes: the App's
 * bot user, with GitHub's noreply address so the commits link to the bot
 * account. Null when no App is configured. The human behind the run rides
 * along as a `Co-authored-by` trailer (docs/github-authority.md,
 * "Attribution"); no run carries a person's git identity.
 */
export async function githubBotGitIdentity(): Promise<{
  name: string;
  email: string;
} | null> {
  const slug = githubAppIdentity().slug;
  if (!slug) return null;
  const login = `${slug}[bot]`;
  const cached = g.__ghBotIdentity;
  if (cached?.login === login) return cached.identity;
  let id: number | undefined;
  try {
    const token = await githubToken();
    const res = await fetch(
      `https://api.github.com/users/${encodeURIComponent(login)}`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      },
    );
    if (res.ok) id = ((await res.json()) as { id?: number }).id;
  } catch {}
  const identity = {
    name: login,
    email: `${id ? `${id}+` : ""}${login}@users.noreply.github.com`,
  };
  // Only a resolved id is worth remembering; a transient lookup failure
  // should not pin the id-less address for the process lifetime.
  if (id) g.__ghBotIdentity = { login, identity };
  return identity;
}

await loadGithubAppKeyState();
