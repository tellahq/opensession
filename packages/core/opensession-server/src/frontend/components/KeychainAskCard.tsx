import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { askCardStyles } from "../lib/ask-card-classes";
import { SELECTABLE } from "../ui/dialog-styles";
import {
  color,
  font,
  leading,
  shadow,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { AGENT_NAME } from "../lib/brand";
import { answerKeychainAsk } from "../lib/api/settings";
import {
  reloadKeychainAsks,
  type SessionKeychainAsk,
} from "../lib/keychain-ask-store";
import { useKeychainAsks } from "../hooks/useKeychainAsks";
import { Button } from "../ui/button";
import { Dot } from "../ui/status";

type Decision = Parameters<typeof answerKeychainAsk>[1];

/**
 * A keychain ask this session made for a credential the viewer owns
 * (opensession-keychain request_credential). Only the owner ever gets one:
 * the server returns these asks to nobody else, and the answer goes through
 * the same owner-checked route as Settings. The Slack DM stays open too, and
 * whichever the owner answers first settles both.
 */
export function KeychainAskCard({ sessionId }: { sessionId: string }) {
  const asks = useKeychainAsks(sessionId);
  return (
    <>
      {asks.map((ask) => (
        <AskCard key={ask.id} sessionId={sessionId} ask={ask} />
      ))}
    </>
  );
}

function summary(ask: SessionKeychainAsk): string {
  if (ask.requestedMode === "release")
    return `${AGENT_NAME} will see the password: it types it into the sign-in page itself. Release only a test account.`;
  if (ask.run)
    return `Runs this script, up to ${ask.run.maxCalls.toLocaleString("en-US")} calls, refused beyond that. The script never sees the secret.`;
  return `The secret is never shown to the session. Calls go through the keychain broker within the credential's limits, and each one is audited.`;
}

function AskCard({
  sessionId,
  ask,
}: {
  sessionId: string;
  ask: SessionKeychainAsk;
}) {
  const [busy, setBusy] = useState<Decision | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(decision: Decision) {
    setBusy(decision);
    setError(null);
    try {
      await answerKeychainAsk(ask.id, decision);
      reloadKeychainAsks(sessionId);
    } catch (caught) {
      setBusy(null);
      setError(
        caught instanceof Error
          ? caught.message
          : "Couldn't answer the request",
      );
    }
  }

  const login = ask.requestedMode === "release";
  const choices: Array<{ decision: Decision; label: string }> = login
    ? [{ decision: "release", label: "Release password" }]
    : ask.run
      ? [{ decision: "run", label: "Allow run" }]
      : ask.requestedMode === "standing"
        ? [
            { decision: "once", label: "Allow once" },
            { decision: "standing", label: "Allow 7 days" },
          ]
        : [
            { decision: "standing", label: "Allow 7 days" },
            { decision: "once", label: "Allow once" },
          ];

  return (
    <section
      {...stylex.props(askCardStyles.shell)}
      aria-label="Keychain request"
    >
      <div {...stylex.props(styles.status)}>
        {/* Dot sets no shadow, so the halo class collides with nothing. */}
        <Dot
          tone="green"
          size="sm"
          className={stylex.props(styles.halo).className}
        />
        <span {...stylex.props(styles.statusLabel)}>
          {login
            ? `${AGENT_NAME} wants the password for your login`
            : ask.run
              ? `${AGENT_NAME} wants to run a script with your credential`
              : `${AGENT_NAME} wants to borrow your credential`}
        </span>
      </div>

      <div {...stylex.props(styles.copy)}>
        {ask.credentials.map((c, index) => (
          <p key={index} {...stylex.props(styles.lead)}>
            <span {...stylex.props(styles.strong)}>{c.service}</span>
            {c.kind === "login" ? (
              <>
                : {c.username} on {c.loginUrl}
              </>
            ) : c.host ? (
              <> for {c.host}</>
            ) : null}
          </p>
        ))}
        {/* `selectable`: supporting copy stays selectable (base.css). */}
        <p
          className={`${SELECTABLE} ${stylex.props(styles.purpose).className}`}
        >
          {ask.purpose}
        </p>
        {ask.run && (
          <p {...stylex.props(styles.detail, styles.mono)}>{ask.run.command}</p>
        )}
        <p {...stylex.props(styles.detail)}>
          Asked by {ask.requestedBy}
          {!login && !ask.run
            ? ` for ${ask.requestedMode === "once" ? "one call" : "7 days"}`
            : ""}
        </p>
      </div>

      <p {...stylex.props(styles.note)}>{summary(ask)}</p>

      {error && (
        <p {...stylex.props(styles.error)} role="alert">
          {error}
        </p>
      )}

      {/* The mode the agent asked for is the primary choice. */}
      <div {...stylex.props(styles.actions)}>
        <Button
          variant="soft"
          size="lg"
          disabled={busy !== null}
          onClick={() => void submit("decline")}
        >
          Decline
        </Button>
        {choices.map((choice, index) => (
          <Button
            key={choice.decision}
            variant={index === choices.length - 1 ? "primary" : "soft"}
            size="lg"
            disabled={busy !== null}
            onClick={() => void submit(choice.decision)}
          >
            {choice.label}
          </Button>
        ))}
      </div>
    </section>
  );
}

const styles = stylex.create({
  status: { display: "flex", alignItems: "center", gap: space.s8 },
  halo: { boxShadow: shadow.haloGreen },
  statusLabel: {
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.dim,
  },
  copy: { display: "flex", flexDirection: "column", gap: space.s4 },
  lead: {
    margin: 0,
    fontSize: text.body,
    lineHeight: leading.box24,
    overflowWrap: "anywhere",
    color: color.fg,
  },
  strong: { fontWeight: weight.strong },
  purpose: {
    margin: 0,
    fontSize: text.label,
    fontWeight: weight.regular,
    overflowWrap: "anywhere",
    color: color.fg,
  },
  detail: {
    margin: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  mono: { fontFamily: font.mono, overflowWrap: "anywhere" },
  note: {
    margin: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  error: {
    margin: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.red,
  },
  actions: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: space.s8,
  },
});
