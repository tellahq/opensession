import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { Dot } from "../ui/status";
import { SELECTABLE } from "../ui/dialog-styles";
import { sx } from "../ui/sx";
import { prScale } from "../lib/prs.stylex";
import {
  color,
  font,
  leading,
  media,
  shadow,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { ASK_CARD_SHELL } from "../lib/ask-card-classes";
import { BASE_PATH } from "../lib/base";
import { AGENT_NAME } from "../lib/brand";
import type { ForceMergeRequest } from "../lib/force-merge-store";
import { useForceMerge } from "../hooks/useForceMerge";
import { Button } from "../ui/button";
import { HoldToConfirmButton } from "../ui/hold-to-confirm-button";

/** POST an answer. Outside the component so its throws stay out of React
 *  Compiler's way. */
async function answer(
  sessionId: string,
  requestId: string,
  action: "confirm" | "cancel",
): Promise<void> {
  const res = await fetch(
    `${BASE_PATH}/api/force-merge/${requestId}/${action}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sessionId }),
    },
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok && !data?.result)
    throw new Error(data?.error || "Couldn't answer the force merge");
}

function bypassLabel(b: ForceMergeRequest["bypass"][number]): string {
  if (b.kind !== "check") return b.detail;
  const state =
    b.state === "failing"
      ? "failing"
      : b.state === "pending"
        ? "still running"
        : "not reported";
  return `${b.name} ${state}${b.required ? " (required)" : ""}`;
}

/**
 * The agent asked the person driving this session to force merge a PR
 * (opensession-repos force_merge_pull_request). Everything on the card
 * except the reason comes from GitHub, read by the server. Every viewer sees
 * it and may cancel; only the driver can confirm, and the merge runs as them.
 */
export function ForceMergeCard({ sessionId }: { sessionId: string }) {
  const open = useForceMerge(sessionId);
  if (!open) return null;
  return (
    <RequestCard
      key={open.request.id}
      sessionId={sessionId}
      request={open.request}
      canConfirm={open.canConfirm}
    />
  );
}

function RequestCard({
  sessionId,
  request,
  canConfirm,
}: {
  sessionId: string;
  request: ForceMergeRequest;
  canConfirm: boolean;
}) {
  const [busy, setBusy] = useState<"confirm" | "cancel" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(action: "confirm" | "cancel") {
    setBusy(action);
    setError(null);
    try {
      await answer(sessionId, request.id, action);
      // The resolved broadcast closes the card for every viewer.
    } catch (caught) {
      setBusy(null);
      setError(
        caught instanceof Error
          ? caught.message
          : "Couldn't answer the force merge",
      );
    }
  }

  return (
    <section className={ASK_CARD_SHELL} aria-label="Force merge request">
      <div {...stylex.props(styles.head)}>
        <Dot tone="red" size="sm" xstyle={styles.halo} />
        <span {...stylex.props(styles.label)}>
          {AGENT_NAME} wants to force merge a pull request
        </span>
      </div>

      <div {...stylex.props(styles.stack4)}>
        <p {...stylex.props(styles.p, styles.wrap, styles.title)}>
          <a
            href={request.url}
            target="_blank"
            rel="noreferrer"
            {...stylex.props(styles.link)}
          >
            {request.ghRepo}#{request.number}
          </a>{" "}
          {request.title}
        </p>
        <p {...stylex.props(styles.p, styles.wrap, styles.meta)}>
          {request.head} into {request.base} · {request.method}
        </p>
        <p {...stylex.props(styles.p, styles.wrap, styles.meta, styles.mono)}>
          Head {request.headSha}
        </p>
      </div>

      <div {...stylex.props(styles.stack6)}>
        <span {...stylex.props(styles.label)}>
          {request.bypass.length ? "Bypasses" : "Nothing to bypass"}
        </span>
        {request.bypass.length > 0 && (
          <ul {...stylex.props(styles.list)}>
            {request.bypass.map((b, index) => (
              <li
                key={index}
                {...sx([styles.bypass, styles.supporting], SELECTABLE)}
              >
                <Dot tone="red" size="sm" xstyle={styles.lift} />
                <span {...stylex.props(styles.shrink, styles.wrap)}>
                  {b.kind === "check" ? "Check " : ""}
                  {bypassLabel(b)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div {...stylex.props(styles.stack4)}>
        <span {...stylex.props(styles.label)}>Reason</span>
        <p {...sx([styles.p, styles.supporting, styles.wrap], SELECTABLE)}>
          {request.reason}
        </p>
      </div>

      <p {...stylex.props(styles.p, styles.meta, styles.faint)}>
        {canConfirm
          ? "Merges with your GitHub account at this exact commit. A push before it lands cancels the merge. A comment on the PR records the reason."
          : `Waiting for ${request.driver} to confirm.`}
      </p>

      {error && (
        <p {...stylex.props(styles.p, styles.meta, styles.red)} role="alert">
          {error}
        </p>
      )}

      <div {...stylex.props(styles.actions)}>
        <Button
          variant="soft"
          size="lg"
          disabled={busy !== null}
          onClick={() => void submit("cancel")}
        >
          Cancel
        </Button>
        {canConfirm && (
          <HoldToConfirmButton
            variant="danger-strong"
            size="lg"
            disabled={busy !== null}
            busy={busy === "confirm"}
            label="Hold to merge anyway"
            holdingLabel="Keep holding…"
            busyLabel="Merging…"
            onConfirm={() => void submit("confirm")}
          />
        )}
      </div>
    </section>
  );
}

const styles = stylex.create({
  head: { display: "flex", alignItems: "center", gap: space.s8 },
  halo: { boxShadow: shadow.haloRed },
  label: { fontSize: text.label, fontWeight: weight.strong, color: color.dim },
  stack4: { display: "flex", flexDirection: "column", gap: space.s4 },
  stack6: { display: "flex", flexDirection: "column", gap: space.s6 },
  p: { margin: 0 },
  wrap: { overflowWrap: "anywhere" },
  title: { fontSize: text.body, lineHeight: leading.box24, color: color.fg },
  link: {
    fontWeight: weight.strong,
    color: color.fg,
    textDecorationLine: {
      default: null,
      ":hover": { default: null, [media.hover]: "underline" },
    },
  },
  meta: { fontSize: text.meta, fontWeight: weight.regular, color: color.dim },
  mono: { fontFamily: font.mono },
  faint: { color: color.faint },
  red: { color: color.red },
  list: {
    margin: 0,
    display: "flex",
    listStyle: "none",
    flexDirection: "column",
    gap: space.s4,
    padding: 0,
  },
  bypass: {
    display: "flex",
    minWidth: 0,
    alignItems: "baseline",
    gap: space.s8,
    color: color.fg,
  },
  supporting: {
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.fg,
  },
  lift: { translate: prScale.liftHairline },
  shrink: { minWidth: 0 },
  actions: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: space.s8,
  },
});
