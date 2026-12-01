import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  configurePublicIngressCloudflare,
  fetchPublicIngress,
  installPublicIngressCaddy,
  savePrivateAppDomain,
  setupPrivateAppDomain,
  testPrivateAppDomain,
  testPublicIngress,
  type IngressExposure,
  type PublicIngressSettings,
} from "../../lib/api";
import { errorMessage } from "../../lib/error-message";
import {
  configuredAppDomain,
  configuredIngressDrafts,
  customCaddyConfig,
  customDnsRecords,
  ingressHealthDot,
  ingressHealthLabel,
  ingressHostname,
  privateAppCaddyConfig,
  privateAppDnsRecord,
} from "../../lib/ingress-ui";
import { useIsPhone } from "../../hooks/useIsPhone";
import {
  useSetupStatus,
  type SetupController,
} from "../../hooks/useSetupStatus";
import { Button } from "../../ui/button";
import { CopyCheck, useCopy } from "../../ui/copy";
import { Input } from "../../ui/input";
import { Segmented, SegmentedOption } from "../../ui/segmented";
import {
  SettingCard,
  SettingCardSkeleton,
  SettingRow,
  SettingRowControl,
  SettingRowDescription,
  SettingRowText,
  SettingRowTitle,
  SettingsField,
  SettingsForm,
  SettingsFormActions,
  SettingsHeader,
  SettingsHint,
  SettingsPanel,
  StatusChip,
} from "../../ui/settings";
import { ResponsiveDialog } from "../../ui/sheet";
import { InlineAlert, LoadingState } from "../../ui/state";
import { toast } from "../../ui/toast";
import { BrandMark } from "../BrandTile";
import { IconCopy, IconGlobe, IconServer, IconX } from "../icons";
import { SetupRestart } from "../SetupRestart";
import * as stylex from "@stylexjs/stylex";
import {
  color,
  controlHeight,
  corner,
  font,
  geometry,
  layer,
  leading,
  media,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { settingsMedia, settingsSize } from "../../lib/settings.stylex";
import { sx } from "../../ui/sx";

const EMPTY_DRAFTS: Record<IngressExposure, string> = {
  cloudflare: "",
  custom: "",
};

function CodeBlock({ children }: { children: string }) {
  const { copied, copy } = useCopy();
  return (
    <div {...stylex.props(styles.copyField)}>
      <code {...stylex.props(styles.copyValue)}>{children}</code>
      <Button
        variant="ghost"
        size="sm"
        aria-label={copied ? "Copied" : "Copy command"}
        icon={
          <CopyCheck copied={copied} size={15} idle={<IconCopy size={20} />} />
        }
        xstyle={styles.noShrink}
        onClick={() => copy(children, { toast: "Copied" })}
      />
    </div>
  );
}

/** A generated config file shown like a chat code fence, with its copy
 *  control fixed in the top-right corner. */
function ConfigCodeBlock({ code }: { code: string }) {
  const { copied, copy } = useCopy();
  return (
    <div {...stylex.props(styles.codeWell)}>
      {/* Pinned to the corner: a Button only takes layout through xstyle. */}
      <span {...stylex.props(styles.codeCopy)}>
        <Button
          variant="ghost"
          size="sm"
          aria-label={copied ? "Copied" : "Copy configuration"}
          icon={
            <CopyCheck
              copied={copied}
              size={15}
              idle={<IconCopy size={20} />}
            />
          }
          onClick={() => copy(code, { toast: "Copied" })}
        />
      </span>
      <pre {...stylex.props(styles.codeText)}>{code}</pre>
    </div>
  );
}

function SetupSteps({ children }: { children: React.ReactNode }) {
  return <ol {...stylex.props(styles.steps)}>{children}</ol>;
}

function SetupStep({
  number,
  title,
  children,
  controls,
}: {
  number: number;
  title: string;
  children?: React.ReactNode;
  controls?: React.ReactNode;
}) {
  return (
    <li {...stylex.props(styles.step)}>
      <span {...stylex.props(styles.stepNumber)}>{number}</span>
      <div
        {...stylex.props(
          styles.stepBody,
          !!controls && styles.stepWithControls,
        )}
      >
        <div {...stylex.props(styles.stepText)}>
          <div {...stylex.props(styles.strong)}>{title}</div>
          {children && (
            <div {...stylex.props(styles.stepContent)}>{children}</div>
          )}
        </div>
        {controls && (
          <div {...stylex.props(styles.stepControls)}>{controls}</div>
        )}
      </div>
    </li>
  );
}

function IngressWaitingState({
  method,
  health,
}: {
  method: IngressExposure;
  health: PublicIngressSettings["health"];
}) {
  if (health !== "starting" && health !== "waiting_dns") return null;
  const message =
    method === "cloudflare"
      ? "Waiting for Cloudflare to connect the public route."
      : health === "waiting_dns"
        ? "Waiting for DNS to point to this server."
        : "Waiting for Caddy to finish HTTPS setup.";
  return (
    <LoadingState placement="card">
      {message} This page checks automatically.
    </LoadingState>
  );
}

function PrivateAppSetup({
  settings,
  domain,
  onboarding,
  email,
  apiToken,
  provider,
  teamId,
  busy,
  action,
  onDomainChange,
  onEmailChange,
  onTokenChange,
  onProviderChange,
  onTeamIdChange,
  onSetup,
  onVerify,
  onSaveManual,
}: {
  settings: PublicIngressSettings;
  domain: string;
  onboarding: boolean;
  email: string;
  apiToken: string;
  provider: "cloudflare" | "vercel";
  teamId: string;
  busy: boolean;
  action: "setup" | "verify" | "save" | null;
  onDomainChange: (value: string) => void;
  onEmailChange: (value: string) => void;
  onTokenChange: (value: string) => void;
  onProviderChange: (value: "cloudflare" | "vercel") => void;
  onTeamIdChange: (value: string) => void;
  onSetup: () => void;
  onVerify: () => void;
  onSaveManual: () => void;
}) {
  const savedDomain = configuredAppDomain(settings);
  const dnsRecord = privateAppDnsRecord(settings, domain);
  const dirty = domain.trim() !== savedDomain;
  const managedCredential =
    settings.app.domain.credentialConfigured &&
    domain.trim() === savedDomain &&
    settings.app.domain.dnsProvider === provider;
  const managedInputMissing =
    !domain.trim() ||
    (!managedCredential && (!email.trim() || !apiToken.trim()));
  const status = settings.app.domain.health;
  return (
    <>
      {!onboarding && savedDomain && (
        <SettingCard {...stylex.props(styles.ingressCard)}>
          <SettingRow>
            <SettingRowText>
              <SettingRowTitle>Current address</SettingRowTitle>
              <div {...sx([styles.address], "selectable")}>
                {settings.app.publicBaseUrl}
              </div>
            </SettingRowText>
          </SettingRow>
          {settings.app.domain.certificateExpiresAt && (
            <SettingRow>
              <SettingRowText>
                <SettingRowTitle>Certificate</SettingRowTitle>
                <SettingRowDescription>
                  Valid until{" "}
                  {new Date(
                    settings.app.domain.certificateExpiresAt,
                  ).toLocaleDateString()}
                  {settings.app.domain.credentialConfigured
                    ? ". Renewal is automatic."
                    : ". Managed outside Open Session."}
                </SettingRowDescription>
              </SettingRowText>
            </SettingRow>
          )}
        </SettingCard>
      )}
      <SettingsForm
        {...stylex.props(
          styles.ingressCard,
          onboarding ? styles.formFlush : styles.formSpaced,
        )}
      >
        {status === "ready" && !settings.app.domain.credentialConfigured && (
          <SettingsHint {...stylex.props(styles.flush)}>
            This address is already working. Its certificate is managed outside
            Open Session.
          </SettingsHint>
        )}
        <SetupSteps>
          <SetupStep
            number={1}
            title="Choose the app domain"
            controls={
              <SettingsField {...stylex.props(styles.fieldFlush)}>
                Domain
                <Input
                  value={domain}
                  placeholder="os.example.com"
                  disabled={busy}
                  autoCapitalize="none"
                  spellCheck={false}
                  onChange={(event) => onDomainChange(event.target.value)}
                />
              </SettingsField>
            }
          >
            <p {...stylex.props(styles.flush)}>
              Keep it different from the public callback domain.
            </p>
          </SetupStep>
          <SetupStep
            number={2}
            title="Authorize the DNS provider"
            controls={
              <>
                <div {...stylex.props(styles.modeField)}>
                  <div {...stylex.props(styles.fieldLabel)}>DNS provider</div>
                  <Segmented
                    label="Private domain DNS provider"
                    value={provider}
                    onValueChange={(value) => {
                      if (value === "cloudflare" || value === "vercel") {
                        onProviderChange(value);
                      }
                    }}
                    {...stylex.props(styles.modeSwitch)}
                  >
                    <SegmentedOption
                      value="cloudflare"
                      disabled={busy}
                      {...stylex.props(styles.modeOption)}
                    >
                      <BrandMark
                        name="cloudflare"
                        size={16}
                        {...stylex.props(styles.noShrink)}
                      />
                      Cloudflare
                    </SegmentedOption>
                    <SegmentedOption
                      value="vercel"
                      disabled={busy}
                      {...stylex.props(styles.modeOption)}
                    >
                      <BrandMark
                        name="vercel"
                        size={15}
                        {...stylex.props(styles.noShrink)}
                      />
                      Vercel
                    </SegmentedOption>
                  </Segmented>
                </div>
                <SettingsField {...stylex.props(styles.fieldFlush)}>
                  Certificate email
                  <Input
                    type="email"
                    value={email}
                    placeholder={
                      managedCredential &&
                      settings.app.domain.certificateEmailConfigured
                        ? "Leave blank to keep the saved email"
                        : "you@example.com"
                    }
                    disabled={busy}
                    autoCapitalize="none"
                    spellCheck={false}
                    onChange={(event) => onEmailChange(event.target.value)}
                  />
                </SettingsField>
                <SettingsField {...stylex.props(styles.fieldFlush)}>
                  {provider === "cloudflare" ? "Cloudflare" : "Vercel"} API
                  token
                  <Input
                    type="password"
                    value={apiToken}
                    placeholder={
                      managedCredential
                        ? "Leave blank to keep the saved token"
                        : "Paste the scoped token"
                    }
                    disabled={busy}
                    autoComplete="off"
                    onChange={(event) => onTokenChange(event.target.value)}
                  />
                </SettingsField>
                {provider === "vercel" && (
                  <SettingsField {...stylex.props(styles.fieldFlush)}>
                    Team ID{" "}
                    <span {...stylex.props(styles.optional)}>Optional</span>
                    <Input
                      value={teamId}
                      placeholder="team_…"
                      disabled={busy}
                      autoCapitalize="none"
                      spellCheck={false}
                      onChange={(event) => onTeamIdChange(event.target.value)}
                    />
                  </SettingsField>
                )}
              </>
            }
          >
            <p {...stylex.props(styles.flush)}>
              {provider === "cloudflare" ? (
                <>
                  Create a token with{" "}
                  <strong {...stylex.props(styles.strong)}>
                    Zone:DNS Edit
                  </strong>{" "}
                  and{" "}
                  <strong {...stylex.props(styles.strong)}>
                    Zone:Zone Read
                  </strong>{" "}
                  for this zone.
                </>
              ) : (
                <>
                  Create a Vercel token with access to the team that owns this
                  domain.
                </>
              )}{" "}
              Open Session protects it with server file permissions and never
              returns it to the browser.
            </p>
            <a
              {...stylex.props(styles.link)}
              href={
                provider === "cloudflare"
                  ? "https://dash.cloudflare.com/profile/api-tokens"
                  : "https://vercel.com/account/settings/tokens"
              }
              target="_blank"
              rel="noreferrer"
            >
              Create {provider === "cloudflare" ? "Cloudflare" : "Vercel"} token
            </a>
          </SetupStep>
          <SetupStep number={3} title="Set up and verify">
            <p {...stylex.props(styles.flush)}>
              Open Session creates the DNS-only A record, requests a Let’s
              Encrypt certificate with DNS-01, configures Caddy, and checks the
              private address. It checks renewal daily.
            </p>
            {(!settings.custom.caddyInstalled ||
              !settings.app.domain.legoInstalled) && (
              <>
                <InlineAlert>
                  Install Caddy and the certificate helper first, then reload
                  this page.
                </InlineAlert>
                <CodeBlock>
                  {
                    "curl -fsSL https://raw.githubusercontent.com/tellahq/opensession/main/install.sh | bash -s -- --caddy --no-onboard"
                  }
                </CodeBlock>
              </>
            )}
          </SetupStep>
        </SetupSteps>
        {status === "waiting_dns" && (
          <InlineAlert>
            DNS has not reached this server yet. Wait a moment, then verify
            again.
          </InlineAlert>
        )}
        {status === "unreachable" &&
          ingressHostname(domain) === ingressHostname(savedDomain) && (
            <InlineAlert>
              DNS points to this server, but the HTTPS app is not reachable.
              Verify Caddy and the certificate, then try again.
            </InlineAlert>
          )}
        <SettingsFormActions {...stylex.props(styles.stickyActions)}>
          <Button
            variant="soft"
            disabled={busy || !savedDomain}
            xstyle={styles.actionPhoneFull}
            onClick={onVerify}
          >
            {action === "verify" ? "Checking…" : "Verify address"}
          </Button>
          <Button
            variant="primary"
            disabled={
              busy ||
              managedInputMissing ||
              !dnsRecord ||
              !settings.custom.caddyInstalled ||
              !settings.app.domain.legoInstalled
            }
            xstyle={styles.actionPhoneFull}
            onClick={onSetup}
          >
            {action === "setup"
              ? "Setting up…"
              : managedCredential
                ? "Update setup"
                : "Set up private domain"}
          </Button>
        </SettingsFormActions>
        <details {...stylex.props(styles.details)}>
          <summary {...stylex.props(styles.summary)}>
            Use an externally managed certificate
          </summary>
          <div {...stylex.props(styles.detailsBody)}>
            <SetupSteps>
              <SetupStep number={1} title="Choose the app domain">
                <SettingsField {...stylex.props(styles.fieldFlush)}>
                  Domain
                  <Input
                    value={domain}
                    placeholder="os.example.com"
                    disabled={busy}
                    autoCapitalize="none"
                    spellCheck={false}
                    onChange={(event) => onDomainChange(event.target.value)}
                  />
                </SettingsField>
              </SetupStep>
              <SetupStep number={2} title="Point DNS to Tailscale">
                <p {...stylex.props(styles.flush)}>
                  Add this DNS-only record at your provider. Only devices on
                  your tailnet can connect.
                </p>
                {dnsRecord ? (
                  <CodeBlock>{dnsRecord}</CodeBlock>
                ) : (
                  <InlineAlert>
                    Connect this server to Tailscale first, then reload this
                    page.
                  </InlineAlert>
                )}
              </SetupStep>
              <SetupStep number={3} title="Install existing TLS files">
                <p {...stylex.props(styles.flush)}>
                  Only use this path when your infrastructure already issues and
                  renews the certificate.
                </p>
                <CodeBlock>{`/etc/opensession/tls/${ingressHostname(domain, "os.example.com")}.crt`}</CodeBlock>
                <CodeBlock>{`/etc/opensession/tls/${ingressHostname(domain, "os.example.com")}.key`}</CodeBlock>
              </SetupStep>
              <SetupStep number={4} title="Configure Caddy">
                <p {...stylex.props(styles.flush)}>
                  Bind Caddy only to the Tailscale address and forward the app
                  to loopback.
                </p>
              </SetupStep>
            </SetupSteps>
            <details {...stylex.props(styles.detailsQuiet)}>
              <summary {...stylex.props(styles.summary)}>
                Generated Caddy configuration
              </summary>
              <div {...stylex.props(styles.detailsContent)}>
                <ConfigCodeBlock
                  code={privateAppCaddyConfig(settings, domain)}
                />
              </div>
            </details>
            <div {...stylex.props(styles.caddy)}>
              <div {...stylex.props(styles.fieldLabel)}>Apply Caddy</div>
              <CodeBlock>
                sudo caddy validate --config /etc/caddy/Caddyfile
              </CodeBlock>
              <CodeBlock>sudo systemctl reload caddy</CodeBlock>
            </div>
            <SettingsFormActions>
              <Button
                variant="primary"
                disabled={
                  busy ||
                  !dirty ||
                  !domain.trim() ||
                  !dnsRecord ||
                  !settings.custom.caddyInstalled
                }
                xstyle={styles.actionPhoneFull}
                onClick={onSaveManual}
              >
                {action === "save" ? "Saving…" : "Save app domain"}
              </Button>
            </SettingsFormActions>
            <SettingsHint>
              Only use this when existing infrastructure already issues and
              renews the certificate.
            </SettingsHint>
          </div>
        </details>
      </SettingsForm>
    </>
  );
}

export function IngressPanel({
  onboarding = false,
  embedded = false,
  initialUrls,
  onChanged,
  onStatusChange,
  setup: parentSetup,
}: {
  onboarding?: boolean;
  embedded?: boolean;
  initialUrls?: { app: string; callback: string };
  onChanged?: () => void | Promise<void>;
  onStatusChange?: (settings: PublicIngressSettings) => void;
  setup?: SetupController;
} = {}) {
  const localSetup = useSetupStatus();
  const setup = parentSetup || localSetup;
  const isPhone = useIsPhone();
  const [settings, setSettings] = useState<PublicIngressSettings | null>(null);
  const [surface, setSurface] = useState<"domain" | "callbacks" | null>(null);
  const [method, setMethod] = useState<IngressExposure>("custom");
  const [appDomain, setAppDomain] = useState("");
  const [certificateEmail, setCertificateEmail] = useState("");
  const [privateApiToken, setPrivateApiToken] = useState("");
  const [privateProvider, setPrivateProvider] = useState<
    "cloudflare" | "vercel"
  >("cloudflare");
  const [vercelTeamId, setVercelTeamId] = useState("");
  const [privateAction, setPrivateAction] = useState<
    "setup" | "verify" | "save" | null
  >(null);
  const [drafts, setDrafts] =
    useState<Record<IngressExposure, string>>(EMPTY_DRAFTS);
  const [tunnelId, setTunnelId] = useState("");
  const [tunnelToken, setTunnelToken] = useState("");
  const [publicAddress, setPublicAddress] = useState("");
  const [busy, setBusy] = useState<"app" | "apply" | "test" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loaded = useRef(false);
  const customDraftTouched = useRef(false);
  const url = drafts[method];

  function apply(next: PublicIngressSettings, selectConfigured = true) {
    setSettings(next);
    onStatusChange?.(next);
    if (!loaded.current) {
      setAppDomain(configuredAppDomain(next));
      setPrivateProvider(next.app.domain.dnsProvider || "cloudflare");
      setDrafts(configuredIngressDrafts(next));
      setPublicAddress(next.server.ipv4[0] || next.server.ipv6[0] || "");
      loaded.current = true;
    } else {
      const saved = configuredIngressDrafts(next);
      setDrafts((current) => {
        const updated = { ...current };
        if (next.exposure) updated[next.exposure] = saved[next.exposure];
        if (configuredAppDomain(next) && next.exposure !== "cloudflare") {
          updated.cloudflare = saved.cloudflare;
        }
        if (!customDraftTouched.current) updated.custom = saved.custom;
        return updated;
      });
    }
    if (selectConfigured) {
      setMethod(next.exposure || "custom");
      setTunnelId(next.cloudflare.tunnelId);
      setTunnelToken("");
    }
  }

  const applyFromEffect = useEffectEvent(apply);

  useEffect(() => {
    void fetchPublicIngress()
      .then((next) => applyFromEffect(next))
      .catch((cause: unknown) => {
        setError(errorMessage(cause, "Couldn’t load public ingress"));
      });
  }, []);

  // Ingress setup can complete before public DNS or an edge route converges.
  // Keep pending and transiently unreachable states current without requiring
  // a repeated manual probe.
  useEffect(() => {
    const publicPending =
      settings?.health === "starting" ||
      settings?.health === "waiting_dns" ||
      settings?.health === "unreachable";
    const appPending =
      settings?.app.domain.health === "waiting_dns" ||
      settings?.app.domain.health === "unreachable";
    if (!publicPending && !appPending) return;
    const timer = window.setInterval(() => {
      void fetchPublicIngress()
        .then((next) => applyFromEffect(next, false))
        .catch(() => {
          // The last ingress settings remain valid and visible, so this
          // background convergence poll is best-effort.
        });
    }, 5_000);
    return () => window.clearInterval(timer);
  }, [settings?.health, settings?.app.domain.health]);

  async function run(
    kind: "apply" | "test",
    work: () => Promise<PublicIngressSettings>,
    message: (next: PublicIngressSettings) => string,
  ) {
    if (busy) return;
    setBusy(kind);
    setError(null);
    await work()
      .then((next) => {
        apply(next);
        toast(message(next), {
          variant: "success",
        });
        if (next.githubWebhook?.updated) {
          toast("GitHub callbacks connected", { variant: "success" });
        } else if (next.githubWebhook?.error) {
          toast(
            "Public callbacks are ready, but the GitHub webhook needs attention.",
          );
        }
        void onChanged?.();
      })
      .catch((cause: unknown) => {
        setError(errorMessage(cause, "Public callbacks could not be updated"));
      })
      .finally(() => setBusy(null));
  }

  async function runPrivateApp(
    action: "setup" | "save",
    work: () => Promise<PublicIngressSettings & { restartRequired: boolean }>,
    message: (next: PublicIngressSettings) => string,
  ) {
    if (busy || !settings) return;
    setBusy("app");
    setPrivateAction(action);
    setError(null);
    await work()
      .then((next) => {
        apply(next);
        setPrivateApiToken("");
        if (next.restartRequired) setup.requireRestart();
        const notice = message(next);
        toast(notice, {
          variant: next.app.domain.health === "ready" ? "success" : "default",
        });
        void onChanged?.();
      })
      .catch((cause: unknown) => {
        setError(
          errorMessage(cause, "Private app domain could not be updated"),
        );
      })
      .finally(() => {
        setBusy(null);
        setPrivateAction(null);
      });
  }

  async function verifyAppDomain() {
    if (busy || !settings) return;
    setBusy("app");
    setPrivateAction("verify");
    setError(null);
    await testPrivateAppDomain()
      .then((domain) => {
        setSettings((current) =>
          current ? { ...current, app: { ...current.app, domain } } : current,
        );
        toast(
          domain.health === "ready"
            ? "Private address is reachable"
            : "Private address is not ready yet",
          { variant: domain.health === "ready" ? "success" : "default" },
        );
      })
      .catch((cause: unknown) =>
        setError(
          errorMessage(cause, "Private app domain could not be verified"),
        ),
      )
      .finally(() => {
        setBusy(null);
        setPrivateAction(null);
      });
  }

  async function applyMethod() {
    if (method === "custom") {
      await run(
        "apply",
        () => installPublicIngressCaddy(url, publicAddress.trim() || undefined),
        (next) =>
          next.health === "ready"
            ? "Public callbacks are ready"
            : "Caddy configured. Waiting for DNS",
      );
      return;
    }
    await run(
      "apply",
      () => {
        const input: Parameters<typeof configurePublicIngressCloudflare>[0] = {
          publicBaseUrl: url,
          tunnelId,
        };
        if (tunnelToken) input.token = tunnelToken;
        return configurePublicIngressCloudflare(input);
      },
      () => "Cloudflare Tunnel started",
    );
  }

  const records = settings
    ? customDnsRecords(settings, drafts.custom, publicAddress)
    : [];
  const missingTool =
    settings &&
    ((method === "cloudflare" && !settings.cloudflare.installed) ||
      (method === "custom" && !settings.custom.caddyInstalled));
  const invalidInput =
    !url.trim() ||
    (method === "custom" && records.length === 0) ||
    (method === "cloudflare" &&
      (!tunnelId.trim() ||
        (!tunnelToken.trim() && !settings?.cloudflare.tokenConfigured)));
  const selectedHealth =
    settings?.exposure === method ? settings.health : "not_configured";
  const privateDomain = settings ? configuredAppDomain(settings) : "";
  const domainUrl = settings?.app.publicBaseUrl || initialUrls?.app || "";
  const callbackUrl = settings?.publicBaseUrl || initialUrls?.callback || "";
  const pendingStatus = error
    ? { label: "Unavailable", dot: "var(--red)" }
    : { label: "Checking", dot: "var(--text-faint)" };
  // Unset rows show only their Set up button, no status.
  const domainSet = settings?.app.domain.health !== "not_configured";
  const callbackSet = settings?.health !== "not_configured";
  const domainStatus = settings
    ? {
        label: ingressHealthLabel(settings.app.domain.health),
        dot: ingressHealthDot(settings.app.domain.health),
      }
    : pendingStatus;
  const callbackStatus = settings
    ? {
        label: ingressHealthLabel(settings.health),
        dot: ingressHealthDot(settings.health),
      }
    : pendingStatus;

  return (
    <SettingsPanel
      {...stylex.props(onboarding ? styles.onboardingPanel : styles.panel)}
    >
      {!onboarding && !embedded && <SettingsHeader title="Domains" />}

      {error && !surface && (
        <InlineAlert onDismiss={() => setError(null)}>{error}</InlineAlert>
      )}
      {!settings && !initialUrls ? (
        <SettingCardSkeleton rows={3} label="Loading public ingress" />
      ) : (
        <>
          <SettingCard aria-busy={!settings}>
            <SettingRow>
              <SettingRowText>
                <SettingRowTitle>Domain</SettingRowTitle>
                <SettingRowDescription {...sx([styles.mono], "selectable")}>
                  {domainUrl || "None"}
                </SettingRowDescription>
              </SettingRowText>
              <SettingRowControl {...stylex.props(styles.rowActions)}>
                {domainSet && <StatusChip {...domainStatus} />}
                <Button
                  size="sm"
                  disabled={!settings}
                  onClick={() => setSurface("domain")}
                >
                  {domainSet ? "Configure" : "Set up"}
                </Button>
              </SettingRowControl>
            </SettingRow>
            <SettingRow>
              <SettingRowText>
                <SettingRowTitle>Public callback</SettingRowTitle>
                <SettingRowDescription {...sx([styles.mono], "selectable")}>
                  {callbackUrl || "None"}
                </SettingRowDescription>
              </SettingRowText>
              <SettingRowControl {...stylex.props(styles.rowActions)}>
                {callbackSet && <StatusChip {...callbackStatus} />}
                <Button
                  size="sm"
                  disabled={!settings}
                  onClick={() => setSurface("callbacks")}
                >
                  {callbackSet ? "Configure" : "Set up"}
                </Button>
              </SettingRowControl>
            </SettingRow>
          </SettingCard>

          {settings && (
            <ResponsiveDialog
              open={surface !== null}
              onClose={() => setSurface(null)}
              phone={isPhone}
              label={
                surface === "domain"
                  ? "Configure domain"
                  : "Configure public callback"
              }
              modalClassName={stylex.props(styles.wizardDialog).className}
              sheetClassName={stylex.props(styles.wizardSheet).className}
            >
              {(dismiss) => (
                <>
                  <header {...stylex.props(styles.wizardHeader)}>
                    <div {...stylex.props(styles.wizardTitleBox)}>
                      <h2 {...stylex.props(styles.wizardTitle)}>
                        {surface === "domain"
                          ? "Configure domain"
                          : "Configure public callback"}
                      </h2>
                      <p {...stylex.props(styles.wizardCopy)}>
                        {surface === "domain"
                          ? "Give your team a memorable private address."
                          : "Connect the public endpoint used by webhooks and remote services."}
                      </p>
                    </div>
                    <Button
                      variant="quiet"
                      aria-label="Close"
                      icon={<IconX size={20} />}
                      onClick={dismiss}
                    />
                  </header>
                  <div
                    {...stylex.props(
                      styles.wizardBody,
                      surface === "domain" && styles.wizardBodyClearance,
                    )}
                  >
                    {error && (
                      <InlineAlert onDismiss={() => setError(null)}>
                        {error}
                      </InlineAlert>
                    )}
                    {surface === "domain" ? (
                      <PrivateAppSetup
                        settings={settings}
                        domain={appDomain}
                        onboarding={onboarding}
                        email={certificateEmail}
                        apiToken={privateApiToken}
                        provider={privateProvider}
                        teamId={vercelTeamId}
                        busy={busy === "app"}
                        action={privateAction}
                        onDomainChange={(value) => {
                          setAppDomain(value);
                          setError(null);
                        }}
                        onEmailChange={setCertificateEmail}
                        onTokenChange={setPrivateApiToken}
                        onProviderChange={(value) => {
                          setPrivateProvider(value);
                          setPrivateApiToken("");
                        }}
                        onTeamIdChange={setVercelTeamId}
                        onSetup={() =>
                          void runPrivateApp(
                            "setup",
                            () => {
                              const input: Parameters<
                                typeof setupPrivateAppDomain
                              >[0] = {
                                domain: appDomain,
                                provider: privateProvider,
                              };
                              if (certificateEmail)
                                input.email = certificateEmail;
                              if (privateApiToken)
                                input.apiToken = privateApiToken;
                              if (
                                privateProvider === "vercel" &&
                                vercelTeamId
                              ) {
                                input.teamId = vercelTeamId;
                              }
                              return setupPrivateAppDomain(input);
                            },
                            (next) =>
                              next.app.domain.health === "ready"
                                ? "Private app domain is ready"
                                : "Private app domain configured. Verification is still pending",
                          )
                        }
                        onVerify={() => void verifyAppDomain()}
                        onSaveManual={() =>
                          void runPrivateApp(
                            "save",
                            () => savePrivateAppDomain(appDomain),
                            () => "Private app domain saved",
                          )
                        }
                      />
                    ) : (
                      <div {...stylex.props(styles.surfaces)}>
                        <SettingsForm {...stylex.props(styles.surfaceRow)}>
                          <div {...sx(styles.surfaceTitle, "settings-title")}>
                            Connection method
                          </div>
                          <Segmented
                            label="Public callback method"
                            value={method}
                            onValueChange={(next) => {
                              if (next === "custom" || next === "cloudflare") {
                                setMethod(next);
                              }
                            }}
                            {...stylex.props(styles.surfaceMode)}
                          >
                            <SegmentedOption
                              value="custom"
                              disabled={!!busy}
                              {...stylex.props(styles.surfaceModeOption)}
                            >
                              <IconServer size={20} /> Caddy
                            </SegmentedOption>
                            <SegmentedOption
                              value="cloudflare"
                              disabled={!!busy}
                              {...stylex.props(styles.surfaceModeOption)}
                            >
                              <IconGlobe size={20} /> Cloudflare
                            </SegmentedOption>
                          </Segmented>
                        </SettingsForm>

                        <SettingsForm {...stylex.props(styles.surfaceCard)}>
                          <div {...stylex.props(styles.surfaceHead)}>
                            <div {...sx(styles.surfaceName, "settings-title")}>
                              {method === "custom" ? "Caddy" : "Cloudflare"}
                            </div>
                            <div {...stylex.props(styles.noShrink)}>
                              <StatusChip
                                label={
                                  busy === "apply"
                                    ? "Setting up"
                                    : ingressHealthLabel(selectedHealth)
                                }
                                dot={
                                  busy === "apply"
                                    ? "var(--yellow)"
                                    : ingressHealthDot(selectedHealth)
                                }
                              />
                            </div>
                          </div>
                          <div {...stylex.props(styles.surfaceFields)}>
                            {method === "cloudflare" && (
                              <>
                                {!settings.cloudflare.installed && (
                                  <InlineAlert>
                                    Install cloudflared first, then reload this
                                    page.
                                    <div
                                      {...stylex.props(styles.detailsContent)}
                                    >
                                      <CodeBlock>
                                        {
                                          "curl -fsSL https://raw.githubusercontent.com/tellahq/opensession/main/install.sh | bash -s -- --cloudflare --no-onboard"
                                        }
                                      </CodeBlock>
                                    </div>
                                  </InlineAlert>
                                )}
                                <SetupSteps>
                                  <SetupStep
                                    number={1}
                                    title="Create a remotely managed tunnel"
                                  >
                                    <p {...stylex.props(styles.flush)}>
                                      In Cloudflare Zero Trust, open{" "}
                                      <strong {...stylex.props(styles.strong)}>
                                        Networks → Connectors → Cloudflare
                                        Tunnels
                                      </strong>{" "}
                                      and create a Cloudflared tunnel.
                                    </p>
                                    <a
                                      {...stylex.props(styles.link)}
                                      href="https://one.dash.cloudflare.com/"
                                      target="_blank"
                                      rel="noreferrer"
                                    >
                                      Open Cloudflare Zero Trust
                                    </a>
                                    <p {...stylex.props(styles.flush)}>
                                      Use the dashboard rather than{" "}
                                      <code>cloudflared tunnel create</code>.
                                      Connector tokens require a remotely
                                      managed tunnel.
                                    </p>
                                  </SetupStep>
                                  <SetupStep
                                    number={2}
                                    title="Add the callback route"
                                  >
                                    <SettingsField
                                      {...stylex.props(styles.fieldFlush)}
                                    >
                                      Public URL
                                      <Input
                                        key={method}
                                        type="url"
                                        value={url}
                                        placeholder="https://ingress.example.com"
                                        disabled={!!busy}
                                        onChange={(event) =>
                                          setDrafts((current) => ({
                                            ...current,
                                            cloudflare: event.target.value,
                                          }))
                                        }
                                      />
                                    </SettingsField>
                                    {privateDomain && (
                                      <p {...stylex.props(styles.flush)}>
                                        Use a hostname separate from the private
                                        app address. Cloudflare’s free
                                        certificate covers only one level below
                                        your domain, so a name like{" "}
                                        <strong
                                          {...stylex.props(styles.strong)}
                                        >
                                          ingress.example.com
                                        </strong>{" "}
                                        works where{" "}
                                        <strong
                                          {...stylex.props(styles.strong)}
                                        >
                                          ingress.os.example.com
                                        </strong>{" "}
                                        does not.
                                      </p>
                                    )}
                                    <p {...stylex.props(styles.flush)}>
                                      Under{" "}
                                      <strong {...stylex.props(styles.strong)}>
                                        Published application routes
                                      </strong>
                                      , add{" "}
                                      <strong {...stylex.props(styles.strong)}>
                                        {ingressHostname(url)}
                                      </strong>{" "}
                                      and point its HTTP service to:
                                    </p>
                                    <CodeBlock>
                                      {settings.cloudflare.connectorTarget}
                                    </CodeBlock>
                                    <p {...stylex.props(styles.flush)}>
                                      Cloudflare creates the DNS route. Never
                                      point this public hostname at the private
                                      app port.
                                    </p>
                                  </SetupStep>
                                  <SetupStep
                                    number={3}
                                    title="Connect this server"
                                  >
                                    <p {...stylex.props(styles.flush)}>
                                      Copy the tunnel ID and connector token
                                      from that same tunnel. Open Session
                                      protects the token on this server and
                                      starts cloudflared for you.
                                    </p>
                                    <SettingsField
                                      {...stylex.props(styles.fieldFlush)}
                                    >
                                      Tunnel ID
                                      <Input
                                        value={tunnelId}
                                        placeholder="00000000-0000-0000-0000-000000000000"
                                        disabled={!!busy}
                                        {...stylex.props(styles.monoInput)}
                                        onChange={(event) =>
                                          setTunnelId(event.target.value)
                                        }
                                      />
                                    </SettingsField>
                                    <SettingsField
                                      {...stylex.props(styles.fieldFlush)}
                                    >
                                      Tunnel token
                                      <Input
                                        type="password"
                                        value={tunnelToken}
                                        disabled={!!busy}
                                        autoComplete="off"
                                        placeholder={
                                          settings.cloudflare.tokenConfigured
                                            ? "Leave blank to keep the saved token"
                                            : "Paste the connector token"
                                        }
                                        onChange={(event) =>
                                          setTunnelToken(event.target.value)
                                        }
                                      />
                                    </SettingsField>
                                  </SetupStep>
                                </SetupSteps>
                                {settings.cloudflare.connectorRunning && (
                                  <StatusChip
                                    label="Connector process running"
                                    dot="var(--green)"
                                  />
                                )}
                              </>
                            )}

                            {method === "custom" && (
                              <>
                                <SetupSteps>
                                  <SetupStep
                                    number={1}
                                    title="Choose a separate public domain"
                                    controls={
                                      <SettingsField
                                        {...stylex.props(styles.fieldFlush)}
                                      >
                                        Domain
                                        <Input
                                          key={method}
                                          value={url}
                                          placeholder="ingress.example.com"
                                          disabled={!!busy}
                                          autoCapitalize="none"
                                          spellCheck={false}
                                          onChange={(event) => {
                                            customDraftTouched.current = true;
                                            setDrafts((current) => ({
                                              ...current,
                                              custom: event.target.value,
                                            }));
                                          }}
                                        />
                                      </SettingsField>
                                    }
                                  >
                                    <p {...stylex.props(styles.flush)}>
                                      Do not use the private app hostname. HTTPS
                                      is added automatically.
                                    </p>
                                  </SetupStep>
                                  <SetupStep
                                    number={2}
                                    title="Open ports 80 and 443"
                                  >
                                    <p {...stylex.props(styles.flush)}>
                                      Allow inbound TCP traffic from the public
                                      internet to ports 80 and 443 in the server
                                      firewall and your cloud security group.
                                      Caddy uses port 80 for certificate
                                      validation and serves HTTPS on port 443.
                                    </p>
                                  </SetupStep>
                                  <SetupStep
                                    number={3}
                                    title="Add DNS records at your provider"
                                    controls={
                                      <>
                                        <SettingsField
                                          {...stylex.props(styles.fieldFlush)}
                                        >
                                          Public IPv4 or IPv6 address
                                          <Input
                                            value={publicAddress}
                                            placeholder="203.0.113.10"
                                            disabled={!!busy}
                                            autoCapitalize="none"
                                            spellCheck={false}
                                            onChange={(event) => {
                                              setPublicAddress(
                                                event.target.value,
                                              );
                                              setError(null);
                                            }}
                                          />
                                        </SettingsField>
                                        {records.length ? (
                                          records.map((record) => (
                                            <CodeBlock key={record}>
                                              {record}
                                            </CodeBlock>
                                          ))
                                        ) : (
                                          <InlineAlert>
                                            Enter this server’s public address
                                            to generate the DNS record.
                                          </InlineAlert>
                                        )}
                                      </>
                                    }
                                  >
                                    <p {...stylex.props(styles.flush)}>
                                      Point the domain to this server’s public
                                      IP address, not its private or Tailscale
                                      address.
                                    </p>
                                  </SetupStep>
                                  <SetupStep number={4} title="Configure Caddy">
                                    <p {...stylex.props(styles.flush)}>
                                      Open Session adds this dedicated site to
                                      /etc/caddy/Caddyfile, binds it to the
                                      public-facing network interface, and
                                      reloads Caddy. If DNS is still
                                      propagating, the status stays at Waiting
                                      for DNS and checks again automatically.
                                    </p>
                                    {!settings.custom.caddyInstalled && (
                                      <CodeBlock>
                                        {
                                          "curl -fsSL https://raw.githubusercontent.com/tellahq/opensession/main/install.sh | bash -s -- --caddy --no-onboard"
                                        }
                                      </CodeBlock>
                                    )}
                                  </SetupStep>
                                </SetupSteps>
                                <details {...stylex.props(styles.detailsQuiet)}>
                                  <summary {...stylex.props(styles.summary)}>
                                    Caddy route preview
                                  </summary>
                                  <div {...stylex.props(styles.detailsContent)}>
                                    <ConfigCodeBlock
                                      code={customCaddyConfig(url)}
                                    />
                                  </div>
                                  <p {...stylex.props(styles.detailsNote)}>
                                    Automatic setup also adds the detected local
                                    interface bind.
                                  </p>
                                </details>
                              </>
                            )}
                          </div>

                          {settings.exposure === method && (
                            <IngressWaitingState
                              method={method}
                              health={settings.health}
                            />
                          )}
                          {settings.health === "unreachable" &&
                            settings.exposure === method && (
                              <InlineAlert>
                                {method === "cloudflare" &&
                                settings.cloudflare.connectorRunning ? (
                                  <>
                                    The connector process is running, but
                                    Cloudflare cannot reach Open Session. Verify
                                    that this hostname routes to{" "}
                                    <strong>
                                      {settings.cloudflare.connectorTarget}
                                    </strong>{" "}
                                    and that the tunnel ID and token come from
                                    the same remotely managed tunnel.
                                  </>
                                ) : (
                                  "The public URL is configured but its health check is not reachable. Verify DNS and firewall rules, then check again."
                                )}
                              </InlineAlert>
                            )}

                          <SettingsFormActions
                            {...stylex.props(styles.formActions)}
                          >
                            <Button
                              variant="soft"
                              disabled={
                                !!busy ||
                                settings.exposure !== method ||
                                !settings.publicBaseUrl
                              }
                              xstyle={styles.actionPhoneFull}
                              onClick={() =>
                                void run("test", testPublicIngress, (next) =>
                                  next.health === "ready"
                                    ? "Public callbacks are reachable"
                                    : "Public callbacks are not ready yet",
                                )
                              }
                            >
                              {busy === "test"
                                ? "Checking…"
                                : settings.health === "waiting_dns"
                                  ? "Check again"
                                  : "Test connection"}
                            </Button>
                            <Button
                              variant="primary"
                              disabled={!!busy || !!missingTool || invalidInput}
                              xstyle={styles.actionPhoneFull}
                              onClick={() => void applyMethod()}
                            >
                              {busy === "apply"
                                ? "Setting up…"
                                : method === "custom"
                                  ? settings.exposure === "custom"
                                    ? "Update Caddy"
                                    : "Configure Caddy"
                                  : "Start tunnel"}
                            </Button>
                          </SettingsFormActions>
                          <div {...stylex.props(styles.advanced)}>
                            <div
                              {...sx(styles.advancedTitle, "settings-title")}
                            >
                              Private by default
                            </div>
                            <p {...stylex.props(styles.advancedCopy)}>
                              Unknown methods and paths return 404. This
                              endpoint never serves sessions, APIs, or the app
                              UI.
                            </p>
                          </div>
                        </SettingsForm>
                      </div>
                    )}
                  </div>
                </>
              )}
            </ResponsiveDialog>
          )}
          {!onboarding && !embedded && <SetupRestart setup={setup} />}
        </>
      )}
    </SettingsPanel>
  );
}

const styles = stylex.create({
  wizardDialog: {
    height: settingsSize.wizardHeight,
    // Over the dialog's own size (settingsMedia.over).
    maxHeight: {
      default: null,
      [settingsMedia.over]: settingsSize.wizardMaxHeight,
    },
    width: { default: null, [settingsMedia.over]: settingsSize.wizardWidth },
    maxWidth: { default: null, [settingsMedia.over]: geometry.pageNarrow },
  },
  wizardSheet: { height: geometry.sheetMaxHeight },
  copyField: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s4,
    borderRadius: radius.control,
    backgroundColor: color.page,
    paddingBlock: space.s4,
    paddingRight: space.s4,
    paddingLeft: space.s12,
    ["cornerShape"]: corner.squircle,
  },
  copyValue: {
    minWidth: 0,
    flex: 1,
    overflowX: "auto",
    fontFamily: font.mono,
    fontSize: text.meta,
    fontWeight: weight.regular,
    whiteSpace: "pre-wrap",
    color: color.fg,
    WebkitUserSelect: "all",
    userSelect: "all",
  },
  noShrink: {
    flexShrink: 0,
  },
  codeWell: {
    position: "relative",
    overflow: "hidden",
    borderRadius: radius.xl,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: "var(--code-well-line)",
    backgroundColor: "var(--code-well)",
    paddingBlock: space.s10,
    paddingRight: space.s40,
    paddingLeft: space.s14,
    color: "var(--code-well-ink)",
    ["cornerShape"]: corner.squircle,
  },
  codeCopy: {
    position: "absolute",
    top: space.s4,
    right: space.s4,
    display: "flex",
  },
  codeText: {
    margin: 0,
    overflowX: "auto",
    fontFamily: font.mono,
    fontSize: text.meta,
    fontWeight: weight.regular,
    overflowWrap: "anywhere",
    whiteSpace: "pre-wrap",
  },
  steps: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    margin: 0,
    display: "grid",
    listStyleType: "none",
    padding: 0,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  step: {
    display: "grid",
    gridTemplateColumns: `${space.s24} minmax(0, 1fr)`,
    gap: space.s10,
    paddingBlock: space.s16,
    // The rule between steps (the list's divide-y).
    borderBottomStyle: "solid",
    borderBottomWidth: { default: stroke.hairline, ":last-child": 0 },
    borderColor: color.line,
    paddingTop: {
      default: null,
      ":first-child": 0,
    },
    paddingBottom: {
      default: null,
      ":last-child": 0,
    },
  },
  stepNumber: {
    display: "flex",
    width: space.s24,
    height: space.s24,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    ["cornerShape"]: "round",
    backgroundColor: color.fg,
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.page,
  },
  stepBody: {
    minWidth: 0,
    paddingTop: space.s2,
  },
  stepWithControls: {
    display: {
      default: null,
      [media.desktop]: "grid",
    },
    gridTemplateColumns: {
      default: null,
      [media.desktop]: `minmax(0, 1fr) ${settingsSize.ingressControls}`,
    },
    alignItems: {
      default: null,
      [media.desktop]: "flex-start",
    },
    gap: {
      default: null,
      [media.desktop]: space.s24,
    },
  },
  stepText: {
    minWidth: 0,
  },
  strong: {
    fontWeight: weight.medium,
    color: color.fg,
  },
  stepContent: {
    marginTop: space.s4,
    display: "grid",
    gap: space.s8,
    lineHeight: leading.relaxed,
  },
  stepControls: {
    marginTop: {
      default: space.s12,
      [media.desktop]: 0,
    },
    display: "grid",
    minWidth: 0,
    gap: space.s12,
  },
  ingressCard: {
    // Over the plate's own fill (settingsMedia.over).
    backgroundColor: {
      default: null,
      [settingsMedia.over]: {
        default: color.raised,
        [media.desktop]: color.panel,
      },
    },
  },
  address: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    marginTop: space.s4,
    fontFamily: font.mono,
    fontSize: text.label,
    fontWeight: weight.regular,
    wordBreak: "break-all",
    color: color.dim,
  },
  formFlush: {
    marginTop: 0,
  },
  formSpaced: {
    marginTop: space.s12,
  },
  flush: {
    margin: 0,
    // Over SettingsHint's own top margin (settingsMedia.over).
    marginTop: { default: null, [settingsMedia.over]: 0 },
  },
  fieldFlush: {
    // Over SettingsField's own bottom margin (settingsMedia.over).
    marginBottom: { default: null, [settingsMedia.over]: 0 },
  },
  modeField: {
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
    gap: space.s6,
  },
  fieldLabel: {
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.dim,
  },
  modeSwitch: {
    width: "100%",
  },
  modeOption: {
    flex: 1,
    // Over SegmentedOption's own value (settingsMedia.over).
    display: { default: null, [settingsMedia.over]: "flex" },
    minHeight: {
      default: null,
      [settingsMedia.over]: {
        default: null,
        [media.phone]: controlHeight.touch,
      },
    },
  },
  optional: {
    fontWeight: weight.regular,
    color: color.faint,
  },
  link: {
    width: "fit-content",
    color: color.link,
    textDecorationLine: {
      default: null,
      ":hover": {
        default: null,
        [media.hover]: "underline",
      },
    },
  },
  stickyActions: {
    position: "absolute",
    insetInline: 0,
    bottom: 0,
    zIndex: layer.sticky,
    margin: 0,
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderColor: color.line,
    backgroundColor: {
      default: color.raised,
      [media.phone]: color.page,
    },
    paddingInline: {
      default: space.s20,
      [media.phone]: space.s16,
    },
    paddingBlock: space.s16,
    flexDirection: {
      default: null,
      [media.phone]: "column-reverse",
    },
    // Over SettingsFormActions's own value (settingsMedia.over).
    marginTop: { default: null, [settingsMedia.over]: 0 },
  },
  actionPhoneFull: {
    width: {
      default: null,
      [media.phone]: "100%",
    },
  },
  details: {
    borderRadius: radius.lg,
    backgroundColor: color.page,
    padding: space.s12,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
    ["cornerShape"]: corner.squircle,
  },
  summary: {
    cursor: "pointer",
    fontWeight: weight.medium,
    color: color.fg,
  },
  detailsBody: {
    marginTop: space.s12,
    display: "grid",
    gap: space.s16,
  },
  detailsQuiet: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  detailsContent: {
    marginTop: space.s8,
  },
  caddy: {
    display: "grid",
    gap: space.s8,
  },
  onboardingPanel: {
    marginInline: "auto",
    // Over SettingsPanel's own value (settingsMedia.over).
    maxWidth: {
      default: null,
      [settingsMedia.over]: settingsSize.onboardingWide,
    },
  },
  panel: {
    position: "relative",
  },
  mono: {
    fontFamily: font.mono,
    wordBreak: "break-all",
  },
  rowActions: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
  },
  wizardHeader: {
    display: "flex",
    flexShrink: 0,
    alignItems: "flex-start",
    gap: space.s12,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderColor: color.line,
    paddingInline: {
      default: space.s20,
      [media.phone]: space.s16,
    },
    paddingBlock: space.s16,
  },
  wizardTitleBox: {
    minWidth: 0,
    flex: 1,
  },
  wizardTitle: {
    margin: 0,
    fontSize: text.dialogTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  wizardCopy: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    margin: 0,
    marginTop: space.s4,
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  wizardBody: {
    minHeight: 0,
    flex: 1,
    overflowY: "auto",
    overscrollBehavior: "contain",
    padding: {
      default: space.s20,
      [media.phone]: space.s16,
    },
  },
  wizardBodyClearance: {
    paddingBottom: {
      default: settingsSize.ingressActionsClearance,
      [media.phone]: settingsSize.ingressActionsClearancePhone,
    },
  },
  surfaces: {
    display: "grid",
    alignItems: "flex-start",
    gap: space.s16,
  },
  surfaceRow: {
    margin: 0,
    minWidth: 0,
    flexDirection: {
      default: null,
      [media.desktop]: "row",
    },
    alignItems: {
      default: null,
      [media.desktop]: "center",
    },
    justifyContent: {
      default: null,
      [media.desktop]: "space-between",
    },
    // Over SettingsForm's own spacing, fill and padding (settingsMedia.over).
    marginBottom: { default: null, [settingsMedia.over]: 0 },
    gap: { default: null, [settingsMedia.over]: space.s16 },
    backgroundColor: {
      default: null,
      [settingsMedia.over]: {
        default: color.raised,
        [media.desktop]: color.panel,
      },
    },
    padding: {
      default: null,
      [settingsMedia.over]: { default: space.s24, [media.phone]: space.s16 },
    },
  },
  surfaceTitle: {
    paddingInline: space.s4,
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  surfaceMode: {
    width: {
      default: settingsSize.ingressMode,
      [media.phone]: "100%",
    },
    flexShrink: 0,
    // Over Segmented's own value (settingsMedia.over).
    display: { default: null, [settingsMedia.over]: "flex" },
  },
  surfaceModeOption: {
    flex: 1,
    // Over SegmentedOption's own value (settingsMedia.over).
    display: { default: null, [settingsMedia.over]: "flex" },
  },
  surfaceCard: {
    margin: 0,
    minWidth: 0,
    // Over SettingsForm's own spacing, fill and padding (settingsMedia.over).
    marginBottom: { default: null, [settingsMedia.over]: 0 },
    gap: { default: null, [settingsMedia.over]: space.s16 },
    backgroundColor: {
      default: null,
      [settingsMedia.over]: {
        default: color.raised,
        [media.desktop]: color.panel,
      },
    },
    padding: {
      default: null,
      [settingsMedia.over]: { default: space.s24, [media.phone]: space.s16 },
    },
  },
  surfaceHead: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s16,
  },
  surfaceName: {
    minWidth: 0,
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  surfaceFields: {
    display: "grid",
    minWidth: 0,
    alignContent: "flex-start",
    gap: space.s14,
  },
  monoInput: {
    fontFamily: font.mono,
  },
  detailsNote: {
    marginTop: space.s8,
    marginBottom: 0,
  },
  formActions: {
    flexDirection: {
      default: null,
      [media.phone]: "column-reverse",
    },
  },
  advanced: {
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderColor: color.line,
    paddingTop: space.s14,
  },
  advancedTitle: {
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    color: color.fg,
  },
  advancedCopy: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    marginTop: space.s4,
    marginBottom: 0,
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
});
