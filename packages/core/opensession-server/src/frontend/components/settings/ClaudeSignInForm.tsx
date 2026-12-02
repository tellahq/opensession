import { useEffect, useState } from "react";
import { request } from "../../lib/api/request";
import { errorMessage } from "../../lib/error-message";
import { providerAccountLabel } from "../../lib/provider-account";
import { Button } from "../../ui/button";
import { Field, Input } from "../../ui/input";
import { SettingRowDescription } from "../../ui/settings";
import { InlineAlert, LoadingState } from "../../ui/state";
import { toast } from "../../ui/toast";
import { IconPlug } from "../icons";
import * as stylex from "@stylexjs/stylex";
import { color, media, space } from "../../ui/tokens.stylex";

/** Connect PKCE usage credentials without replacing a setup token. */
export function ClaudeSignInForm({
  account,
  onClose,
  onDone,
}: {
  account: {
    id: string;
    name: string;
    email?: string;
    authKind: "setup-token" | "oauth" | "api-key" | "federation";
  };
  onClose: () => void;
  onDone: () => void;
}) {
  const [login, setLogin] = useState<{ id: string; url: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void request<{ id: string; url: string }>("/claude-accounts/oauth-login", {
      method: "POST",
      body: { accountId: account.id },
      label: "Could not start Claude sign-in",
    }).then(
      (nextLogin) => {
        if (!cancelled) setLogin(nextLogin);
      },
      (cause: unknown) => {
        if (!cancelled)
          setError(errorMessage(cause, "Could not start Claude sign-in"));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [account.id]);

  function handleClose() {
    if (login) {
      void request(
        `/claude-accounts/oauth-login/${encodeURIComponent(login.id)}`,
        { method: "DELETE", label: "Could not cancel Claude sign-in" },
      ).catch(() => undefined);
    }
    onClose();
  }

  async function handleConnect() {
    if (!login) return;
    setBusy(true);
    setError(null);
    try {
      await request(
        `/claude-accounts/oauth-login/${encodeURIComponent(login.id)}`,
        {
          method: "POST",
          body: { code },
          label: "Could not connect Anthropic usage tracking",
        },
      );
      toast(`Usage tracking connected for ${providerAccountLabel(account)}`);
      onDone();
    } catch (cause) {
      setError(
        errorMessage(cause, "Could not connect Anthropic usage tracking"),
      );
      setBusy(false);
    }
  }

  return (
    <div {...stylex.props(styles.form)}>
      <SettingRowDescription>
        {account.authKind === "oauth"
          ? "Reconnect this account for model runs and usage tracking. "
          : "Connect usage tracking. Runs keep using the existing setup token. "}
        Open the link, sign in as{" "}
        {account.email ? (
          <b>{account.email}</b>
        ) : (
          "the Claude account behind this token"
        )}
        , then paste the code Claude shows you.
      </SettingRowDescription>

      {login ? (
        <div {...stylex.props(styles.codeRow)}>
          <a
            {...stylex.props(styles.authorizeLink)}
            href={login.url}
            target="_blank"
            rel="noreferrer"
          >
            <Button icon={<IconPlug size={20} />}>Open Claude sign-in</Button>
          </a>
          <Field {...stylex.props(styles.codeField)} label="Code">
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Paste the code from the sign-in page (…#…)"
              autoCapitalize="none"
              spellCheck={false}
            />
          </Field>
        </div>
      ) : !error ? (
        <LoadingState placement="row">Preparing sign-in…</LoadingState>
      ) : null}

      {error && <InlineAlert>{error}</InlineAlert>}

      <div {...stylex.props(styles.actions)}>
        <Button variant="ghost" onClick={handleClose} disabled={busy}>
          Cancel
        </Button>
        <Button
          variant="primary"
          onClick={handleConnect}
          disabled={busy || !login || !code.trim()}
        >
          {busy ? "Connecting…" : "Connect usage"}
        </Button>
      </div>
    </div>
  );
}

const styles = stylex.create({
  form: {
    display: "flex",
    flexDirection: "column",
    gap: space.s14,
    backgroundColor: color.panel,
    paddingInline: space.s20,
    paddingBlock: space.s14,
  },
  codeRow: {
    display: "flex",
    alignItems: {
      default: "flex-end",
      [media.phone]: "stretch",
    },
    gap: space.s14,
    flexDirection: {
      default: null,
      [media.phone]: "column",
    },
  },
  authorizeLink: {
    flexShrink: 0,
  },
  codeField: {
    flex: 1,
  },
  actions: {
    display: "flex",
    justifyContent: "flex-end",
    gap: space.s10,
  },
});
