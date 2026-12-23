/**
 * Per-user GitHub authentication (opt-in): interactive sessions run `gh` as
 * the session owner's own GitHub account, so PRs they open are authored by
 * the human — not the bot login the machine's gh CLI is signed into.
 *
 * Opt-in via config (`integrations.github` in ~/.opensession/config.json):
 *
 *   "integrations": {
 *     "github": {
 *       "userPrAuth": true,
 *       "oauthClientId": "<GitHub App client id>",
 *       "oauthClientSecret": "<GitHub App client secret>",
 *       "appSlug": "<GitHub App slug>",
 *       "installationOwner": "<organization>"
 *     }
 *   }
 *
 * userPrAuth + client id activate sign-in. The same App's slug, installation
 * owner, secret, and private key complete bot identity, token refresh, and
 * installation-token auth. OPENSESSION_GITHUB_* environment values win.
 *
 * Tokens come from GitHub's OAuth device flow (the same mechanism `gh auth
 * login` uses), and that is the only sign-in there is: start → the person
 * enters a code at github.com/login/device → poll for the access token. The
 * app must have "Enable Device Flow" checked. Getting a token needs no client
 * secret; keeping one alive does, because the refresh grant below is
 * confidential. Tokens are stored per GitHub login
 * in ~/.opensession/github-auth.json (0600), are never returned by the API,
 * and are injected only as GH_TOKEN/GITHUB_TOKEN into interactive,
 * non-least-privilege runs (see pi-runner.ts) — automation runs and
 * anything carrying deniedTools never see them, the same fail-closed posture
 * as `allowedUsers` MCP servers. The run's user resolves to a GitHub login
 * through the SAME identity table as commit attribution (identity.team in
 * config.json → user-mappings.ts), so the mapping is config, not code.
 *
 * With a GitHub App installed only on the configured organization, each user
 * token is limited to the intersection of the user's
 * access and the app's installation, so it structurally cannot write to
 * public/third-party repos — the enforcement the gh-guard shims used to
 * approximate. App tokens expire (~8h) and come with a rotating refresh
 * token; the refresh ticker below keeps stored tokens fresh so the sync
 * getters (githubAuthEnv, githubCredentialForLogin) can stay sync. Getters
 * never hand out an expired token — they fail closed to the bot credential
 * (runner) or a 403 (web mutation routes).
 */

