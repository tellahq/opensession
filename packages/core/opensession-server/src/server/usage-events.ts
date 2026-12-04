/**
 * Usage events for Analytics → Weekly: which app a prompt came from, which
 * place a person opened, and why a turn failed. Each is one audit line
 * (audit.ts queues and writes them off the request path); the analytics
 * read worker counts them per day (analytics-rollup.ts). Nothing here keeps
 * state or touches a session store.
 */
import { audit } from "./audit";
import type { FailureReason, UsageApp } from "../shared/usage-weekly";

/**
 * The app a request came from, by its user agent. The Mac app is Electron,
 * the iPhone app is a URLSession (CFNetwork) client, and a browser at phone
 * size reports a mobile user agent. Anything else that speaks the API (the
 * terminal client, scripts) is "api".
 */
export function appFromUserAgent(ua: string | null | undefined): UsageApp {
  const s = ua || "";
  if (/Electron\//.test(s)) return "mac";
  if (!/Mozilla\//.test(s) && /CFNetwork|Darwin\//.test(s)) return "ios";
  if (/Mozilla\//.test(s))
    return /iPhone|iPod|Android.*Mobile|\bMobile\b/.test(s) ? "phone" : "web";
  return "api";
}

/** A failed turn's error text, sorted into a few buckets people act on. */
export function failureReason(text: string | null | undefined): FailureReason {
  const s = (text || "").toLowerCase();
  if (!s) return "other";
  if (
    /\b429\b|too many requests|rate[ _-]?limit|usage[ _-]?limit|quota|out of credits|credits? (?:exhausted|depleted)|overloaded|\b529\b/.test(
      s,
    )
  )
    return "rate_limit";
  if (
    /\b401\b|\b403\b|unauthori[sz]ed|forbidden|invalid_grant|authenticat|credential|token (?:refresh|expired)|not signed in|log ?in again/.test(
      s,
    )
  )
    return "auth";
  if (
    /context (?:length|window)|too long|prompt is too long|maximum context|too many tokens/.test(
      s,
    )
  )
    return "context";
  if (/timed? ?out|timeout|stalled|no response|went quiet|inactiv/.test(s))
    return "timeout";
  if (
    /econnreset|econnrefused|etimedout|fetch failed|socket|network|\b50[234]\b|bad gateway|service unavailable|connection (?:closed|reset|refused)/.test(
      s,
    )
  )
    return "network";
  if (/sandbox|worktree|runner|workspace|checkout|provision/.test(s))
    return "workspace";
  if (
    /exited|crash|killed|sigkill|sigterm|signal|out of memory|oom|engine|host (?:died|lost)/.test(
      s,
    )
  )
    return "engine";
  return "other";
}

/** One prompt a person sent from an app. */
export function auditPromptSent(input: {
  sessionId: string;
  user: string | null | undefined;
  login: string | null | undefined;
  app: UsageApp;
}): void {
  audit({
    msg: "prompt_sent",
    session_id: input.sessionId,
    user: input.user || "",
    login: input.login || "",
    app: input.app,
  });
}

const PLACE = /^[a-z][a-z0-9-]{0,39}$/;

export function isUsagePlace(value: unknown): value is string {
  return typeof value === "string" && PLACE.test(value);
}

/** One place (a Library page, Channels, Meetings, the Desk) a person opened. */
export function auditPlaceOpened(input: {
  place: string;
  user: string | null | undefined;
  login: string | null | undefined;
  app: UsageApp;
}): void {
  if (!isUsagePlace(input.place) || !(input.user || input.login)) return;
  audit({
    msg: "place_opened",
    place: input.place,
    user: input.user || "",
    login: input.login || "",
    app: input.app,
  });
}
