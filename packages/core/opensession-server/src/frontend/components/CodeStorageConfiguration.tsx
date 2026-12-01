import { Input, Textarea } from "../ui/input";
import { useEffect, useState } from "react";
import {
  connectCodeStorage,
  disconnectCodeStorage,
  fetchCodeStorageStatus,
  relativeTime,
  type CodeStorageStatus,
} from "../lib/api";
import { Button } from "../ui/button";
import {
  SettingsField,
  SettingsFormRow,
  SettingsSection,
  StatusChip,
} from "../ui/settings";
import { InlineAlert, LoadingState } from "../ui/state";
import * as stylex from "@stylexjs/stylex";
import { SELECTABLE } from "../ui/dialog-styles";
import { sx } from "../ui/sx";
import {
  color,
  corner,
  font,
  leading,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import { codeStorage } from "../lib/integrations.stylex";

const styles = stylex.create({
  /** A tighter pad than a settings section's own. Longhands, so they
   *  outrank its shorthand. */
  section: {
    paddingTop: space.s16,
    paddingRight: space.s16,
    paddingBottom: space.s16,
    paddingLeft: space.s16,
  },
  head: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "flex-start",
    gap: space.s12,
  },
  headText: { minWidth: codeStorage.headMinWidth, flex: 1 },
  title: {
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    color: color.fg,
  },
  supporting: { fontSize: text.label, fontWeight: weight.regular },
  dim: { color: color.dim },
  faint: { color: color.faint },
  red: { color: color.red },
  snug: { lineHeight: leading.snug },
  status: { marginTop: space.s2 },
  keep: { flexShrink: 0 },
  mt12: { marginTop: space.s12 },
  mt16: { marginTop: space.s16 },
  block: {
    marginTop: space.s16,
    display: "flex",
    flexDirection: "column",
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderColor: color.line,
    paddingTop: space.s16,
  },
  form: { gap: space.s16 },
  webhook: { gap: space.s8 },
  mono: { fontFamily: font.mono },
  connectRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s10,
  },
  label: { fontSize: text.label, fontWeight: weight.medium, color: color.fg },
  line: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s8,
    fontSize: text.label,
    color: color.dim,
  },
  code: {
    borderRadius: radius.sm,
    backgroundColor: color.active,
    paddingInline: space.s6,
    paddingBlock: space.s2,
    fontFamily: font.mono,
    color: color.fg,
    ["cornerShape"]: corner.squircle,
  },
  secret: {
    maxWidth: codeStorage.secretMaxWidth,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  meta: { fontSize: text.meta, fontWeight: weight.regular },
});

/** The code.storage organization credential and live webhook health. This is
 * part of the code.storage integration modal, alongside its setup guide. */