import { stateDir } from "./paths";
import { isDevInstance } from "./dev-mode";
import { chmod, mkdir, readFile, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { audit } from "./audit";
import { knownGithubCliAccount } from "./github-cli-account";
import { configuredIdentity, getConfig } from "./config";
import { writeJsonAtomicAsync } from "./shared/atomic-write";
import { fetchWithTimeout } from "./shared/fetch-with-timeout";
import {
  githubGitCredentialEnv,
  githubOwnMachineEnv,
  withOwnerCredentials,
} from "./github-git-credential";
import {
  additionalGithubAppById,
  additionalGithubApps,
  validAdditionalGithubAppId,
} from "./github-app-registry";
import {
  cachedJsonFileCopy,
  cachedJsonFileShared,
  loadJsonFileCopy,
  loadJsonFileShared,
  publishJsonFile,
} from "./shared/json-file-cache";

/** Env override is for tests/sandboxes; read per call so it can change.
 *
 * `appId` names an additional per-account App (github-app-registry.ts). Its
 * sign-ins live in their own file with the same shape, beside the primary
 * App's, so the primary store, its readers, and older releases never see
 * another App's tokens. */
function storePath(appId?: string | null): string {
  if (appId) {
    if (!validAdditionalGithubAppId(appId))
      throw new Error(`invalid GitHub App id: ${appId}`);
    const base = process.env.OPENSESSION_GITHUB_AUTH_STORE;
    return base
      ? `${base.replace(/\.json$/, "")}.app-${appId}.json`
      : `${stateDir("github-auth-apps")}/${appId}.json`;
  }
  return (
    process.env.OPENSESSION_GITHUB_AUTH_STORE || stateDir("github-auth.json")
  );
}

/** Classic OAuth needs `repo` for private-repository PR writes and
 * `read:org` for the one-time organization member import during setup. */
const DEVICE_FLOW_SCOPE = "repo read:org";

export interface GithubUserAuthSettings {
  /** Feature switch (config `integrations.github.userPrAuth`). */
  enabled: boolean;
  /** App client id; null = not configured. */
  clientId: string | null;
  /** App client secret. Signing in never needs it (the device flow is a
   *  public client), but the refresh grant does, so without it a GitHub App's
   *  user tokens stop at their ~8h expiry and everyone reconnects by hand. */
  clientSecret: string | null;
}

export interface GithubConnectedAccount {
  login: string;
  /** GitHub profile display name at connect time. */
  name?: string;
  scopes?: string;
  /** App device flow is the only accepted source. Older refresh-backed App
   * grants predate this discriminator and remain valid. */
  source?: "device" | "oauth";
  connectedAt: string;
  /** GitHub has permanently rejected the stored refresh token, so the access
   *  token can no longer be renewed. Nothing server-side can revive it — the
   *  person has to connect again. */
  needsReconnect?: boolean;
}

interface StoredAccount extends GithubConnectedAccount {
  token: string;
  /** GitHub App user tokens expire in roughly eight hours. */
  expiresAt?: string;
  /** Rotates on every refresh — the stored value is always the newest one. */
  refreshToken?: string;
  refreshTokenExpiresAt?: string;
  /** When the refresh grant was rejected for good (`bad_refresh_token`, or the
   *  refresh token itself lapsed). Set = stop retrying and ask for a reconnect;
   *  cleared by connecting again, which writes a fresh record. */
  refreshFailedAt?: string;
}

interface Store {
  users: Record<string, StoredAccount>; // keyed by lowercased login
}

/** Refresh when a token is inside this window of its expiry (covers the
 *  longest turn a run can make plus clock slack). */
const REFRESH_SKEW_MS = 40 * 60_000;

function tokenUsable(account: StoredAccount): boolean {
  const appGrant =
    account.source === "device" ||
    account.source === "oauth" ||
    (!account.source && !!account.expiresAt && !!account.refreshToken);
  if (!account.token || !appGrant) return false;
  if (!account.expiresAt) return true; // legacy non-expiring token
  return Date.parse(account.expiresAt) > Date.now();
}

/** `integrations.github` as a plain object (the config value is untyped). */
function githubIntegrationConfig(): Record<string, unknown> {
  const raw = getConfig().integrations?.github;
  return raw && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
}

export function githubUserAuthSettings(): GithubUserAuthSettings {
  const o = githubIntegrationConfig();
  // env → config: this client id feeds githubUserAuthActive()/webAuthRequired().
  // It mirrors githubAppIdentity()'s client id resolution, kept separate so the
  // two never drift into changing each other's meaning.
  const clientId =
    process.env.OPENSESSION_GITHUB_CLIENT_ID ||
    (typeof o.oauthClientId === "string" && o.oauthClientId.trim()
      ? o.oauthClientId.trim()
      : null);
  const clientSecret =
    process.env.OPENSESSION_GITHUB_CLIENT_SECRET ||
    (typeof o.oauthClientSecret === "string" && o.oauthClientSecret.trim()
      ? o.oauthClientSecret.trim()
      : null);
  return { enabled: o.userPrAuth === true, clientId, clientSecret };
}

/** Feature is usable: switched on AND a client id to run the device flow. */
export function githubUserAuthActive(): boolean {
  const s = githubUserAuthSettings();
  return s.enabled && !!s.clientId;
}

// ── The GitHub App device flow ───────────────────────────────────────────────
//
// Simple-mode connect is a user's own GitHub App: they create one (the setup
// wizard, or an operator env var), and the device flow issues a user-to-server
// token scoped to the repos the app is installed on. It is opt-in: NO app is
// shipped and there is no baked client id, so this path stays invisible until a
// client id is configured.
//
// The client id and slug are public identifiers, not credentials. A client
// secret is configured alongside them: the device flow itself needs none (its
// token exchange takes client_id + device_code), but refreshing the ~8h
// user-to-server token does, so without a secret the connection would lapse.
export interface GithubAppIdentity {
  /** Public OAuth client id; null = not configured (device flow unavailable). */
  clientId: string | null;
  /** App slug, for the install URL; null = not configured. */
  slug: string | null;
}

function trimmedEnv(name: string): string | null {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : null;
}

function trimmedConfig(o: Record<string, unknown>, key: string): string | null {
  const v = o[key];
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/**
 * The operator's configured GitHub App identity, resolved env → config, with no
 * baked default (nothing ships). Deliberately does NOT feed
 * githubUserAuthActive() / webAuthRequired(): configuring an App must never flip
 * an operator's sign-in gate. It is the client id for the device flow and the
 * slug for the install URL only.
 */
export function githubAppIdentity(): GithubAppIdentity {
  const o = githubIntegrationConfig();
  return {
    clientId:
      trimmedEnv("OPENSESSION_GITHUB_CLIENT_ID") ??
      trimmedConfig(o, "oauthClientId"),
    slug:
      trimmedEnv("OPENSESSION_GITHUB_APP_SLUG") ?? trimmedConfig(o, "appSlug"),
  };
}

/**
 * The device-flow connect path is on offer — only when an operator has
 * configured a GitHub App client id, and INDEPENDENT of
 * webAuthRequired()/userPrAuth. Simple mode's always-available connect is the
 * pasted token, not this.
 */
export function githubConnectAvailable(): boolean {
  return !!githubAppIdentity().clientId;
}

/**
 * The org an install was told to set the App up under (install `--org`, or the
 * setup wizard with owner=Organization). Config-only — it is captured intent,
 * not a live credential, and NEVER feeds githubUserAuthActive()/webAuthRequired().
 * Null when the install was single-user (no org).
 */
export function githubAppOrg(): string | null {
  return trimmedConfig(githubIntegrationConfig(), "appOrg");
}

/**
 * The install/app-setup recorded that connecting should also turn on per-user
 * sign-in (config `integrations.github.authOnConnect`). This is INTENT only: it
 * has zero effect until the simple-mode device-connect handler consumes it and
 * clears it (routes/connections.ts), so a box carrying it set-but-unconsumed
 * behaves exactly like one without it. It deliberately does not touch
 * userPrAuth, so it can never gate the app on its own.
 */
export function githubAuthOnConnect(): boolean {
  return githubIntegrationConfig().authOnConnect === true;
}

/**
 * Where the App client id came from, so the UI can name the exact thing to
 * unset when it explains which App setting is externally managed. env wins over
 * config, mirroring githubAppIdentity()'s resolution; null when no App is set.
 */
export function githubAppConfigSource(): "env" | "config" | null {
  if (trimmedEnv("OPENSESSION_GITHUB_CLIENT_ID")) return "env";
  if (trimmedConfig(githubIntegrationConfig(), "oauthClientId"))
    return "config";
  return null;
}

/** Where a user picks which repos the App (and so their user-to-server token)
 *  may reach. Null unless a configured App's slug is known. */
export function githubAppInstallUrl(): string | null {
  const { slug } = githubAppIdentity();
  return slug ? `https://github.com/apps/${slug}/installations/new` : null;
}

function storeFrom(raw: { users?: Store["users"] } | undefined): Store {
  const users = raw?.users && typeof raw.users === "object" ? raw.users : {};
  return { users };
}

/** The loaded store, without I/O. Refreshed in the background, so a write
 * by another process is seen within a second (see loadGithubAuthStore). */
function readStore(appId?: string | null): Store {
  try {
    return storeFrom(cachedJsonFileCopy(storePath(appId)));
  } catch {
    return { users: {} };
  }
}

/** The store fresh from disk, for read-modify-write. */
async function readStoreFresh(appId?: string | null): Promise<Store> {
  try {
    return storeFrom(await loadJsonFileCopy(storePath(appId)));
  } catch {
    return { users: {} };
  }
}

async function writeStore(store: Store, appId?: string | null): Promise<void> {
  const path = storePath(appId);
  if (appId) await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await writeJsonAtomicAsync(path, store);
  publishJsonFile(path, store);
  invalidateReconnectCache();
  try {
    await chmod(path, 0o600);
  } catch {}
}

// Store mutations read, patch and write the file across awaits; one at a time
// so two concurrent edits cannot drop each other's change.
let storeMutation: Promise<unknown> = Promise.resolve();
function mutateStore<T>(fn: () => Promise<T>): Promise<T> {
  const run = storeMutation.then(fn, fn);
  storeMutation = run.catch(() => {});
  return run;
}

/**
 * Load the connected-account store and, on a remote run host, the projected
 * run credential. Runs at import; a test that writes either file itself, or
 * repoints OPENSESSION_GITHUB_AUTH_STORE, awaits it again before reading.
 */
export async function loadGithubAuthStore(): Promise<void> {
  const projected = process.env[GITHUB_RUN_AUTH_FILE_ENV];
  await Promise.all([
    loadJsonFileShared(storePath()).catch(() => undefined),
    ...additionalGithubApps().map((app) =>
      loadJsonFileShared(storePath(app.id)).catch(() => undefined),
    ),
    projected
      ? loadJsonFileShared(projected).catch(() => undefined)
      : undefined,
  ]);
  invalidateReconnectCache();
}

// ── Device flow ──────────────────────────────────────────────────────────────

export interface DeviceFlowStart {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  /** Seconds between polls GitHub asks for. */
  interval: number;
  expiresIn: number;
}

/**
 * GitHub refuses the whole flow when the app doesn't have "Enable Device Flow"
 * ticked, and answers with the bare code `device_flow_disabled`. That is the
 * one setup mistake that locks everyone out at once, since the device flow is
 * the only sign-in there is, so it gets a sentence naming the switch and where
 * it lives rather than GitHub's word for its own error.
 */
const DEVICE_FLOW_DISABLED =
  "This GitHub app does not have Device Flow enabled, so nobody can sign in. " +
  'Tick "Enable Device Flow" in the app\'s settings on GitHub, then try again.';
const GITHUB_DEVICE_VERIFICATION_URI = "https://github.com/login/device";

/** The client id (and secret) of the App a device flow or refresh runs
 * against: the primary App, or an additional one by id. */
export function githubAppOAuthClient(appId?: string | null): {
  clientId: string | null;
  clientSecret: string | null;
} {
  if (!appId) return githubUserAuthSettings();
  const app = additionalGithubAppById(appId);
  return app
    ? { clientId: app.clientId, clientSecret: app.clientSecret }
    : { clientId: null, clientSecret: null };
}

export async function startGithubDeviceFlow(
  appId?: string | null,
): Promise<DeviceFlowStart | { error: string }> {
  // The device flow uses the configured App client id from environment or config.
  // Without an App, authentication is unavailable. Who may reach this is the route's
  // job (operator mode: signed in; simple mode: App configured), not the
  // flow's — starting a device code is a read-only call to GitHub.
  const clientId = appId
    ? githubAppOAuthClient(appId).clientId
    : githubAppIdentity().clientId;
  if (!clientId)
    return { error: "GitHub connect is not configured (no client id)" };
  const res = await fetchWithTimeout("https://github.com/login/device/code", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: clientId, scope: DEVICE_FLOW_SCOPE }),
  });
  const body: any = await res.json().catch(() => null);
  if (!res.ok || !body?.device_code) {
    if (body?.error === "device_flow_disabled")
      return { error: DEVICE_FLOW_DISABLED };
    return {
      error:
        body?.error_description ||
        body?.error ||
        `GitHub device flow failed (${res.status})`,
    };
  }
  return {
    deviceCode: body.device_code,
    userCode: body.user_code,
    // GitHub's documented browser entry point is fixed. Do not forward an
    // unexpected response URL such as the internal POST-only /authorize path.
    verificationUri: GITHUB_DEVICE_VERIFICATION_URI,
    interval: typeof body.interval === "number" ? body.interval : 5,
    expiresIn: typeof body.expires_in === "number" ? body.expires_in : 900,
  };
}

