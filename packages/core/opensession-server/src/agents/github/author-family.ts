/**
 * Which model family wrote a PR's current head, so the reviewer can sweep the
 * categories that family statistically under-defends (prompts.ts
 * AUTHOR_CHECKLISTS). Only the prompt changes: the review itself always runs
 * on the configured review model.
 *
 * Authorship comes from what we already know: the live session that owns the
 * PR's branch (its `model` is the code's author), or the PR's own auto-fix
 * session when its loop pushed the current head. Human-authored PRs (no
 * session) get no author sweep.
 */
import {
  configuredRepos,
  defaultRepo,
  getConfigAsync,
} from "../../server/config";
import { indexedSession } from "../../server/session-list-store";
import { tryGetSessionControl } from "../../server/session-control";
import { matchSessions, workspaceIdForRepo } from "./session-notify";
import { readPrStateAsync } from "./state";
import { bksIdFor } from "./run";
import type { PrRef } from "./review";

export type ModelFamily = "anthropic" | "openai";

/** Coarse family classification across native and pi/<provider>/<model> ids. */
export function familyOf(model?: string): ModelFamily | null {
  if (!model) return null;
  const m = model.toLowerCase();
  if (m.includes("claude") || m.includes("anthropic")) return "anthropic";
  if (m.includes("gpt") || m.includes("codex") || m.includes("openai"))
    return "openai";
  return null;
}

/** Which model family authored the PR's current head, and how we know. */
export async function authorFamilyFor(
  pr: PrRef,
): Promise<{ family: ModelFamily; source: string } | null> {
  try {
    // 1. A live session owns the branch — its model wrote the code. Same
    //    resolution as the review handoff (handoff.ts), so the model that gets
    //    the findings is the one the author sweep targets.
    const control = tryGetSessionControl();
    if (control) {
      const workspaceId = await workspaceIdForRepo(
        pr.ghRepo ||
          defaultRepo(configuredRepos(await getConfigAsync())).ghRepo,
      );
      if (workspaceId) {
        const owners = (
          await matchSessions(workspaceId, pr.headRef, { order: "activity" })
        ).filter((s) => !s.id.startsWith("bks-ghpr-"));
        for (const s of owners) {
          const family = familyOf(s.model);
          if (family) return { family, source: `owning session ${s.id}` };
        }
      }
    }
    // 2. The PR's auto-fix loop pushed the current head — the fixer session's
    //    model authored it.
    const state = await readPrStateAsync(pr.number, pr.ghRepo);
    if (
      state?.autoFix?.lastPushedSha &&
      state.autoFix.lastPushedSha === pr.headSha
    ) {
      const model = (
        await indexedSession(
          bksIdFor(
            pr.number,
            "autofix",
            pr.ghRepo,
            configuredRepos(await getConfigAsync()),
          ),
        )
      )?.model;
      // The fix pool defaults to Anthropic when the session never recorded a model.
      return {
        family: familyOf(model) || "anthropic",
        source: "auto-fix loop",
      };
    }
    return null; // human-authored / unknown
  } catch (error) {
    // Ownership is optional review context. Catalog trouble must not stop a
    // review or lead to a filesystem fallback.
    console.warn(
      `[github] review author lookup unavailable for PR ${pr.number}:`,
      error,
    );
    return null;
  }
}
