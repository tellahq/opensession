// A question asked from a page that is not a conversation (ChartMogul's Ask
// bar): one new scratch session, opened at once like a create from the New
// session palette, with the page's own context folded in as pasted text so
// the opening turn can answer before it reaches for any tool.

import type { NewSessionCreateDraft } from "./new-session-state";
import { newClientSessionId } from "./session-id";
import type { WSClientMessage } from "./types";

type CreateSessionMessage = Extract<
  WSClientMessage,
  { type: "create_session" }
>;

export interface PageAsk {
  message: CreateSessionMessage;
  draft: NewSessionCreateDraft;
}

/** What a page hands the app: the question, the page's own context, and
 *  the model picked in its composer. */
export interface PageAskRequest {
  prompt: string;
  /** Folded after the question as pasted text. */
  context?: string[];
  /** Empty or absent: the person's default. */
  model?: string;
  effort?: CreateSessionMessage["effort"];
}

export function pageAskCreate(
  options: PageAskRequest & { user: string; id?: string },
): PageAsk {
  const id = options.id ?? newClientSessionId();
  const pastedTexts = (options.context ?? []).filter((text) => text.trim());
  const message: CreateSessionMessage = {
    type: "create_session",
    clientSessionId: id,
    mode: "scratch",
    branch: "",
    prompt: options.prompt,
    titlePrompt: options.prompt,
    user: options.user,
    createWorkspace: {},
  };
  const draft: NewSessionCreateDraft = {
    id,
    prompt: options.prompt,
    mode: "scratch",
    repo: "",
    branch: null,
    openImmediately: true,
  };
  if (options.model) {
    message.model = options.model;
    draft.model = options.model;
  }
  if (options.effort) message.effort = options.effort;
  if (pastedTexts.length) {
    message.pastedTexts = pastedTexts;
    draft.pastedTexts = pastedTexts;
  }
  return { message, draft };
}