export type DeviceFlowPoll =
  | { status: "pending" }
  | { status: "slow_down"; interval: number }
  | { status: "ok"; login: string; name?: string }
  | { status: "error"; error: string };

/** Public view of a stored account. Every credential is destructured away by
 *  name rather than spread through — the refresh token mints new access tokens
 *  for months, so it must never reach an API response. */
function stripStoredAccount({
  token: _token,
  refreshToken: _refreshToken,
  refreshTokenExpiresAt: _refreshTokenExpiresAt,
  expiresAt: _expiresAt,
  refreshFailedAt,
  ...rest
}: StoredAccount): GithubConnectedAccount {
  return { ...rest, ...(refreshFailedAt ? { needsReconnect: true } : {}) };
}

export function connectedGithubAccount(
  login: string,
): GithubConnectedAccount | null {
  const account = readStore().users[login.toLowerCase()];
  return account ? stripStoredAccount(account) : null;
}

export function validateGithubTokenLogin(
  actualLogin: string,
  expectedLogin?: string | null,
): { ok: true } | { ok: false; error: string } {
  if (
    !expectedLogin ||
    actualLogin.toLowerCase() === expectedLogin.toLowerCase()
  )
    return { ok: true };
  return {
    ok: false,
    error: `GitHub authorized @${actualLogin}, but the signed-in user is @${expectedLogin}`,
  };
}

/**
 * One poll of the device-flow token endpoint. On success, fetches the token's
 * own /user to learn WHO authorized (the login is ground truth from GitHub —
 * never client-supplied) and stores the token under that login.
 */

/**
 * Exchange a GitHub App web OAuth authorization code for a user-to-server
 * token and store it under the login GitHub reports for the token. Lets users
 * sign in with one browser click when the App has a client secret and callback
 * URL configured, without manually enabling Device Flow.
 */
export async function exchangeGithubOAuthCode(
  code: string,
  redirectUri: string,
  expectedLogin?: string | null,
  appId?: string | null,
): Promise<DeviceFlowPoll> {
  const { clientId, clientSecret } = githubAppOAuthClient(appId);
  if (!clientId || !clientSecret) {
    return {
      status: "error",
      error: "GitHub App OAuth client credentials are not configured",
    };
  }
  const res = await fetchWithTimeout(
    "https://github.com/login/oauth/access_token",
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
      }),
    },
  );
  const body: any = await res.json().catch(() => null);
  if (!body || !res.ok) {
    return {
      status: "error",
      error: `GitHub OAuth token exchange failed (${res.status})`,
    };
  }
  if (body.error) {
    return { status: "error", error: body.error_description || body.error };
  }
  const token: string | undefined = body.access_token;
  if (typeof token !== "string" || !token) {
    return { status: "error", error: "GitHub returned no access token" };
  }
  return identifyAndStoreToken(token, body, expectedLogin, appId, "oauth");
}