export function CodeStorageConfiguration({
  onChanged,
}: {
  onChanged?: () => void | Promise<void>;
}) {
  const [status, setStatus] = useState<CodeStorageStatus | null>(null);
  const [org, setOrg] = useState("");
  const [pem, setPem] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [showSecret, setShowSecret] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    void fetchCodeStorageStatus()
      .then(setStatus)
      .catch((cause) =>
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not load code.storage status",
        ),
      );
  }, []);

  useEffect(() => {
    if (!status?.configured) return;
    const timer = window.setInterval(() => {
      void fetchCodeStorageStatus()
        .then(setStatus)
        .catch(() => {});
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [status?.configured]);

  async function connect() {
    setConnecting(true);
    setError(null);
    setNote(null);
    await (async () => {
      const result = await connectCodeStorage(org.trim(), pem);
      setPem("");
      setNote(
        result.repoCount !== undefined
          ? `Connected. ${result.repoCount} repo${result.repoCount === 1 ? "" : "s"} visible. Register them under Settings → Repositories.`
          : "Connected. Register repositories under Settings → Repositories.",
      );
      setStatus(await fetchCodeStorageStatus());
      await Promise.resolve(onChanged?.()).catch(() => {});
    })().catch(async (cause) => {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not connect code.storage",
      );
      setStatus(await fetchCodeStorageStatus().catch(() => null));
    });
    setConnecting(false);
  }

  async function disconnect() {
    if (
      !confirm(
        "Disconnect code.storage? Sessions on code.storage repos lose push and pull until you reconnect. The key file stays on disk.",
      )
    )
      return;
    setError(null);
    try {
      const result = await disconnectCodeStorage();
      setNote(result.note || "Disconnected.");
      setStatus(await fetchCodeStorageStatus());
      await Promise.resolve(onChanged?.()).catch(() => {});
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not disconnect code.storage",
      );
    }
  }

  async function copy(value: string, which: string) {
    if (!navigator.clipboard) return;
    await navigator.clipboard.writeText(value);
    setCopied(which);
    window.setTimeout(
      () => setCopied((current) => (current === which ? null : current)),
      1500,
    );
  }

  if (!status) {
    return (
      <SettingsSection className={stylex.props(styles.section).className}>
        {error ? (
          <InlineAlert onDismiss={() => setError(null)}>{error}</InlineAlert>
        ) : (
          <LoadingState>Checking code.storage…</LoadingState>
        )}
      </SettingsSection>
    );
  }

  const connected = status.configured;
  const webhook = status.webhook;
  const lastDelivery = webhook?.lastDelivery ?? null;

  return (
    <SettingsSection className={stylex.props(styles.section).className}>
      <div {...stylex.props(styles.head)}>
        <div {...stylex.props(styles.headText)}>
          <div {...stylex.props(styles.title)}>Connection</div>
          <div
            {...sx(
              [styles.supporting, styles.snug, styles.dim, styles.status],
              SELECTABLE,
            )}
          >
            {!connected
              ? "Enter the organization and its private signing key."
              : status.error
                ? `Configured for organization “${status.org}”, but the last check failed.`
                : `Connected to organization “${status.org}”${
                    status.repoCount !== undefined
                      ? ` · ${status.repoCount} repo${status.repoCount === 1 ? "" : "s"} visible`
                      : ""
                  }.`}
          </div>
        </div>
        <StatusChip
          label={
            connected ? (status.error ? "Error" : "Connected") : "Not connected"
          }
          dot={
            connected
              ? status.error
                ? "var(--red)"
                : "var(--green)"
              : "var(--line-strong, var(--text-faint))"
          }
        />
        {connected && (
          <Button
            size="sm"
            variant="danger"
            xstyle={styles.keep}
            onClick={() => void disconnect()}
          >
            Disconnect
          </Button>
        )}
      </div>

      {error && (
        <InlineAlert
          className={stylex.props(styles.mt16).className}
          onDismiss={() => setError(null)}
        >
          {error}
        </InlineAlert>
      )}
      {note && (
        <div {...sx([styles.supporting, styles.dim, styles.mt12], SELECTABLE)}>
          {note}
        </div>
      )}

      {!connected ? (
        <div {...stylex.props(styles.block, styles.form)}>
          <SettingsFormRow>
            <SettingsField>
              Organization
              <Input
                value={org}
                onChange={(event) => setOrg(event.target.value)}
                placeholder="acme"
                autoCapitalize="none"
                spellCheck={false}
                aria-label="code.storage organization"
              />
            </SettingsField>
          </SettingsFormRow>
          <SettingsField>
            Private key
            <Textarea
              xstyle={styles.mono}
              value={pem}
              onChange={(event) => setPem(event.target.value)}
              rows={5}
              spellCheck={false}
              placeholder={"-----BEGIN PRIVATE KEY-----\n…"}
              aria-label="code.storage private key PEM"
            />
            <span {...sx([styles.supporting, styles.faint], SELECTABLE)}>
              PKCS8 PEM. Register its public half with the organization first.
            </span>
          </SettingsField>
          <div {...stylex.props(styles.connectRow)}>
            <Button
              variant="primary"
              disabled={connecting || !org.trim() || !pem.trim()}
              onClick={() => void connect()}
            >
              {connecting ? "Connecting…" : "Connect"}
            </Button>
            <span {...sx([styles.supporting, styles.faint], SELECTABLE)}>
              Stored on this server with mode 0600.
            </span>
          </div>
        </div>
      ) : (
        <>
          {status.error && (
            <InlineAlert
              appearance="plain"
              className={stylex.props(styles.mt12).className}
            >
              {status.error}
            </InlineAlert>
          )}
          {webhook && (
            <div {...stylex.props(styles.block, styles.webhook)}>
              <div {...stylex.props(styles.label)}>Webhook receiver</div>
              <div {...stylex.props(styles.line)}>
                <code {...stylex.props(styles.code)}>POST {webhook.path}</code>
                <span>on port {webhook.port}, behind your TLS proxy</span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void copy(webhook.path, "path")}
                >
                  {copied === "path" ? "Copied" : "Copy path"}
                </Button>
              </div>
              <div {...stylex.props(styles.line)}>
                <span>Secret</span>
                <code {...stylex.props(styles.code, styles.secret)}>
                  {showSecret ? webhook.secret : "••••••••••••••••"}
                </code>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setShowSecret((shown) => !shown)}
                >
                  {showSecret ? "Hide" : "Reveal"}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void copy(webhook.secret, "secret")}
                >
                  {copied === "secret" ? "Copied" : "Copy"}
                </Button>
              </div>
              <div
                {...sx(
                  [styles.supporting, styles.snug, styles.faint],
                  SELECTABLE,
                )}
              >
                Add the public URL and secret in Pierre → Webhooks. Subscribe to
                push and repo.sync events.
              </div>
              <div
                {...stylex.props(
                  styles.meta,
                  lastDelivery && !lastDelivery.ok ? styles.red : styles.faint,
                )}
              >
                {!lastDelivery
                  ? "No verified deliveries received yet."
                  : lastDelivery.ok
                    ? `Last event: ${lastDelivery.event}${lastDelivery.ref ? ` ${lastDelivery.ref}` : ""}${lastDelivery.repo ? ` (${lastDelivery.repo})` : ""}, ${relativeTime(lastDelivery.at)}`
                    : `Last delivery failed (${lastDelivery.error}), ${relativeTime(lastDelivery.at)}`}
              </div>
              {webhook.lastRejected && (
                <div
                  {...sx(
                    [styles.supporting, styles.snug, styles.red],
                    SELECTABLE,
                  )}
                >
                  {webhook.rejectedCount} unauthenticated request
                  {webhook.rejectedCount === 1 ? "" : "s"} rejected (
                  {webhook.lastRejected.error}), last{" "}
                  {relativeTime(webhook.lastRejected.at)}.
                </div>
              )}
              {webhook.syncFailures.map((failure) => (
                <div
                  key={failure.repo}
                  {...stylex.props(styles.meta, styles.red)}
                >
                  Sync failing for {failure.repo}: {failure.error} (
                  {relativeTime(failure.at)})
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </SettingsSection>
  );
}
