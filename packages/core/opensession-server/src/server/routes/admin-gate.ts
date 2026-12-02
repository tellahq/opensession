/**
 * The organization's settings are an admin's to change (roles.ts).
 *
 * One table of the API paths behind the admin-only Settings pages, checked
 * before any route runs: Members, Models and API keys, Repositories,
 * Connections, General, and the Server group (Machines and System). A
 * Member gets 403 on a write there; everyone may still read, since the
 * pages show the organization's setup to anyone signed in. The audit log
 * is the exception: reading it is an admin's too.
 *
 * Paths that look organizational but are personal stay open, and are
 * listed here so nobody adds them by accident: connecting your own GitHub,
 * Claude, Codex or xAI account (`/api/connections/github/device`,
 * `/api/connections/github/account/*`, `/api/connections/github/oauth/*`,
 * `/api/*-accounts`), and your own MCP sign-in. A shared MCP sign-in or
 * token is checked in routes/connections.ts, where the body says which.
 *
 * The local automation principal (web-auth.ts) is the machine itself and
 * passes: anything that can read its token can already edit the config
 * files this protects. Roles bound people, not processes on the host.
 */

import { configuredIdentity } from "../config";
import { canManage, viewerRole } from "../roles";
import { webAuthRequired } from "../web-auth";
import type { RouteContext } from "./context";

/** A path family: an exact path, or one with everything under it. */
type Family = { path: string; under?: boolean; reads?: boolean };

const ADMIN_ONLY: readonly Family[] = [
  // Members (role changes and removal are checked in setup-team.ts too).
  { path: "/api/setup/team/sync-github" },
  // Models and API keys, and the instance's default models.
  { path: "/api/settings/model-providers", under: true },
  { path: "/api/settings/pi-engine" },
  { path: "/api/models/default" },
  { path: "/api/models/auto-fallback" },
  // Repositories.
  { path: "/api/setup/repos", under: true },
  { path: "/api/setup/codestorage", under: true },
  { path: "/api/setup/github/manifest", under: true },
  { path: "/api/settings/worktrees" },
  // Connections: the organization's MCP servers, apps and routers.
  { path: "/api/connections" },
  { path: "/api/connections/mcp" },
  { path: "/api/connections/plain-router" },
  { path: "/api/connections/apple-mobile" },
  { path: "/api/connections/github/app" },
  { path: "/api/connections/github/apps", under: true },
  // General: the organization's name, icon, identity and sign-in.
  { path: "/api/settings/general", under: true },
  { path: "/api/settings/identity" },
  { path: "/api/setup/github" },
  { path: "/api/setup/integrations", under: true },
  { path: "/api/setup/restart" },
  // Machines: Sandboxes and Runners.
  { path: "/api/sandbox/defaults" },
  { path: "/api/sandbox/environments", under: true },
  { path: "/api/sandbox/connections", under: true },
  { path: "/api/sandbox/lifecycle", under: true },
  { path: "/api/runners", under: true },
  // System: Domains, Storage, Deploys, Audit log, Papercuts.
  { path: "/api/ingress", under: true },
  { path: "/api/settings/asset-storage", under: true },
  { path: "/api/deploys", under: true },
  { path: "/api/papercuts/config" },
  { path: "/api/audit", under: true, reads: true },
  { path: "/api/admin", under: true },
  { path: "/api/rebuild-frontend" },
  { path: "/api/system/session-kernel/dead-letters" },
];

/** Runner machines authenticate themselves with their own tokens. */
const MACHINE_ROUTES = new Set([
  "/api/runners/register",
  "/api/runners/heartbeat",
  "/api/runners/bootstrap",
]);

function matches(family: Family, path: string): boolean {
  return (
    path === family.path ||
    (family.under === true && path.startsWith(`${family.path}/`))
  );
}

/** Whether a request changes (or, for the audit log, reads) something only
 *  an admin may. */
export function isAdminOnly(method: string, path: string): boolean {
  if (MACHINE_ROUTES.has(path) || path.startsWith("/api/runners/bootstrap/"))
    return false;
  const read = method === "GET" || method === "HEAD";
  return ADMIN_ONLY.some(
    (family) => matches(family, path) && (!read || family.reads === true),
  );
}

/** Whether the person making this request manages the organization. */
export function viewerManages(ctx: RouteContext): boolean {
  if (!webAuthRequired() || ctx.authUser?.automation) return true;
  return canManage(viewerRole(ctx.authUser ?? null, configuredIdentity().team));
}

export const ADMIN_ONLY_ERROR = "Only an admin can change this.";

/** 403 for a Member on an admin-only request; null to carry on. */
export function adminGate(ctx: RouteContext): Response | null {
  if (!isAdminOnly(ctx.req.method, ctx.path) || viewerManages(ctx)) return null;
  return Response.json(
    { error: ADMIN_ONLY_ERROR, adminOnly: true },
    { status: 403 },
  );
}