export async function pollGithubDeviceFlow(
  deviceCode: string,
  expectedLogin?: string | null,
  appId?: string | null,
): Promise<DeviceFlowPoll> {
  const { clientId } = appId
    ? githubAppOAuthClient(appId)
    : githubAppIdentity();
  if (!clientId)
    return { status: "error", error: "No OAuth client id configured" };
  const res = await fetchWithTimeout(
    "https://github.com/login/oauth/access_token",
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: clientId,
        device_code: deviceCode,
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      }),
    },
  );
  const body: any = await res.json().catch(() => null);
  if (!body || !res.ok)
    return {
      status: "error",
      error: `GitHub token endpoint failed (${res.status})`,
    };
  if (body.error === "authorization_pending") return { status: "pending" };
  if (body.error === "slow_down") {
    return {
      status: "slow_down",
      interval: typeof body.interval === "number" ? body.interval : 10,
    };
  }
  if (body.error) {
    return { status: "error", error: body.error_description || body.error };
  }
  const token: string | undefined = body.access_token;
  if (typeof token !== "string" || !token)
    return { status: "error", error: "GitHub returned no access token" };
  return identifyAndStoreToken(token, body, expectedLogin, appId);
}

// ── Server-driven device-flow completion ──
// The device code is entered OUTSIDE the requesting client (Safari, the
// GitHub app, another machine), and mobile clients get suspended or killed
// exactly while that happens — a client-driven poll loop dies with them.
// That's how sign-ins were getting lost: the GitHub grant landed, but nobody
// was polling anymore (or the one response carrying the minted session never
// reached the suspended app). So the SERVER owns the poll loop: the auth
// route calls watchGithubDeviceFlow after starting a flow, the outcome parks
// here until the code's expiry, and the client's /poll just consults it —
// idempotent, so a lost response is simply re-delivered on the next ask.
// Parked on globalThis so a bun --hot reload doesn't strand in-flight flows.

export type DeviceFlowServerState =
  | { status: "pending" }
  | { status: "ok"; login: string; name?: string }
  | { status: "error"; error: string };

type WatchedFlow = DeviceFlowServerState & { expiresAt: number };

const watchedFlows: Map<string, WatchedFlow> = ((
  globalThis as any
).__osWatchedDeviceFlows ??= new Map());

function sweepWatchedFlows(): void {
  const now = Date.now();
  for (const [code, flow] of watchedFlows) {
    if (flow.expiresAt < now) watchedFlows.delete(code);
  }
}

/** Poll a just-started device flow to completion server-side. */
export function watchGithubDeviceFlow(flow: DeviceFlowStart): void {
  sweepWatchedFlows();
  if (watchedFlows.has(flow.deviceCode)) return;
  // Results stay retrievable for 10 min past the code's own expiry so a
  // client that resumes late still gets a definitive answer.
  const codeExpiresAt = Date.now() + flow.expiresIn * 1000;
  const keepUntil = codeExpiresAt + 10 * 60_000;
  watchedFlows.set(flow.deviceCode, {
    status: "pending",
    expiresAt: keepUntil,
  });
  console.log(
    `[auth] device flow ${flow.userCode} (…${flow.deviceCode.slice(-6)}) started — watching server-side`,
  );
  void (async () => {
    let interval = Math.max(flow.interval, 5);
    while (Date.now() < codeExpiresAt) {
      await new Promise((r) => setTimeout(r, interval * 1000));
      let result: DeviceFlowPoll;
      try {
        result = await pollGithubDeviceFlow(flow.deviceCode);
      } catch {
        continue; // transient — GitHub unreachable etc.
      }
      if (result.status === "pending") continue;
      if (result.status === "slow_down") {
        interval = Math.max(result.interval, interval);
        continue;
      }
      if (result.status === "ok") {
        watchedFlows.set(flow.deviceCode, {
          status: "ok",
          login: result.login,
          name: result.name,
          expiresAt: keepUntil,
        });
        console.log(
          `[auth] device flow ${flow.userCode} authorized by @${result.login}`,
        );
      } else {
        watchedFlows.set(flow.deviceCode, {
          status: "error",
          error: result.error,
          expiresAt: keepUntil,
        });
        console.log(
          `[auth] device flow ${flow.userCode} failed: ${result.error}`,
        );
      }
      return;
    }
    watchedFlows.set(flow.deviceCode, {
      status: "error",
      error: "The sign-in code expired — try again.",
      expiresAt: keepUntil,
    });
    console.log(`[auth] device flow ${flow.userCode} expired unused`);
  })();
}

/** Outcome of a server-watched flow (null: unknown code, or pre-watch flow). */
export function githubDeviceFlowResult(
  deviceCode: string,
): DeviceFlowServerState | null {
  sweepWatchedFlows();
  const flow = watchedFlows.get(deviceCode);
  if (!flow) return null;
  const { expiresAt: _expiresAt, ...state } = flow;
  return state;
}

/** The expiry/refresh fields of a token-endpoint response (GitHub App user
 *  tokens carry them; classic OAuth app responses don't). */
interface TokenGrant {
  access_token?: string;
  scope?: unknown;
  expires_in?: number;
  refresh_token?: string;
  refresh_token_expires_in?: number;
}

function grantExpiryFields(body: TokenGrant): Partial<StoredAccount> {
  const now = Date.now();
  return {
    ...(typeof body.expires_in === "number"
      ? { expiresAt: new Date(now + body.expires_in * 1000).toISOString() }
      : {}),
    ...(typeof body.refresh_token === "string" && body.refresh_token
      ? { refreshToken: body.refresh_token }
      : {}),
    ...(typeof body.refresh_token_expires_in === "number"
      ? {
          refreshTokenExpiresAt: new Date(
            now + body.refresh_token_expires_in * 1000,
          ).toISOString(),
        }
      : {}),
  };
}

/** Shared tail of both OAuth flows: learn WHO the token belongs to (GET /user
 *  with the token itself — the login is ground truth from GitHub, never
 *  client-supplied) and store it under that login. */
