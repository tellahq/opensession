import { expect, test } from "bun:test";
import { pageAskCreate } from "./page-ask";

test("a page's question opens one scratch session with its context folded in", () => {
  const { message, draft } = pageAskCreate({
    id: "os-test",
    prompt: "Who churned this month?",
    context: ["ChartMogul · Acme", "  "],
    model: "opus",
    effort: "high",
    user: "Ada",
  });
  expect(message).toEqual({
    type: "create_session",
    clientSessionId: "os-test",
    mode: "scratch",
    branch: "",
    prompt: "Who churned this month?",
    titlePrompt: "Who churned this month?",
    user: "Ada",
    createWorkspace: {},
    model: "opus",
    effort: "high",
    pastedTexts: ["ChartMogul · Acme"],
  });
  expect(draft).toEqual({
    id: "os-test",
    prompt: "Who churned this month?",
    mode: "scratch",
    repo: "",
    branch: null,
    openImmediately: true,
    model: "opus",
    pastedTexts: ["ChartMogul · Acme"],
  });
});

test("no model or context leaves the person's defaults alone", () => {
  const { message } = pageAskCreate({ prompt: "Hi", user: "Ada" });
  expect(message.model).toBeUndefined();
  expect(message.pastedTexts).toBeUndefined();
  expect(message.clientSessionId).toMatch(/^os-[0-9a-f-]{36}$/);
});
