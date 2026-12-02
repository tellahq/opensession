/**
 * Member roles: Owner, Admin and Member.
 *
 * A role is stored on the roster entry (`identity.team[].role`). An entry
 * without one predates roles and counts as an Admin, so turning roles on
 * took nothing away from anyone. New people join with an explicit role:
 * Member when they sign in or are imported, Owner when they set the
 * instance up.
 *
 * Roles only mean something with a verified identity. Without GitHub
 * sign-in the UI is a name picker anyone can switch, so every viewer is
 * treated as an Owner there: there is nobody to tell apart.
 *
 * The rules, in one place so the routes and the UI agree:
 *   - Admins and Owners manage members; Members manage only themselves.
 *   - Only an Owner makes an Owner, or changes or removes one.
 *   - There is always at least one Owner once there is one. A roster with
 *     none (one that predates roles) lets an Admin name the first.
 */

import { configuredIdentity, type MemberRole, type TeamMember } from "./config";
import { gitIdentityFor } from "./shared/user-mappings";
import { webAuthRequired } from "./web-auth";

export type { MemberRole };

export const MEMBER_ROLES: readonly MemberRole[] = ["owner", "admin", "member"];

export function isMemberRole(value: unknown): value is MemberRole {
  return value === "owner" || value === "admin" || value === "member";
}

/** A member's role; one stored before roles existed is an Admin. */
export function memberRole(member: Pick<TeamMember, "role">): MemberRole {
  return member.role ?? "admin";
}

/** Admins and Owners manage the organization. */
export function canManage(role: MemberRole | null): boolean {
  return role === "owner" || role === "admin";
}

type Viewer = { login: string; name: string; automation?: boolean } | null;

/** The roster entry a signed-in viewer is, matched by GitHub login first
 *  and then by name. */
export function viewerMember(
  viewer: Viewer,
  team: TeamMember[],
): TeamMember | null {
  if (!viewer || viewer.automation) return null;
  const login = viewer.login.trim().toLowerCase();
  const name = viewer.name.trim().toLowerCase();
  return (
    team.find((m) => m.github?.trim().toLowerCase() === login) ??
    team.find((m) => m.name.trim().toLowerCase() === name) ??
    null
  );
}

/**
 * The role the person making a request acts with. Without sign-in nobody
 * can be told apart, so everyone is an Owner. The local automation
 * principal and an unrecognized viewer have none and manage nothing.
 */
export function viewerRole(
  viewer: Viewer,
  team: TeamMember[],
): MemberRole | null {
  if (!webAuthRequired()) return "owner";
  const member = viewerMember(viewer, team);
  return member ? memberRole(member) : null;
}

/**
 * The role of a person named the way turns and sessions name them (a first
 * name, an alias, a GitHub login). Owner without sign-in, as for a viewer;
 * null for someone not on the roster.
 */
export function personRole(person?: string | null): MemberRole | null {
  if (!webAuthRequired()) return "owner";
  const ref = person?.trim();
  if (!ref) return null;
  const team = configuredIdentity().team;
  // A login or full name matches directly; a first name, an alias or a
  // Slack id goes through the identity tables.
  const name = viewerMember({ login: ref, name: ref }, team)?.name;
  const resolved = name ?? gitIdentityFor(ref)?.name;
  const member = resolved && team.find((m) => m.name === resolved);
  return member ? memberRole(member) : null;
}

/** The role a new member who did not set the instance up joins with. */
export const JOINING_ROLE: MemberRole = "member";

/**
 * Why `actor` may not give `target` the role `next` (or remove them when
 * `next` is null), or null when the change is allowed.
 */
export function roleChangeError(
  actor: MemberRole | null,
  target: TeamMember,
  next: MemberRole | null,
  team: TeamMember[],
): string | null {
  if (!canManage(actor)) return "Only an admin can change members.";
  const current = memberRole(target);
  if (next === current) return null;
  const owners = team.filter((m) => memberRole(m) === "owner");
  if (current === "owner") {
    if (actor !== "owner") return "Only an owner can change an owner.";
    if (owners.length <= 1)
      return "Make someone else an owner first. There has to be one.";
  }
  // A roster from before roles has no owner yet: an admin names the first.
  if (next === "owner" && actor !== "owner" && owners.length > 0)
    return "Only an owner can make an owner.";
  return null;
}

/** The role a member added by `actor` may be given, or an error. */
export function addRoleError(
  actor: MemberRole | null,
  role: MemberRole,
  team: TeamMember[],
): string | null {
  if (!canManage(actor)) return "Only an admin can add members.";
  const hasOwner = team.some((m) => memberRole(m) === "owner");
  if (role === "owner" && actor !== "owner" && hasOwner)
    return "Only an owner can make an owner.";
  return null;
}