async function identifyAndStoreToken(
  token: string,
  grant: TokenGrant,
  expectedLogin?: string | null,
  appId?: string | null,
  source: "device" | "oauth" = "device",
): Promise<DeviceFlowPoll> {
  const scope = grant.scope;
  const userRes = await fetchWithTimeout("https://api.github.com/user", {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "opensession",
    },
  });
  const user: any = await userRes.json().catch(() => null);
  const login: string | undefined = user?.login;
  if (
    !userRes.ok ||
    typeof login !== "string" ||
    !/^[a-z\d][a-z\d_-]{0,255}$/i.test(login)
  ) {
    return {
      status: "error",
      error: "Token issued but GET /user failed — not stored",
    };
  }

  const ownership = validateGithubTokenLogin(login, expectedLogin);
  if (!ownership.ok) return { status: "error", error: ownership.error };

  await mutateStore(async () => {
    const store = await readStoreFresh(appId);
    const record: StoredAccount = {
      login,
      token,
      ...(typeof user.name === "string" && user.name
        ? { name: user.name }
        : {}),
      ...(typeof scope === "string" && scope ? { scopes: scope } : {}),
      source,
      connectedAt: new Date().toISOString(),
      ...grantExpiryFields(grant),
    };
    // Simple mode holds exactly one account: soleGithubAccount()/soleGithubLogin()
    // are one-account-or-nothing, so a reconnect that authorizes a DIFFERENT login
    // must REPLACE the previous record, not accumulate. Two usable accounts strand
    // both getters at null, which also leaves the DELETE route no way to recover.
    // Operator mode keeps one record per signed-in team member.
    if (githubUserAuthActive()) {
      store.users[login.toLowerCase()] = record;
    } else {
      store.users = { [login.toLowerCase()]: record };
    }
    await writeStore(store, appId);
  });
  audit({
    kind: "github_auth_connect",
    login,
    scopes: scope,
    ...(appId ? { app: appId } : {}),
  });
  return { status: "ok", login, ...(user.name ? { name: user.name } : {}) };
}

// ── Token refresh (GitHub App user tokens) ───────────────────────────────────

/** Flag an account whose refresh grant is unrecoverable. The stored tokens stay
 *  put (the getters already fail closed on the expired access token) — this only
 *  stops the sweep from retrying and lets the UI surface the reconnect. */
function markRefreshDead(
  key: string,
  error: string,
  appId?: string | null,
): Promise<void> {
  return mutateStore(async () => {
    const store = await readStoreFresh(appId);
    const account = store.users[key];
    if (!account || account.refreshFailedAt) return;
    store.users[key] = {
      ...account,
      refreshFailedAt: new Date().toISOString(),
    };
    await writeStore(store, appId);
    audit({
      kind: "github_auth_refresh_dead",
      login: account.login,
      error,
      ...(appId ? { app: appId } : {}),
    });
  });
}

/** Refresh one account's token via the refresh-token grant. GitHub rotates
 *  the refresh token on every use, so the stored pair is always replaced
 *  together. Returns false when the account has nothing to refresh or the
 *  grant is rejected (person must reconnect — getters already fail closed on
 *  the expired access token). */
export async function refreshGithubToken(
  login: string,
  appId?: string | null,
): Promise<boolean> {
  const { clientId, clientSecret } = githubAppOAuthClient(appId);
  if (!clientId || !clientSecret) return false;
  const key = login.toLowerCase();
  const account = (await readStoreFresh(appId)).users[key];
  if (!account?.refreshToken) return false;
  if (account.refreshFailedAt) return false; // already known dead — see markRefreshDead
  if (
    account.refreshTokenExpiresAt &&
    Date.parse(account.refreshTokenExpiresAt) <= Date.now()
  ) {
    await markRefreshDead(key, "refresh token expired", appId);
    return false;
  }
  const res = await fetchWithTimeout(
    "https://github.com/login/oauth/access_token",
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "refresh_token",
        refresh_token: account.refreshToken,
      }),
    },
  );
  const body: TokenGrant & { error?: string; error_description?: string } =
    (await res.json().catch(() => null)) ?? {};
  if (body.error || !body.access_token) {
    const error = body.error_description || body.error || `HTTP ${res.status}`;
    audit({
      kind: "github_auth_refresh_failed",
      login,
      error,
      ...(appId ? { app: appId } : {}),
    });
    // `bad_refresh_token` is GitHub's final answer: the grant is gone and no
    // amount of retrying brings it back (it was retried every 20 minutes for
    // four days before this existed). Record it so the sweep gives up and the
    // Connections UI can ask for a reconnect instead of failing silently.
    if (body.error === "bad_refresh_token")
      await markRefreshDead(key, error, appId);
    return false;
  }
  // Re-read inside the write to keep the window for clobbering a concurrent
  // connect as small as possible (single-process, so this is belt only).
  const accessToken = body.access_token;
  const stored = await mutateStore(async () => {
    const store = await readStoreFresh(appId);
    const current = store.users[key];
    if (!current) return false;
    const { refreshFailedAt: _cleared, ...kept } = current;
    store.users[key] = {
      ...kept,
      token: accessToken,
      ...grantExpiryFields(body),
    };
    await writeStore(store, appId);
    return true;
  });
  if (!stored) return false;
  audit({
    kind: "github_auth_refresh",
    login,
    ...(appId ? { app: appId } : {}),
  });
  return true;
}

/** One sweep: refresh every stored token that expires inside the skew window.
 *  Kept cheap (no-op for legacy tokens and far-from-expiry ones) so it can
 *  run on boot and on a short interval. */
export async function refreshExpiringGithubTokens(): Promise<void> {
  // Gate on the App credentials the refresh grant itself needs, NOT on web
  // sign-in. A personal App in simple mode keeps userPrAuth (and so
  // githubUserAuthActive) off, yet still mints ~8h user-to-server tokens and
  // stores a client secret for exactly this refresh. Bailing on
  // githubUserAuthActive() left those tokens to expire and drop out of
  // soleGithubAccount() until a manual reconnect.
  for (const appId of [null, ...additionalGithubApps().map((a) => a.id)]) {
    const { clientId, clientSecret } = githubAppOAuthClient(appId);
    if (!clientId || !clientSecret) continue;
    for (const account of Object.values((await readStoreFresh(appId)).users)) {
      if (!account.refreshToken || !account.expiresAt) continue;
      if (account.refreshFailedAt) continue; // dead grant — only a reconnect fixes it
      if (Date.parse(account.expiresAt) - Date.now() > REFRESH_SKEW_MS)
        continue;
      try {
        await refreshGithubToken(account.login, appId);
      } catch {
        // transient (GitHub unreachable) — next sweep retries
      }
    }
  }
}

