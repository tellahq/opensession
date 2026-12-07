/**
 * GitHub-backed web sign-in for the UI — active exactly when per-user GitHub
 * auth is opted in (github-auth.ts, config integrations.github.userPrAuth).
 *
 * Off (default): the UI keeps today's localStorage name picker and nothing
 * here runs. On: loading the app requires signing in with GitHub (the same
 * device flow that connects the PR token — one authorize covers both), the
 * server mints an opaque session token in an HttpOnly cookie, and every
 * /api/* request plus the UI WebSocket is 401-gated on it
 * (opensession.ts fetch preamble). The cookie's verified identity also
 * OVERRIDES any client-claimed `user` on the WebSocket (ws-handlers.ts), so
 * attribution/gating stop trusting self-declared names.
 *
 * A verified GitHub sign-in creates a missing roster entry automatically.
 * This is not a network-access gate or an organization-membership check.
 * Removing a roster entry revokes its sessions, not future verified sign-ins.
 *
 * Sessions: ~/.opensession-web-sessions.json (0600), sliding 90-day expiry,
 * loaded into a globalThis map so hot reloads keep everyone signed in. Human
 * sessions re-resolve their roster row on every request, so a rename follows
 * them immediately and removing the row revokes access. The same store carries
 * one explicitly-labelled Automation identity for local CDP/CLI work; machine
 * callers must never borrow a teammate's session.
 *
 * No `Secure` cookie attribute: TLS terminates at Caddy (the app itself
 * serves plain HTTP on 127.0.0.1, which is also how headless-Chrome test
 * recipes reach it), and the origin is tailnet-only.
 */

import { chmod, readFile } from "fs/promises";
import { randomBytes, timingSafeEqual } from "crypto";
import { audit } from "./audit";
import { configuredIdentity } from "./config";
import { githubUserAuthActive } from "./github-auth";
import { stateDir } from "./paths";
import { writeJsonAtomicAsync } from "./shared/atomic-write";

/** Env override is for tests; read once at first use (the map loads lazily). */
function sessionsPath(): string {
  return (
    process.env.OPENSESSION_WEB_SESSIONS_STORE || stateDir("web-sessions.json")
  );
}
const COOKIE_NAME = "opensession_auth";
const TTL_MS = 90 * 24 * 60 * 60 * 1000; // sliding
/** lastSeenAt writes are throttled to this so per-request auth stays cheap. */
const TOUCH_INTERVAL_MS = 60 * 60 * 1000;

export interface WebSession {
  token: string;
  /** GitHub login, verified via GET /user at sign-in. */
  login: string;
  /** Team display name (identity.team) — what runs see as `user`. */
  name: string;
  createdAt: number;
  lastSeenAt: number;
  /** Omitted for human GitHub sessions; machine auth is explicit and auditable. */
  kind?: "automation";
  authGeneration?: string;
}

export interface WebIdentity {
  login: string;
  name: string;
  automation?: boolean;
  authGeneration?: string;
}

const g = globalThis as any;

/** The session map, loaded once (asynchronously) and kept on globalThis so
 *  hot reloads keep everyone signed in. Concurrent first callers share one
 *  read. */
async function sessions(): Promise<Map<string, WebSession>> {
  if (g.__webAuthSessions) return g.__webAuthSessions;
  if (!g.__webAuthSessionsLoading) {
    g.__webAuthSessionsLoading = (async () => {
      const map = new Map<string, WebSession>();
      try {
        const raw = JSON.parse(await readFile(sessionsPath(), "utf-8"));
        for (const s of raw?.sessions || []) {
          if (s?.token && s?.login && s?.name) map.set(s.token, s);
        }
      } catch {}
      return map;
    })().finally(() => {
      g.__webAuthSessionsLoading = undefined;
    });
  }
  const map: Map<string, WebSession> = await g.__webAuthSessionsLoading;
  // A concurrent caller may already have installed the same map.
  g.__webAuthSessions ??= map;
  return g.__webAuthSessions;
}

async function writeSessions(path: string): Promise<void> {
  const now = Date.now();
  const map = await sessions();
  for (const [token, s] of map) {
    if (now - s.lastSeenAt > TTL_MS) map.delete(token);
  }
  // Keep the machine identity first as a safety net for old local recipes that
  // naively read sessions[0]. New code selects kind=automation explicitly.
  const ordered = [...map.values()].sort(
    (a, b) => Number(b.kind === "automation") - Number(a.kind === "automation"),
  );
  await writeJsonAtomicAsync(path, { sessions: ordered }, true, 0o600);
  try {
    await chmod(path, 0o600);
  } catch {}
}

/** Writes run one at a time, each snapshotting the map when it starts, so a
 *  slower earlier write can never land over a newer one. */
let persistChain: Promise<void> = Promise.resolve();
function persist(): Promise<void> {
  const path = sessionsPath();
  const write = () => writeSessions(path);
  const next = persistChain.then(write, write);
  persistChain = next.catch(() => {});
  return next;
}

/** Resolves once every queued session-store write has landed (tests). */
export function webSessionWrites(): Promise<void> {
  return persistChain;
}

