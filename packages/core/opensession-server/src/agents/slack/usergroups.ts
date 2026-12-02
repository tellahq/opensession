/**
 * The workspace's user group handles (`@design`), so a mention Slack sent as
 * a bare id draws with its name. Read with the person's own grant
 * (usergroups:read), once per caller and cached; a grant without the scope
 * reads as no groups and the mention keeps its "@group" fallback.
 */
import { z } from "zod";
import { slackApiGet } from "./slack-api";

const GROUPS_TTL_MS = 60 * 60 * 1000;
/** A failed read is tried again sooner, so a reconnect shows within minutes. */
const FAILED_TTL_MS = 10 * 60 * 1000;

const listSchema = z.object({
  ok: z.literal(true),
  usergroups: z.array(
    z.object({ id: z.string(), handle: z.string().optional() }).loose(),
  ),
});

/** Handles by group id, "@" included, from a usergroups.list reply. Anything
 *  else (an error, missing_scope) is no groups. */
export function groupHandles(reply: unknown): Map<string, string> {
  const parsed = listSchema.safeParse(reply);
  const handles = new Map<string, string>();
  if (!parsed.success) return handles;
  for (const group of parsed.data.usergroups)
    if (group.handle) handles.set(group.id, `@${group.handle}`);
  return handles;
}

interface Entry {
  token: string;
  until: number;
  groups: Promise<Map<string, string>>;
}

const g = globalThis as { __slackUserGroups?: Map<string, Entry> };
const cache: Map<string, Entry> = (g.__slackUserGroups ??= new Map());

export function slackUserGroups(
  caller: string,
  token: string,
): Promise<ReadonlyMap<string, string>> {
  const hit = cache.get(caller);
  if (hit && hit.token === token && hit.until > Date.now()) return hit.groups;
  const entry: Entry = {
    token,
    until: Date.now() + GROUPS_TTL_MS,
    groups: slackApiGet("usergroups.list", { include_disabled: false }, token)
      .then((reply) => {
        const groups = groupHandles(reply);
        if (!groups.size) entry.until = Date.now() + FAILED_TTL_MS;
        return groups;
      })
      .catch(() => {
        entry.until = Date.now() + FAILED_TTL_MS;
        return new Map<string, string>();
      }),
  };
  cache.set(caller, entry);
  return entry.groups;
}