/** Ticker parked on globalThis so bun --hot reloads don't stack intervals.
 *  20 min cadence + 40 min skew ⇒ a token is always refreshed well before an
 *  8h expiry; runs one sweep immediately for tokens that expired while the
 *  server was down (the refresh token lives ~6 months). */
const REFRESH_TICK_MS = 20 * 60_000;
/**
 * Arm the refresher. Called once from opensession.ts's boot block.
 *
 * Never at module scope, and never from a second process: a refresh ROTATES
 * the shared refresh-token string, so anything racing the server's ticker
 * invalidates the user's grant (dead until they reconnect). This module is
 * imported by pi-runner, pi-runner, web-auth and half the routes, so at
 * module scope every run host, script and one-off bun process rotated live
 * grants the moment it started. Dev instances skip it for the same reason.
 */
export function startGithubTokenRefresher(): void {
  const g = globalThis as any;
  if (isDevInstance()) return;
  if (g.__osGithubTokenRefresher) clearInterval(g.__osGithubTokenRefresher);
  g.__osGithubTokenRefresher = setInterval(() => {
    void refreshExpiringGithubTokens();
  }, REFRESH_TICK_MS);
  void refreshExpiringGithubTokens();
}

// ── Store queries ────────────────────────────────────────────────────────────

/** Connected accounts, tokens stripped (UI/API safe). */
export function connectedGithubAccounts(): GithubConnectedAccount[] {
  return Object.values(readStore().users)
    .map(stripStoredAccount)
    .sort((a, b) => a.login.localeCompare(b.login));
}

// ── The reconnect gate ───────────────────────────────────────────────────────

/** Cached because the sign-in gate asks on EVERY request (opensession.ts) and
 *  the store is a file read and a JSON parse. Validated by the store's path and
 *  mtime rather than by a TTL, so it is never stale by a window: a `stat` is
 *  what a request pays, and `writeStore` clears it outright, which is what
 *  makes a reconnect take effect in the same breath rather than a beat later. */
let reconnectCache: {
  path: string;
  source: unknown;
  logins: Set<string>;
} | null = null;

function invalidateReconnectCache(): void {
  reconnectCache = null;
}

function refreshDeadLogins(): Set<string> {
  const path = storePath();
  // The loaded store is one shared object until the file changes, so its
  // identity says whether the set below is still current.
  let source: { users?: Store["users"] } | undefined;
  try {
    source = cachedJsonFileShared(path);
  } catch {} // no store yet: nobody has connected, so nobody is dead
  if (reconnectCache?.path === path && reconnectCache.source === source) {
    return reconnectCache.logins;
  }
  const logins = new Set<string>();
  for (const account of Object.values(storeFrom(source).users)) {
    if (account.refreshFailedAt) logins.add(account.login.toLowerCase());
  }
  reconnectCache = { path, source, logins };
  return logins;
}

/**
 * This person has to authorize GitHub again before anything can act as them.
 *
 * A web session is not an independent credential: it is a 90-day cache of one
 * GitHub authorize (routes/auth.ts: "one authorize covers both"), and the
 * sign-in screen's promise is that pull requests are authored by you. Once
 * GitHub permanently rejects the refresh grant, the thing the session attests
 * to is gone, so the sign-in gate refuses it and the person goes back through
 * the flow that repairs both halves at once.
 *
 * Two limits are deliberate. Only a grant that WAS connected and is now dead
 * counts (`refreshFailedAt`); never-connected and deliberately-disconnected
 * people are a different state and are not worth blocking the app over. And it
 * fails open by construction, because `readStore` swallows an unreadable file
 * and returns no users. A GitHub outage must not lock the team out of reading
 * their own sessions. The security boundary stays downstream, where the getters
 * refuse to hand out a token that has expired.
 */
export function githubReconnectRequired(
  login: string | null | undefined,
): boolean {
  if (!login || !githubUserAuthActive()) return false;
  return refreshDeadLogins().has(login.toLowerCase());
}

/** A cached device-flow success cannot revive a removed, expired or revoked
 * grant. Unlike an existing session's outage-tolerant gate, issuing a NEW
 * session fails closed when the credential store cannot be read. */
export async function githubSignInGrantUsable(login: string): Promise<boolean> {
  try {
    const raw = JSON.parse(await readFile(storePath(), "utf8"));
    const account = raw?.users?.[login.toLowerCase()];
    return (
      !!account &&
      typeof account.login === "string" &&
      account.login.toLowerCase() === login.toLowerCase() &&
      !account.refreshFailedAt &&
      tokenUsable(account)
    );
  } catch {
    return false;
  }
}

export async function removeGithubAccount(login: string): Promise<boolean> {
  const key = login.toLowerCase();
  const removed = await mutateStore(async () => {
    const store = await readStoreFresh();
    if (!store.users[key]) return false;
    delete store.users[key];
    await writeStore(store);
    return true;
  });
  if (removed) audit({ kind: "github_auth_disconnect", login });
  return removed;
}

/**
 * The GitHub login a run's user maps to IF the feature is active and that
 * person has connected — i.e. "this run authenticates as them". Null keeps
 * the bot behavior.
 */
export function githubUserLoginForRun(user?: string | null): string | null {
  if (!githubUserAuthActive()) return null;
  const key = user
    ?.trim()
    .replace(/\s*\([^)]*\)\s*$/, "")
    .replace(/^@/, "")
    .toLowerCase();
  if (!key) return null;
  const member = configuredIdentity().team.find((candidate) => {
    const aliases =
      candidate.aliases?.map((alias) => alias.toLowerCase()) ?? [];
    return (
      candidate.github?.toLowerCase() === key ||
      candidate.slackId?.toLowerCase() === key ||
      candidate.email?.toLowerCase() === key ||
      candidate.linearEmails?.some((email) => email.toLowerCase() === key) ||
      candidate.name.toLowerCase() === key ||
      candidate.name.split(" ")[0]?.toLowerCase() === key ||
      aliases.includes(key)
    );
  });
  const login = member?.github ?? null;
  if (!login) return null;
  const account = readStore().users[login.toLowerCase()];
  return account && tokenUsable(account) ? login : null;
}

/**
 * API variables for a run that acts as its person on GitHub: GH_TOKEN (gh
 * CLI's highest-precedence credential) + GITHUB_TOKEN (octokit-style
 * tooling). Empty when the feature is off, the user is unknown/unmapped, or
 * they never connected, so callers can spread it unconditionally and fall
 * back to an App token. Callers own the trust gate: only a code turn a
 * connected person started may receive this (docs/setup/github.md, "Who
 * holds which credential").
 */
