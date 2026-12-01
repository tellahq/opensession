import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { askCardStyles } from "../lib/ask-card-classes";
import { SELECTABLE } from "../ui/dialog-styles";
import {
  color,
  leading,
  shadow,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { BASE_PATH } from "../lib/base";
import { AGENT_NAME } from "../lib/brand";
import type { CredentialRequest } from "../lib/credential-registration-store";
import { useCredentialRegistration } from "../hooks/useCredentialRegistration";
import { Button } from "../ui/button";
import { Dot } from "../ui/status";
import { Input } from "../ui/input";

/** POST an answer. Outside the component so its throws stay out of React
 *  Compiler's way. The secret is only ever in this request body. */
async function answer(
  requestId: string,
  body: { sessionId: string; secret?: string },
  decline: boolean,
): Promise<void> {
  const res = await fetch(
    `${BASE_PATH}/api/keychain/registrations/${requestId}${decline ? "/decline" : ""}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
  );
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error || "Couldn't save the credential");
  }
}

type Changeable = NonNullable<CredentialRequest["changed"]>[number];

const FIELD_LABELS: Record<Changeable, string> = {
  host: "Host",
  description: "Description",
  loginUrl: "Sign-in page",
  username: "Username",
  injection: "Header",
  allowedMethods: "Methods",
  allowedPathPrefixes: "Paths",
  statusOnly: "Responses",
  scope: "Who can use it",
};

type FieldValues = NonNullable<CredentialRequest["previous"]>;

/** What confirming an update does. A move to a new host or sign-in page
 *  and a change of scope can come together, and each gets its sentence: a
 *  login shared with the workspace must always say its password is read. */
function updateNote(
  request: CredentialRequest,
  login: boolean,
  word: string,
): string {
  const moved =
    request.changed?.includes("host") || request.changed?.includes("loginUrl");
  const notes: string[] = [];
  if (moved)
    notes.push(
      `Its active grants are revoked: they were approved for the old ${login ? "sign-in page" : "host"}.`,
    );
  if (request.changed?.includes("scope"))
    notes.push(
      request.scope !== "workspace"
        ? "Sessions must ask you again. Access they got without asking ends now."
        : login
          ? `Every session in the workspace can have the password released without asking you, and ${AGENT_NAME} can read it then. Each release is audited.`
          : `Every session in the workspace can use it without asking you. Calls are audited, and ${AGENT_NAME} never sees the ${word}.`,
    );
  else if (!moved)
    notes.push(
      login
        ? `Its active grants keep working. ${AGENT_NAME} can read the ${word} when it is released.`
        : `Its active grants keep working. ${AGENT_NAME} never sees the ${word}.`,
    );
  return notes.join(" ");
}

/** One field's value in `values` as the card shows it. */
function fieldValue(
  field: Changeable,
  values: FieldValues | undefined,
): string {
  switch (field) {
    case "injection": {
      const header = values?.injection?.header ?? "Authorization";
      const scheme = values?.injection?.scheme ?? "Bearer";
      return scheme ? `${header}: ${scheme}` : header;
    }
    case "statusOnly":
      return values?.statusOnly ? "Status only" : "Full response";
    case "scope":
      return values?.scope === "workspace"
        ? "Every session, without asking"
        : "Sessions you approve";
    case "allowedMethods":
    case "allowedPathPrefixes":
      return values?.[field]?.length ? values[field].join(", ") : "All";
    default:
      return values?.[field] || "None";
  }
}

function headline(request: CredentialRequest): string {
  const login = request.kind === "login";
  if (request.action === "delete")
    return `${AGENT_NAME} wants to delete a ${login ? "login" : "credential"} from the keychain`;
  if (request.action === "update")
    return request.changed?.length
      ? `${AGENT_NAME} wants to change a ${login ? "login" : "credential"} in the keychain`
      : `${AGENT_NAME} wants to replace a keychain ${login ? "password" : "secret"}`;
  return login
    ? `${AGENT_NAME} wants to add a login to the keychain`
    : `${AGENT_NAME} wants to add a credential to the keychain`;
}

/**
 * The agent asked the person driving this session to add a keychain
 * credential (opensession-keychain register_credential), or to replace or
 * delete one they own (update_credential, delete_credential). Every viewer
 * sees the card, but only the driver gets the field and buttons: the
 * credential is theirs. A secret goes straight to the keychain over HTTP,
 * never to the agent.
 */
export function CredentialRegistrationCard({
  sessionId,
}: {
  sessionId: string;
}) {
  const open = useCredentialRegistration(sessionId);
  if (!open) return null;
  return (
    <RequestCard
      key={open.request.id}
      sessionId={sessionId}
      request={open.request}
      canAnswer={open.canAnswer}
    />
  );
}

function RequestCard({
  sessionId,
  request,
  canAnswer,
}: {
  sessionId: string;
  request: CredentialRequest;
  canAnswer: boolean;
}) {
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const login = request.kind === "login";
  const deleting = request.action === "delete";
  const updating = request.action === "update";
  const secretOptional = updating && !request.requireSecret;
  const word = login ? "password" : "secret";

  async function submit(decline: boolean) {
    if (!decline && !deleting && !secretOptional && !secret.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await answer(
        request.id,
        decline || deleting || !secret.trim()
          ? { sessionId }
          : { sessionId, secret },
        decline,
      );
      // The resolved broadcast closes the card for every viewer.
    } catch (caught) {
      setBusy(false);
      setError(
        caught instanceof Error
          ? caught.message
          : "Couldn't save the credential",
      );
    }
  }

  const changes = (request.changed ?? []).map((field) => ({
    field,
    from: fieldValue(field, request.previous),
    to: fieldValue(field, request),
  }));
  const limits = [
    request.allowedMethods?.length ? request.allowedMethods.join(", ") : null,
    request.allowedPathPrefixes?.length
      ? request.allowedPathPrefixes.join(", ")
      : null,
  ].filter(Boolean);

  return (
    <section
      {...stylex.props(askCardStyles.shell)}
      aria-label={
        deleting
          ? "Credential deletion"
          : updating
            ? "Credential update"
            : "Credential request"
      }
    >
      <div {...stylex.props(styles.status)}>
        {/* Dot sets no shadow, so the halo class collides with nothing. */}
        <Dot
          tone={deleting ? "red" : "green"}
          size="sm"
          className={
            stylex.props(deleting ? styles.haloRed : styles.haloGreen).className
          }
        />
        <span {...stylex.props(styles.statusLabel)}>{headline(request)}</span>
      </div>
      <div {...stylex.props(styles.copy)}>
        <p {...stylex.props(styles.lead)}>
          <span {...stylex.props(styles.strong)}>{request.service}</span>
          {login ? (
            <>
              : {request.username} on {request.loginUrl}
            </>
          ) : (
            <> for {request.host}</>
          )}
        </p>
        {request.description && (
          // `selectable`: supporting copy stays selectable (base.css).
          <p
            className={`${SELECTABLE} ${stylex.props(styles.description).className}`}
          >
            {request.description}
          </p>
        )}
        {changes.length > 0 ? (
          <ul {...stylex.props(styles.changes)}>
            {changes.map((change) => (
              <li key={change.field} {...stylex.props(styles.detail)}>
                {FIELD_LABELS[change.field]}:{" "}
                <span {...stylex.props(styles.from)}>{change.from}</span> →{" "}
                <span {...stylex.props(styles.to)}>{change.to}</span>
              </li>
            ))}
          </ul>
        ) : (
          limits.length > 0 && (
            <p {...stylex.props(styles.detail)}>
              Limited to {limits.join(" · ")}
            </p>
          )
        )}
        <p {...stylex.props(styles.note)}>
          {!canAnswer
            ? deleting
              ? `Waiting for ${request.owner} to confirm.`
              : updating
                ? `Waiting for ${request.owner} to confirm the change.`
                : `Waiting for ${request.owner} to add the ${word}.`
            : deleting
              ? "Its active grants are revoked, and any run using it stops."
              : updating
                ? updateNote(request, login, word)
                : login && request.scope === "workspace"
                  ? `Owned by you and shared with the workspace: every session can have the password released without asking, and ${AGENT_NAME} can read it then. Each release is audited.`
                  : login
                    ? `Owned by you. Each time a session asks, you decide whether to release the password to it, and ${AGENT_NAME} can read it then. Use a test account.`
                    : request.scope === "workspace"
                      ? `Owned by you and shared with the workspace: every session can use it without asking. Calls are audited, and ${AGENT_NAME} never sees the secret.`
                      : `Owned by you. Teammates' sessions must ask you before using it. ${AGENT_NAME} never sees the secret.`}
        </p>
      </div>

      {canAnswer && (
        <form
          {...stylex.props(styles.form)}
          onSubmit={(event) => {
            event.preventDefault();
            void submit(false);
          }}
        >
          {!deleting && (
            <Input
              type="password"
              size="lg"
              aria-label={login ? "Password" : "Secret"}
              placeholder={
                secretOptional
                  ? `Paste a new ${word}, or leave empty to keep it`
                  : updating
                    ? `Paste the new ${word}`
                    : `Paste the ${word}`
              }
              autoComplete="off"
              spellCheck={false}
              value={secret}
              disabled={busy}
              onChange={(event) => setSecret(event.target.value)}
            />
          )}
          {error && (
            <p {...stylex.props(styles.error)} role="alert">
              {error}
            </p>
          )}
          <div {...stylex.props(styles.actions)}>
            <Button
              type="button"
              variant="soft"
              size="lg"
              disabled={busy}
              onClick={() => void submit(true)}
            >
              {deleting ? "Keep it" : "Decline"}
            </Button>
            <Button
              type="submit"
              variant={deleting ? "danger-strong" : "primary"}
              size="lg"
              disabled={
                busy || (!deleting && !secretOptional && !secret.trim())
              }
            >
              {deleting ? "Delete" : updating ? "Save" : "Save to keychain"}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}

const styles = stylex.create({
  status: { display: "flex", alignItems: "center", gap: space.s8 },
  haloGreen: { boxShadow: shadow.haloGreen },
  haloRed: { boxShadow: shadow.haloRed },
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
  description: {
    margin: 0,
    fontSize: text.label,
    fontWeight: weight.regular,
    overflowWrap: "anywhere",
    color: color.dim,
  },
  changes: {
    margin: 0,
    display: "flex",
    listStyleType: "none",
    flexDirection: "column",
    gap: space.s2,
    padding: 0,
  },
  detail: {
    margin: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    overflowWrap: "anywhere",
    color: color.dim,
  },
  from: { color: color.faint, textDecorationLine: "line-through" },
  to: { color: color.fg },
  note: {
    margin: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  form: { display: "flex", flexDirection: "column", gap: space.s12 },
  error: {
    margin: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.red,
  },
  actions: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: space.s8,
  },
});
