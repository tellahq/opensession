import { useCallback, useEffect, useState } from "react";
import { BASE_PATH } from "../lib/base";
import { request } from "../lib/api/request";
import { errorMessage } from "../lib/error-message";
import { githubManifestAction } from "../lib/github-app-setup";
import { Button } from "../ui/button";
import { useConfirm } from "../ui/confirm";
import { DeviceCode } from "../ui/device-code";
import { Input } from "../ui/input";
import { Segmented, SegmentedOption } from "../ui/segmented";
import { InlineAlert } from "../ui/state";
import { StateChip, setupRequest } from "./setup-shared";
import * as stylex from "@stylexjs/stylex";
import { SELECTABLE } from "../ui/dialog-styles";
import { sx } from "../ui/sx";
import {
  color,
  controlHeight,
  corner,
  leading,
  media,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";

const styles = stylex.create({
  section: {
    display: "flex",
    flexDirection: "column",
    gap: space.s12,
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderColor: color.line,
    paddingTop: space.s20,
  },
  intro: { display: "flex", flexDirection: "column", gap: space.s4 },
  title: {
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  supporting: {
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  prose: { margin: 0, lineHeight: leading.snug },
  list: {
    margin: 0,
    display: "flex",
    listStyle: "none",
    flexDirection: "column",
    gap: space.s8,
    padding: 0,
  },
  app: {
    display: "flex",
    flexDirection: "column",
    gap: space.s8,
    borderRadius: radius.md,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.line,
    paddingInline: space.s12,
    paddingBlock: space.s10,
    ["cornerShape"]: corner.squircle,
  },
  appHead: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s8,
    rowGap: space.s4,
  },
  owner: { wordBreak: "break-all", fontWeight: weight.medium, color: color.fg },
  ownerKind: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  end: { marginInlineStart: "auto" },
  signIn: {
    display: "flex",
    flexDirection: "column",
    gap: space.s8,
    borderRadius: radius.md,
    backgroundColor: color.hover,
    paddingInline: space.s12,
    paddingBlock: space.s10,
    ["cornerShape"]: corner.squircle,
  },
  strong: { fontWeight: weight.medium, color: color.fg },
  actions: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s8,
  },
  code: { height: controlHeight.lg },
  add: { display: "flex", flexDirection: "column", gap: space.s8 },
  label: { fontSize: text.label, fontWeight: weight.medium, color: color.dim },
  /** Each half takes the 44px touch height on a phone, over the option's
   *  own 40px. `:nth-child(n)` always matches; it ranks this above the
   *  option's phone rule, which it would otherwise tie with. */
  ownerOption: {
    minHeight: {
      default: null,
      [media.phone]: { default: null, ":nth-child(n)": controlHeight.touch },
    },
  },
  hint: {
    margin: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.snug,
    color: color.faint,
  },
});

/** One additional per-account GitHub App, as GET /api/connections/github/apps
 *  reports it. */
interface AccountApp {
  id: string;
  owner: string;
  ownerType: "User" | "Organization" | null;
  slug: string;
  keyConfigured: boolean;
  webhookConfigured: boolean;
  oauthReady?: boolean;
  installUrl: string;
  settingsUrl: string;
  /** Null when GitHub could not be asked. */
  installed: boolean | null;
  accounts: { login: string; needsReconnect?: boolean }[];
}

interface AccountAppsData {
  primary: { configured: boolean; slug: string | null; owner: string | null };
  apps: AccountApp[];
}

interface DeviceFlow {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  interval: number;
}

type OwnerType = "personal" | "organization";

/**
 * The GitHub accounts beyond the first App's own. GitHub installs a private
 * App only on the account that owns it, so each further account (a personal
 * account with a fork, a second organization) gets its own App, created with
 * the same manifest flow as the first. Open Session picks the App by
 * repository owner.
 */
export function GithubAccountApps({
  returnTo = "settings",
}: {
  returnTo?: "welcome" | "settings";
} = {}) {
  const [data, setData] = useState<AccountAppsData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [owner, setOwner] = useState<OwnerType>("personal");
  const [organization, setOrganization] = useState("");
  const [starting, setStarting] = useState(false);
  const [signIn, setSignIn] = useState<{
    appId: string;
    flow: DeviceFlow;
  } | null>(null);
  const [confirm, confirmElement] = useConfirm();

  const load = useCallback(async (refresh = false) => {
    try {
      setData(
        await request<AccountAppsData>(
          `/connections/github/apps${refresh ? "?refresh=1" : ""}`,
          { label: "Could not load GitHub accounts" },
        ),
      );
      setLoadError(null);
    } catch (cause) {
      setLoadError(errorMessage(cause, "Could not load GitHub accounts"));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!signIn) return;
    let cancelled = false;
    let intervalMs = Math.max(signIn.flow.interval, 5) * 1000;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const result = await request<
          | { status: "pending" }
          | { status: "slow_down"; interval: number }
          | { status: "ok" }
          | { status: "error"; error: string }
        >(
          `/connections/github/apps/${encodeURIComponent(signIn.appId)}/device/poll`,
          {
            method: "POST",
            body: { deviceCode: signIn.flow.deviceCode },
            label: "Could not check GitHub authorization",
          },
        );
        if (cancelled) return;
        if (result.status === "ok") {
          setSignIn(null);
          void load();
          return;
        }
        if (result.status === "slow_down") {
          intervalMs = Math.max(result.interval, 5) * 1000;
        } else if (result.status === "error") {
          setError(result.error);
          setSignIn(null);
          return;
        }
      } catch {
        // Authorization polling tolerates transient network failures.
      }
      if (!cancelled) timer = setTimeout(tick, intervalMs);
    };
    timer = setTimeout(tick, intervalMs);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [signIn, load]);

  async function addAccount() {
    if (starting) return;
    if (owner === "organization" && !organization.trim()) return;
    setStarting(true);
    setError(null);
    try {
      const json =
        owner === "organization"
          ? {
              additional: true,
              owner,
              returnTo,
              organization: organization.trim(),
            }
          : { additional: true, owner, returnTo };
      const body = await setupRequest<{ action: string; manifest: string }>(
        "/api/setup/github/manifest",
        { method: "POST", json },
      );
      const action = githubManifestAction(body.action);
      if (!action) {
        setError("GitHub returned an invalid App registration address");
        setStarting(false);
        return;
      }
      const form = document.createElement("form");
      form.method = "post";
      form.action = action;
      form.hidden = true;
      const manifest = document.createElement("input");
      manifest.type = "hidden";
      manifest.name = "manifest";
      manifest.value = body.manifest;
      form.append(manifest);
      document.body.append(form);
      form.submit();
    } catch (cause) {
      setError(errorMessage(cause, "Could not start GitHub App setup"));
      setStarting(false);
    }
  }

  async function startSignIn(app: AccountApp) {
    setError(null);
    try {
      const flow = await request<DeviceFlow>(
        `/connections/github/apps/${encodeURIComponent(app.id)}/device`,
        { method: "POST", label: "Could not start GitHub authorization" },
      );
      setSignIn({ appId: app.id, flow });
    } catch (cause) {
      setError(errorMessage(cause, "Could not start GitHub authorization"));
    }
  }

  async function signOut(app: AccountApp, login: string) {
    setError(null);
    try {
      await request(
        `/connections/github/apps/${encodeURIComponent(app.id)}/account/${encodeURIComponent(login)}`,
        { method: "DELETE", label: "Could not sign out" },
      );
      void load();
    } catch (cause) {
      setError(errorMessage(cause, "Could not sign out"));
    }
  }

  function remove(app: AccountApp) {
    confirm({
      title: `Remove the GitHub App for ${app.owner}?`,
      description: `Open Session stops reaching ${app.owner}'s repositories. The App stays on GitHub until you delete it there.`,
      confirmLabel: "Remove",
      destructive: true,
      onConfirm: () => {
        void (async () => {
          try {
            await request(
              `/connections/github/apps/${encodeURIComponent(app.id)}`,
              { method: "DELETE", label: "Could not remove the GitHub App" },
            );
            void load();
          } catch (cause) {
            setError(errorMessage(cause, "Could not remove the GitHub App"));
          }
        })();
      },
    });
  }

  if (!data) {
    return loadError ? (
      <InlineAlert onRetry={() => void load()}>{loadError}</InlineAlert>
    ) : null;
  }
  if (!data.primary.configured) return null;

  return (
    <section
      aria-label="Other GitHub accounts"
      {...stylex.props(styles.section)}
    >
      <div {...stylex.props(styles.intro)}>
        <div {...stylex.props(styles.title)}>Other GitHub accounts</div>
        <p {...sx([styles.supporting, styles.prose], SELECTABLE)}>
          A private GitHub App installs only on the account that owns it
          {data.primary.owner ? ` (here, ${data.primary.owner})` : ""}. To work
          with repositories under another account, such as your personal
          account, add a GitHub App for it. Open Session picks the App by
          repository owner.
        </p>
      </div>

      {data.apps.length > 0 && (
        <ul {...stylex.props(styles.list)}>
          {data.apps.map((app) => {
            const account = app.accounts[0];
            const tone = !app.keyConfigured
              ? "warn"
              : app.installed === false
                ? "warn"
                : app.installed
                  ? "on"
                  : "off";
            const label = !app.keyConfigured
              ? "Key missing"
              : app.installed === false
                ? "Not installed"
                : app.installed
                  ? "Installed"
                  : "Couldn’t check";
            return (
              <li key={app.id} {...stylex.props(styles.app)}>
                <div {...stylex.props(styles.appHead)}>
                  <span {...stylex.props(styles.owner)}>{app.owner}</span>
                  <span {...stylex.props(styles.ownerKind)}>
                    {app.ownerType === "Organization"
                      ? "Organization"
                      : "Personal account"}
                  </span>
                  <span {...stylex.props(styles.end)}>
                    <StateChip tone={tone} label={label} />
                  </span>
                </div>
                <div {...sx(styles.supporting, SELECTABLE)}>
                  {account
                    ? account.needsReconnect
                      ? `Signed in as ${account.login}, sign in again to keep working as you`
                      : `Signed in as ${account.login}`
                    : "Not signed in. Pushes use the App until you sign in."}
                </div>
                {signIn?.appId === app.id && (
                  <div {...stylex.props(styles.signIn)}>
                    <div {...sx(styles.supporting, SELECTABLE)}>
                      Enter this code at{" "}
                      <span {...stylex.props(styles.strong)}>
                        {signIn.flow.verificationUri.replace(/^https:\/\//, "")}
                      </span>
                    </div>
                    <div {...stylex.props(styles.actions)}>
                      <DeviceCode
                        code={signIn.flow.userCode}
                        className={stylex.props(styles.code).className}
                      />
                      <Button
                        size="sm"
                        variant="primary"
                        render={
                          <a
                            href={signIn.flow.verificationUri}
                            target="_blank"
                            rel="noreferrer"
                          />
                        }
                      >
                        Open GitHub
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setSignIn(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
                <div {...stylex.props(styles.actions)}>
                  {app.installed !== true && (
                    <Button
                      size="sm"
                      render={
                        <a
                          href={app.settingsUrl}
                          target="_blank"
                          rel="noreferrer"
                        />
                      }
                    >
                      Enable Device Flow
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant={app.installed === true ? "ghost" : "default"}
                    render={
                      <a
                        href={app.installUrl}
                        target="_blank"
                        rel="noreferrer"
                      />
                    }
                  >
                    {app.installed === true
                      ? "Choose repositories"
                      : `Install on ${app.owner}`}
                  </Button>
                  {account && !account.needsReconnect ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void signOut(app, account.login)}
                    >
                      Sign out
                    </Button>
                  ) : (
                    signIn?.appId !== app.id && (
                      <>
                        {app.oauthReady && (
                          <Button
                            size="sm"
                            variant="primary"
                            render={
                              <a
                                href={`${BASE_PATH}/api/connections/github/oauth/start?appId=${encodeURIComponent(app.id)}&returnTo=${encodeURIComponent(returnTo)}`}
                              />
                            }
                          >
                            {account
                              ? "Reconnect GitHub"
                              : "Sign in with GitHub"}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant={app.oauthReady ? "ghost" : "default"}
                          onClick={() => void startSignIn(app)}
                        >
                          {app.oauthReady
                            ? "Use device code"
                            : account
                              ? "Sign in again"
                              : "Sign in"}
                        </Button>
                      </>
                    )
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    xstyle={styles.end}
                    onClick={() => remove(app)}
                  >
                    Remove
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div {...stylex.props(styles.add)}>
        <div {...stylex.props(styles.label)}>Add another account</div>
        <Segmented
          label="New GitHub App owner"
          value={owner}
          onValueChange={(value) => {
            if (value === "personal" || value === "organization")
              setOwner(value);
          }}
          fill
        >
          <SegmentedOption
            value="personal"
            className={stylex.props(styles.ownerOption).className}
          >
            Personal account
          </SegmentedOption>
          <SegmentedOption
            value="organization"
            className={stylex.props(styles.ownerOption).className}
          >
            Organization
          </SegmentedOption>
        </Segmented>
        {owner === "organization" && (
          <Input
            value={organization}
            onChange={(event) => setOrganization(event.target.value)}
            placeholder="my-organization"
            aria-label="Organization ID"

            disabled={starting}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
          />
        )}
        <div {...stylex.props(styles.actions)}>
          <Button
            size="sm"
            variant="primary"
            disabled={
              starting || (owner === "organization" && !organization.trim())
            }
            onClick={() => void addAccount()}
          >
            Add GitHub account
          </Button>
          {data.apps.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => void load(true)}>
              Refresh
            </Button>
          )}
        </div>
        <p {...stylex.props(styles.hint)}>
          For a personal account, sign in to GitHub as that account first.
        </p>
      </div>
      {error && (
        <InlineAlert onDismiss={() => setError(null)}>{error}</InlineAlert>
      )}
      {confirmElement}
    </section>
  );
}