export function githubAuthEnv(user?: string | null): Record<string, string> {
  const credential = githubCredentialForRun(user);
  const token = credential?.env.GH_TOKEN;
  return token ? { GH_TOKEN: token, GITHUB_TOKEN: token } : {};
}

/** The connected person a credential belongs to, read from its durable
 * principal, so the answer follows the token the run actually holds: the
 * mapped person in operator mode, the sole account in simple mode. Null for
 * the service credential and for no credential. */
export function githubCredentialLogin(
  credential: GithubCredential | null | undefined,
): string | null {
  return credential?.kind === "user"
    ? credential.principal.slice("user:".length) || null
    : null;
}

/** A remote sandbox cannot read the server's per-user grant store. Its trusted
 * launcher writes only this run's access token to a private file and points the
 * host at it. The token never enters the persisted RunHostSpec or launch command. */
export const GITHUB_RUN_AUTH_FILE_ENV = "OPENSESSION_GITHUB_RUN_AUTH_FILE";

interface ProjectedGithubAuth {
  env: Record<string, string>;
  /** The connected person the token belongs to; null for an App token. */
  login: string | null;
}

const NO_PROJECTED_AUTH: ProjectedGithubAuth = { env: {}, login: null };

function readProjectedGithubAuth(): ProjectedGithubAuth {
  const path = process.env[GITHUB_RUN_AUTH_FILE_ENV];
  if (!path) return NO_PROJECTED_AUTH;
  try {
    // Loaded at import (loadGithubAuthStore); the launcher writes it before
    // the host process starts.
    const parsed = cachedJsonFileShared(path) as Record<string, unknown>;
    const token =
      typeof parsed.GH_TOKEN === "string"
        ? parsed.GH_TOKEN
        : typeof parsed.GITHUB_TOKEN === "string"
          ? parsed.GITHUB_TOKEN
          : "";
    if (!token) return NO_PROJECTED_AUTH;
    // The marker only ever names a GitHub login; anything else is ignored
    // rather than trusted as an identity.
    const login =
      typeof parsed.login === "string" && /^[A-Za-z0-9-]+$/.test(parsed.login)
        ? parsed.login
        : null;
    // A launcher may project the read-only sibling-repository token beside
    // the primary one (Automation.readRepos); it rides along untouched.
    const readToken =
      typeof parsed.GH_READ_TOKEN === "string" ? parsed.GH_READ_TOKEN : "";
    return {
      env: {
        GH_TOKEN: token,
        GITHUB_TOKEN: token,
        ...(readToken ? { GH_READ_TOKEN: readToken } : {}),
      },
      login,
    };
  } catch {
    return NO_PROJECTED_AUTH;
  }
}

function githubProcessEnv(
  auth: Record<string, string>,
): Record<string, string> {
  if (auth.GH_TOKEN && auth.GH_TOKEN === knownGithubCliAccount()?.token)
    return githubOwnMachineEnv(auth.GH_TOKEN);
  // Empty authority still rewrites GitHub SSH remotes to non-interactive HTTPS.
  // A missing projected token must fail closed, never inherit a host key.
  return {
    ...githubGitCredentialEnv(auth.GH_TOKEN || ""),
    ...(auth.GH_READ_TOKEN ? { GH_READ_TOKEN: auth.GH_READ_TOKEN } : {}),
  };
}

/** Consume only the private run-scoped file projected by a remote launcher.
 * This never consults a connected human account: on a remote host the
 * launcher already decided whose credential the run holds. */
export function projectedGithubRunEnv(): Record<string, string> {
  return githubProcessEnv(readProjectedGithubAuth().env);
}

/** The connected person a projected token belongs to, or null for an App
 * token and for a missing or unreadable file. Only the launcher writes that
 * file, so the marker is as trusted as the token beside it. */
export function projectedGithubRunLogin(): string | null {
  return readProjectedGithubAuth().login;
}

/** Shell environment for a code turn a connected person started: their
 * token for gh and, through the process-local credential helper, for HTTPS
 * git, so the branch push and any PR carry their identity. Empty when nobody
 * resolves (feature off with zero or several connected accounts, an unmapped
 * or disconnected user) so the caller falls back to the App token, and empty
 * on a remote host, whose launcher projected the run's credential already.
 * The person's token is never persisted in .git/config or ~/.config/gh. */
export function githubUserRunEnv(user?: string | null): Record<string, string> {
  if (process.env[GITHUB_RUN_AUTH_FILE_ENV]) return {};
  const auth = githubAuthEnv(user);
  return auth.GH_TOKEN ? githubProcessEnv(auth) : {};
}

/** The connected person a run acts as, wherever it runs: on a remote host the
 * launcher's projected marker (the person store is not there, and a readable
 * one must not be consulted), on the host the login of the credential
 * githubUserRunEnv selects, which in simple mode is the sole connected
 * account. Null keeps the run's publication guard. */
export function githubRunOwnerLogin(user?: string | null): string | null {
  if (process.env[GITHUB_RUN_AUTH_FILE_ENV]) return projectedGithubRunLogin();
  return githubCredentialLogin(githubCredentialForRun(user));
}

export interface GithubCredential {
  /** Installation quota identity, captured when the service token is minted. */
  rateLimitKey?: string;
  kind: "service" | "user";
  /** Durable, non-secret selector. Raw tokens must never be persisted. */
  principal: string;
  /** Ephemeral child-process capability, including a process-local Git helper. */
  env: Record<string, string>;
}

export const serviceGithubCredential: GithubCredential = {
  kind: "service",
  principal: "service",
  env: {},
};

/** Materialize the operator-selected credential for server-owned gh calls.
 * Interactive user credentials pass through unchanged. */
export async function resolveGithubCredential(
  credential: GithubCredential,
  opts: { write?: boolean; repo?: string } = {},
): Promise<GithubCredential> {
  if (credential.kind !== "service" || credential.env.GH_TOKEN)
    return credential;
  const { githubInstallationCredential } = await import("./github-app");
  const installation = await githubInstallationCredential(opts);
  if (!installation)
    throw new Error("The selected GitHub bot credential is unavailable");
  return {
    ...credential,
    rateLimitKey: installation.rateLimitKey,
    env: githubProcessEnv({
      GH_TOKEN: installation.token,
      GITHUB_TOKEN: installation.token,
    }),
  };
}

