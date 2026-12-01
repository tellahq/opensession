import * as stylex from "@stylexjs/stylex";
import { useState, type ReactNode } from "react";
import { Button } from "../ui/button";
import { SettingCard, SettingsHint, SettingsSection } from "../ui/settings";
import { Switch } from "../ui/switch";
import { onboardingText } from "../lib/onboarding.stylex";
import { toast } from "../ui/toast";
import {
  color,
  controlHeight,
  geometry,
  leading,
  media,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { GithubManifestSetup } from "./GithubManifestSetup";
export { GithubManifestSetup } from "./GithubManifestSetup";
import { GithubAccounts, queuePersonalGithubConnect } from "./Connections";
import { IntegrationSetupDialog } from "./IntegrationSetupDialog";
import { IconTile } from "./BrandTile";
import {
  StateChip,
  githubAuthState,
  integrationState,
  setupRequest,
  type SetupGithub,
  type SetupIntegration,
} from "./setup-shared";

// The configuration forms behind the integration registry: paste the
// credentials, flip the enable switch, Save, restart. Rendered both as a Setup
// step and as the Workspace → Integrations settings page, so neither surface
// has its own idea of what an integration card looks like.

const INTEGRATION_DESCRIPTIONS = new Map([
  ["plain", "Support tickets and triage."],
  ["linear", "Assigned issues become sessions."],
  ["slack", "Talk to agents in Slack."],
  ["stripe", "Disputes start automations."],
  ["grafana", "Log failures start investigations."],
  ["github", "Reviews, mentions and labels on pull requests."],
  ["codestorage", "Git hosting with branch reviews."],
]);

function IntegrationCard({
  integration,
  onSaved,
  github,
  onGithubSaved,
}: {
  integration: SetupIntegration;
  onSaved: (updated: SetupIntegration, restartRequired: boolean) => void;
  github?: SetupGithub;
  onGithubSaved?: (updated: SetupGithub, restartRequired: boolean) => void;
}) {
  const state = integrationState(integration);
  const stateLabel =
    integration.id === "github"
      ? state.tone === "on"
        ? "Automation on"
        : state.tone === "warn"
          ? "Automation needs setup"
          : "Automation off"
      : state.label;
  const returnedFromGithub =
    integration.id === "github" &&
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).has("github_manifest");
  const [setupOpen, setSetupOpen] = useState(returnedFromGithub);
  const [toggling, setToggling] = useState(false);
  const hasCredentials =
    integration.env.some((envVar) => envVar.present) ||
    (integration.id === "github" && Boolean(github?.appCredentialConfigured));
  const canToggle =
    integration.id !== "codestorage" &&
    (integration.enabled || integration.missingRequired.length === 0);

  async function toggle(enabled: boolean) {
    setToggling(true);
    await (async () => {
      const body = await setupRequest<{
        integration: SetupIntegration;
        restartRequired: boolean;
      }>(`/api/setup/integrations/${encodeURIComponent(integration.id)}`, {
        method: "PUT",
        json: { enabled },
      });
      toast(
        `${integration.label}${integration.id === "github" ? " automation" : ""} ${enabled ? "enabled" : "disabled"}`,
      );
      onSaved(body.integration, body.restartRequired !== false);
    })()
      .catch(async (cause) => {
        toast(
          cause instanceof Error
            ? cause.message
            : `Could not update ${integration.label}`,
          {
            variant: "error",
          },
        );
      })
      .finally(async () => {
        setToggling(false);
      });
  }

  return (
    <>
      <div {...stylex.props(styles.row)}>
        <IconTile name={integration.id} size={30} />
        <div {...stylex.props(styles.text)}>
          <div {...stylex.props(styles.titleRow)}>
            <div {...stylex.props(styles.title)}>{integration.label}</div>
            {/* An app that is off says so with its Set up button. */}
            {state.tone !== "off" && (
              <StateChip tone={state.tone} label={stateLabel} />
            )}
          </div>
          <p {...stylex.props(styles.description)}>
            {INTEGRATION_DESCRIPTIONS.get(integration.id) ??
              `Connect ${integration.label} to Open Session.`}
          </p>
          {integration.enabled && integration.missingRequired.length > 0 && (
            <div {...stylex.props(styles.missing)}>
              Missing {integration.missingRequired.join(", ")}
            </div>
          )}
        </div>
        <div {...stylex.props(styles.controls)}>
          {canToggle && (
            <Switch
              checked={integration.enabled}
              onCheckedChange={(enabled) => void toggle(enabled)}
              disabled={toggling}
              aria-label={`${integration.enabled ? "Disable" : "Enable"} ${integration.label}${integration.id === "github" ? " automation" : ""}`}
            />
          )}
          <Button size="sm" onClick={() => setSetupOpen(true)}>
            {hasCredentials || integration.enabled ? "Configure" : "Set up"}
          </Button>
        </div>
      </div>
      <IntegrationSetupDialog
        integration={integration}
        open={setupOpen}
        onOpenChange={setSetupOpen}
        onSaved={onSaved}
        github={integration.id === "github" ? github : undefined}
        onGithubSaved={onGithubSaved}
        githubManifestSetup={
          integration.id === "github" && github ? (
            <GithubManifestSetup github={github} returnTo="settings" />
          ) : undefined
        }
      />
    </>
  );
}