/** Background persist for the per-request paths (touch, expiry, roster
 *  removal): the in-memory map is authoritative, the file follows. */
function persistInBackground(): void {
  persist().catch((error) =>
    console.error("[web-auth] could not save web sessions:", error),
  );
}

/** Sign-in is required exactly when per-user GitHub auth is opted in. */
export function webAuthRequired(): boolean {
  return githubUserAuthActive();
}

/**
 * Ensure local tooling has a machine principal of its own.
 *
 * It deliberately lives in the existing 0600 session store so CDP scripts can
 * read it without another secret-distribution mechanism. Unlike a human web
 * session it has no team/GitHub identity, so per-user credentials fail closed
 * and attribution says Automation. Hosted loopback requests enforce this kind
 * in opensession.ts; possessing a human cookie is not enough there.
 */
export async function ensureAutomationWebSession(): Promise<{
  token: string;
} | null> {
  if (!webAuthRequired()) return null;
  const map = await sessions();
  const now = Date.now();
  for (const [token, session] of map) {
    if (session.kind !== "automation") continue;
    if (now - session.lastSeenAt <= TTL_MS) {
      session.lastSeenAt = now;
      await persist();
      return { token };
    }
    map.delete(token);
  }
  const token = randomBytes(32).toString("hex");
  map.set(token, {
    token,
    login: "opensession-automation",
    name: "Automation",
    createdAt: now,
    lastSeenAt: now,
    kind: "automation",
  });
  await persist();
  return { token };
}

/** Route-scoped machine auth for the headless macropad bridge. */
export function keypadBearerAuthorized(req: Request): boolean {
  const expected = process.env.KEYPAD_TOKEN;
  if (!expected) return false;

  const match = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;

  const presented = Buffer.from(match[1]);
  const configured = Buffer.from(expected);
  return (
    presented.length === configured.length &&
    timingSafeEqual(presented, configured)
  );
}

/** The configured team member a GitHub login belongs to, or null. */
export function teamMemberForLogin(
  login: string,
): { name: string; authGeneration?: string } | null {
  const lower = login.trim().toLowerCase();
  const m = configuredIdentity().team.find(
    (t) => t.github?.trim().toLowerCase() === lower,
  );
  return m
    ? {
        name: m.name,
        ...(m.authGeneration ? { authGeneration: m.authGeneration } : {}),
      }
    : null;
}

/** Re-resolve a verified identity against the live roster. Human membership
 *  can change while an HTTP session or WebSocket is still open. */
export function refreshWebIdentity(identity: WebIdentity): WebIdentity | null {
  if (identity.automation || !webAuthRequired()) return identity;
  const member = teamMemberForLogin(identity.login);
  if (!member || member.authGeneration !== identity.authGeneration) return null;
  return { login: identity.login, ...member };
}

/** Mint a session for a VERIFIED login. Returns null for non-team logins
 *  (fail-closed — the caller should also discard the OAuth token). */
export async function createWebSession(
  login: string,
): Promise<{ token: string; name: string } | null> {
  const member = teamMemberForLogin(login);
  if (!member) return null;
  const token = randomBytes(32).toString("hex");
  const now = Date.now();
  const map = await sessions();
  map.set(token, {
    token,
    login,
    name: member.name,
    ...(member.authGeneration ? { authGeneration: member.authGeneration } : {}),
    createdAt: now,
    lastSeenAt: now,
  });
  try {
    await persist();
  } catch (error) {
    map.delete(token);
    throw error;
  }
  audit({ kind: "web_auth_signin", login, user: member.name });
  return { token, name: member.name };
}

export async function destroyWebSession(token: string): Promise<void> {
  const map = await sessions();
  const s = map.get(token);
  if (!s) return;
  map.delete(token);
  await persist();
  audit({ kind: "web_auth_signout", login: s.login, user: s.name });
}

function tokenFromRequest(req: Request): string | null {
  const cookie = req.headers.get("cookie");
  if (cookie) {
    for (const part of cookie.split(";")) {
      const [k, ...v] = part.trim().split("=");
      if (k === COOKIE_NAME && v.length) return v.join("=");
    }
  }
  const auth = req.headers.get("authorization");
  if (auth?.startsWith("Bearer ")) return auth.slice(7).trim() || null;
  return null;
}

/** The verified identity on a request, or null. Sliding expiry. */
export async function resolveWebAuth(
  req: Request,
): Promise<WebIdentity | null> {
  const token = tokenFromRequest(req);
  return token ? resolveWebSession(token) : null;
}

/** The verified identity of a sign-in session, or null once it has ended:
 *  signed out, expired, or its person taken off the team. A long-lived
 *  connection opened under a session asks again with its token, since the
 *  request that opened it is long gone. Sliding expiry. */