function credentialForAccount(account: StoredAccount): GithubCredential {
  return {
    kind: "user",
    principal: `user:${account.login.toLowerCase()}`,
    env: withAdditionalAppUserCredentials(
      githubGitCredentialEnv(account.token),
      account.login,
    ),
  };
}

/** The same person's sign-ins to the additional per-account Apps, as
 * owner-scoped git credentials beside their primary token: a push to a
 * repository under one of those accounts uses the App that can reach it,
 * every other push keeps the primary token. Derived from the login on every
 * resolution, so durable `user:<login>` principals pick them up too. */
function withAdditionalAppUserCredentials(
  env: Record<string, string>,
  login: string,
): Record<string, string> {
  const owners: Array<{ owner: string; token: string }> = [];
  for (const app of additionalGithubApps()) {
    const account = usableAccountForApp(app.id, login);
    if (account) owners.push({ owner: app.owner, token: account.token });
  }
  return owners.length ? withOwnerCredentials(env, owners) : env;
}

function usableAccountForApp(
  appId: string,
  login: string,
): StoredAccount | null {
  const account = readStore(appId).users[login.toLowerCase()];
  return account?.token && tokenUsable(account) ? account : null;
}

// ── Additional per-account Apps (github-app-registry.ts) ─────────────────────

/** Accounts signed in to one additional App, tokens stripped. */
export function connectedGithubAppAccounts(
  appId: string,
): GithubConnectedAccount[] {
  return Object.values(readStore(appId).users)
    .map(stripStoredAccount)
    .sort((a, b) => a.login.localeCompare(b.login));
}

export async function removeGithubAppAccount(
  appId: string,
  login: string,
): Promise<boolean> {
  const key = login.toLowerCase();
  const removed = await mutateStore(async () => {
    const store = await readStoreFresh(appId);
    if (!store.users[key]) return false;
    delete store.users[key];
    await writeStore(store, appId);
    return true;
  });
  if (removed) audit({ kind: "github_auth_disconnect", login, app: appId });
  return removed;
}

/** Forget every sign-in to an App that is being removed. */
export async function removeGithubAppStore(appId: string): Promise<void> {
  await mutateStore(async () => {
    const path = storePath(appId);
    await rm(path, { force: true });
    publishJsonFile(path, undefined);
  });
}

/** The token the person behind a run holds for an additional App: their own
 * sign-in in operator mode (resolved through the same identity table as the
 * primary App), the sole signed-in account in simple mode. Null when they
 * have not signed in, so the caller falls back to the App's installation
 * token. */
export function githubAppUserTokenForRun(
  appId: string,
  user?: string | null,
): { login: string; token: string } | null {
  const primary = githubCredentialForRun(user);
  const login = githubCredentialLogin(primary);
  if (login) {
    const account = usableAccountForApp(appId, login);
    return account ? { login: account.login, token: account.token } : null;
  }
  if (githubUserAuthActive()) return null;
  const usable = Object.values(readStore(appId).users).filter(
    (a) => a.token && tokenUsable(a),
  );
  return usable.length === 1
    ? { login: usable[0]!.login, token: usable[0]!.token }
    : null;
}

function usableAccountForLogin(login: string): StoredAccount | null {
  const account = readStore().users[login.toLowerCase()];
  return account?.token && tokenUsable(account) ? account : null;
}

/** Exact-login lookup for an already authenticated web request. */
export function githubCredentialForLogin(
  login: string,
): GithubCredential | null {
  if (!githubUserAuthActive()) return null;
  const account = usableAccountForLogin(login);
  return account ? credentialForAccount(account) : null;
}

/** Resolve the current token for a server-minted durable selector. This lookup
 * deliberately ignores the current simple/operator mode: recovery must retain
 * the exact original identity, never switch to whichever account is sole now. */
export function githubCredentialForPrincipal(
  principal?: string | null,
): GithubCredential | null {
  if (principal === "service") return serviceGithubCredential;
  if (!principal?.startsWith("user:")) return null;
  const login = principal.slice("user:".length);
  if (!login) return null;
  const account = usableAccountForLogin(login);
  if (account) return credentialForAccount(account);
  // A turn that started as the machine's own login resumes as it.
  const own = knownGithubCliAccount();
  return own?.login.toLowerCase() === login ? soleGithubAccount() : null;
}

/** Credential for a trusted interactive run. Callers still own the trust gate. */
export function githubCredentialForRun(
  user?: string | null,
): GithubCredential | null {
  const login = githubUserLoginForRun(user);
  if (login) {
    const account = usableAccountForLogin(login);
    return account ? credentialForAccount(account) : null;
  }
  return soleGithubAccount();
}

/** The usable stored accounts (token present and not expired). */
function usableAccounts(): StoredAccount[] {
  return Object.values(readStore().users).filter(
    (a) => a.token && tokenUsable(a),
  );
}

/**
 * The acting GitHub identity in SIMPLE MODE — one install, one user, so the
 * single connected App account IS the identity, resolved without any web session (there is none: webAuthRequired()
 * is false, so no authUser exists to scope by). Null when sign-in is active
 * (operator mode resolves by authUser via githubCredentialForLogin instead) or
 * when the usable-account count isn't exactly one — zero (nobody connected) and
 * more than one (ambiguous) both fail closed so a caller never guesses whose
 * token to act with.
 */
export function soleGithubAccount(): GithubCredential | null {
  if (githubUserAuthActive()) return null; // operator mode scopes by authUser
  const usable = usableAccounts();
  if (!usable.length) {
    const own = knownGithubCliAccount();
    return own
      ? {
          kind: "user",
          principal: `user:${own.login.toLowerCase()}`,
          env: githubOwnMachineEnv(own.token),
        }
      : null;
  }
  if (usable.length !== 1) return null;
  const account = usable[0]!;
  return credentialForAccount(account);
}

/** The sole connected login in simple mode (for routes that manage it by
 *  name), on the same one-account-or-nothing rule as soleGithubAccount. */
export function soleGithubLogin(): string | null {
  if (githubUserAuthActive()) return null;
  const usable = usableAccounts();
  if (!usable.length) return knownGithubCliAccount()?.login ?? null;
  return usable.length === 1 ? usable[0]!.login : null;
}

await loadGithubAuthStore();