/** Every integration the registry knows about, as configuration cards. */
export function IntegrationsList({
  integrations,
  onSaved,
  github,
  onGithubSaved,
  children,
}: {
  integrations: SetupIntegration[];
  onSaved: (updated: SetupIntegration, restartRequired: boolean) => void;
  github?: SetupGithub;
  onGithubSaved?: (updated: SetupGithub, restartRequired: boolean) => void;
  /** More rows at the end of the same card. */
  children?: ReactNode;
}) {
  const githubOnly =
    integrations.length === 1 && integrations[0]?.id === "github";
  return (
    <>
      <SettingCard>
        {integrations.map((i) => (
          <IntegrationCard
            key={i.id}
            integration={i}
            onSaved={onSaved}
            github={github}
            onGithubSaved={onGithubSaved}
          />
        ))}
        {children}
      </SettingCard>
      <SettingsHint>
        {githubOnly
          ? "GitHub App setup controls repository access. This switch only controls PR automation, and changes apply after you restart."
          : "Credentials stay on this server. Changes apply after a restart."}
      </SettingsHint>
    </>
  );
}

export function GithubAuthCard({
  github,
  onboarding = false,
  onPersonalSignIn,
  onContentSizeChange,
}: {
  github: SetupGithub;
  onSaved: (updated: SetupGithub, restartRequired: boolean) => void;
  onboarding?: boolean;
  onPersonalSignIn?: () => void;
  onContentSizeChange?: () => void;
}) {
  const state = githubAuthState(github);

  return (
    <div {...stylex.props(styles.github)}>
      <div
        {...stylex.props(
          styles.githubColumn,
          !onboarding && styles.githubColumnSettings,
        )}
      >
        <SettingsSection className={stylex.props(styles.section).className}>
          <GithubManifestSetup
            github={github}
            returnTo="welcome"
            onContentSizeChange={onContentSizeChange}
            connectionStatus={
              onboarding
                ? {
                    tone: state.tone,
                    label: state.tone === "on" ? "Connected" : state.label,
                  }
                : undefined
            }
          />
        </SettingsSection>
        {onboarding && github.clientIdConfigured && (
          <div {...stylex.props(styles.personal)}>
            <div {...stylex.props(styles.personalTitle)}>Sign in to GitHub</div>
            <GithubAccounts
              personal
              showHeading={false}
              showHint={false}
              onConnectRequest={
                onPersonalSignIn
                  ? () => {
                      queuePersonalGithubConnect();
                      onPersonalSignIn();
                    }
                  : undefined
              }
              // personal-github-card: base-global.css keeps this card on a
              // plate where FirstMile flattens the other settings plates.
              cardClassName="personal-github-card"
            />
            <p {...stylex.props(styles.later)}>
              You can also sign in to GitHub later.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

const styles = stylex.create({
  row: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "flex-start",
    gap: space.s12,
    paddingInline: space.s20,
    paddingBlock: space.s14,
  },
  text: { minWidth: onboardingText.integrationText, flex: 1 },
  titleRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s8,
  },
  title: {
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  description: {
    margin: 0,
    marginTop: space.s4,
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  missing: {
    marginTop: space.s8,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.yellow,
  },
  controls: {
    marginLeft: "auto",
    display: "flex",
    minHeight: controlHeight.xl,
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
  },
  github: {
    display: "grid",
    paddingInline: { default: space.s16, [media.phone]: 0 },
  },
  githubColumn: { width: "100%" },
  githubColumnSettings: {
    marginInline: "auto",
    marginTop: space.s12,
    maxWidth: geometry.dialogXl,
  },
  section: { display: "flex", flexDirection: "column", gap: space.s20 },
  personal: { marginTop: space.s24, paddingInline: space.s20 },
  personalTitle: {
    marginBottom: space.s12,
    fontSize: text.dialogTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  later: {
    margin: 0,
    marginTop: space.s8,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
});