export async function resolveWebSession(
  token: string,
): Promise<WebIdentity | null> {
  const map = await sessions();
  const s = map.get(token);
  if (!s) return null;
  const now = Date.now();
  if (now - s.lastSeenAt > TTL_MS) {
    map.delete(token);
    persistInBackground();
    return null;
  }
  let changed = false;
  const refreshed = refreshWebIdentity({
    login: s.login,
    name: s.name,
    ...(s.authGeneration ? { authGeneration: s.authGeneration } : {}),
    ...(s.kind === "automation" ? { automation: true } : {}),
  });
  if (!refreshed) {
    map.delete(token);
    persistInBackground();
    audit({
      kind: "web_auth_signout",
      login: s.login,
      user: s.name,
      reason: "removed_from_roster",
    });
    return null;
  }
  if (s.name !== refreshed.name) {
    const previousName = s.name;
    s.name = refreshed.name;
    changed = true;
    audit({
      kind: "web_auth_identity_refresh",
      login: s.login,
      user: refreshed.name,
      previousName,
    });
  }
  if (now - s.lastSeenAt > TOUCH_INTERVAL_MS) {
    s.lastSeenAt = now;
    changed = true;
  }
  if (changed) persistInBackground();
  return {
    ...refreshed,
    name: s.name,
  };
}

export function webAuthSetCookie(token: string): string {
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(TTL_MS / 1000)}`;
}

export function webAuthClearCookie(): string {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

/** The request's own session token (for logout). */
export function webAuthToken(req: Request): string | null {
  return tokenFromRequest(req);
}

// ── Loopback-only hosts (DNS rebinding) ──────────────────────────────────────

function loopbackHostname(hostname: string): boolean {
  const normalized = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  return (
    normalized === "127.0.0.1" ||
    normalized === "::1" ||
    normalized === "localhost" ||
    normalized.endsWith(".localhost")
  );
}

/**
 * A server that only ever answers on this machine (the one a desktop app
 * runs for itself) sets OPENSESSION_LOOPBACK_HOSTS_ONLY=1. Its address is then
 * always a loopback name, so a request naming any other host did not come
 * from its own UI: it is a web page whose domain was re-pointed at 127.0.0.1
 * (DNS rebinding), which the browser treats as same-origin and the cross-site
 * check below therefore lets through. Off by default: a server behind a
 * reverse proxy or a tailnet is addressed by its public name.
 */
export function foreignHostViolation(
  req: Request,
  env: Record<string, string | undefined> = process.env,
): string | null {
  if (env.OPENSESSION_LOOPBACK_HOSTS_ONLY !== "1") return null;
  const host = req.headers.get("host");
  if (!host) return "no host";
  let hostname: string;
  try {
    hostname = new URL(`http://${host}`).hostname;
  } catch {
    return "malformed host";
  }
  return loopbackHostname(hostname) ? null : `host ${hostname}`;
}

// ── Cross-site request rejection (CSRF belt-and-braces) ──────────────────────

/**
 * Reject browser-originated cross-site requests: state-changing API calls and
 * the UI WebSocket upgrade must come from our own origin. SameSite=Lax on the
 * auth cookie already blocks most CSRF, but (a) deployments without sign-in
 * (webAuthRequired() false) have no cookie gating at all — any page in a
 * tailnet user's browser could fire POSTs at us — and (b) an explicit origin
 * check also covers same-site-but-different-origin callers and future cookie
 * regressions. Fail-open for non-browser callers: curl/CDP/server-to-server
 * requests carry neither Sec-Fetch-Site nor Origin and pass through (Bearer
 * auth still applies to them separately).
 *
 * Rules, in order:
 *  - Sec-Fetch-Site: "cross-site" → reject; "same-origin"/"none" → allow.
 *  - Otherwise, if an Origin header is present its host must equal the
 *    request's Host (scheme-insensitive: Caddy terminates TLS, so the origin
 *    is the public HTTPS origin while we see plain HTTP with that Host).
 */
export function crossSiteViolation(req: Request): string | null {
  // Explicit-Authorization requests cannot be CSRF — a browser never attaches
  // that header on another site's behalf; whoever sent it holds the token.
  // This is how the Chrome extension (os1-chrome) and other native clients
  // mutate state: their fetches carry a chrome-extension:// (or app) Origin
  // that would fail the host check below.
  if (req.headers.get("authorization")?.startsWith("Bearer ")) return null;
  const fetchSite = req.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") return "cross-site request";
  if (fetchSite === "same-origin" || fetchSite === "none") return null;
  const origin = req.headers.get("origin");
  if (!origin || origin === "null") {
    // "null" Origin (sandboxed iframe / data: page) never legitimately calls
    // us; absent Origin = non-browser caller.
    return origin === "null" ? "null origin" : null;
  }
  // Extension pages, pre-token: os1-chrome's device-flow start/poll POSTs
  // happen before it has a Bearer token. Chrome only lets an extension reach
  // us at all when it holds host permissions for this host, and the auth
  // endpoints those calls hit don't act on the cookie — the residual risk
  // (a cookie-riding mutation from a rogue extension the user installed with
  // access to the instance host) is inside the trust boundary of this
  // tailnet-only deployment.
  if (origin.startsWith("chrome-extension://")) return null;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return "malformed origin";
  }
  const host = req.headers.get("host");
  if (!host || originHost.toLowerCase() !== host.toLowerCase()) {
    return `origin host ${originHost} != ${host || "(no host)"}`;
  }
  return null;
}
