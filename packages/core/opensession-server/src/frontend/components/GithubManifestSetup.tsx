import { useEffect, useState, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import { BASE_PATH } from "../lib/base";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Input } from "../ui/input";
import { Segmented, SegmentedOption } from "../ui/segmented";
import { SettingsHint } from "../ui/settings";
import { duration } from "../ui/motion";
import { InlineAlert } from "../ui/state";
import { Tooltip } from "../ui/tooltip";
import { IconTile } from "./BrandTile";
import { GithubAccountApps } from "./GithubAccountApps";
import { IconCheckCircleFilled, IconQuestionCircle } from "./icons";
import githubCreateAppGuide from "../assets/github-create-app.svg";
import githubDeviceFlowGuide from "../assets/github-enable-device-flow.svg";
import githubInstallAppGuide from "../assets/github-install-app.svg";
import {
  githubAppCreateOwner,
  githubAppInstallUrlForSlug,
  githubAppSettingsUrlForSlug,
  githubAppSetupOwner,
  githubManifestAction,
  type GithubAppOwnerType,
} from "../lib/github-app-setup";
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
  tint,
  weight,
} from "../ui/tokens.stylex";
import { githubGuide } from "../lib/integrations.stylex";
import {
  StateChip,
  setupRequest,
  type ChipTone,
  type SetupGithub,
} from "./setup-shared";

const styles = stylex.create({
  step: { position: "relative" },
  stepButton: { width: "100%" },
  /** The step's label leads from the left edge. Stated per width: a media
   *  rule outranks the button's own centring, which would otherwise tie. */
  stepButtonStart: {
    justifyContent: {
      default: "flex-start",
      [media.phone]: "flex-start",
      [media.desktop]: "flex-start",
    },
  },
  done: { color: color.green },
  pending: { color: color.faint },
  /** The chip's padding, as longhands so it outranks the tooltip's own. */
  guideChip: {
    maxWidth: githubGuide.chipMaxWidth,
    paddingTop: space.s8,
    paddingBottom: space.s8,
    paddingLeft: space.s8,
    paddingRight: space.s8,
  },
  guide: {
    display: "block",
    width: githubGuide.width,
    maxWidth: githubGuide.maxWidth,
    whiteSpace: "normal",
  },
  guideImage: {
    display: "block",
    height: "auto",
    width: "100%",
    borderRadius: radius.md,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: githubGuide.ring,
    ["cornerShape"]: corner.squircle,
  },
  guideCaption: {
    display: "block",
    paddingInline: space.s4,
    paddingTop: space.s8,
    paddingBottom: space.s4,
    textAlign: "left",
    fontSize: text.label,
    lineHeight: leading.snug,
    fontWeight: weight.regular,
    color: tint.tooltipFg75,
  },
  help: {
    position: "absolute",
    top: "50%",
    right: space.s8,
    display: "flex",
    transform: "translateY(-50%)",
  },
  marks: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: space.s8,
    paddingBottom: space.s20,
  },
  dots: { display: "flex", gap: space.s4 },
  dot: {
    width: githubGuide.dot,
    height: githubGuide.dot,
    backgroundColor: color.lineStrong,
  },
  appMark: { width: githubGuide.mark, height: githubGuide.mark, flexShrink: 0 },
  titleRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s16,
  },
  title: {
    fontSize: text.dialogTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  titleFit: { minWidth: 0 },
  owner: { display: "flex", flexDirection: "column", gap: space.s8 },
  ownerOrganization: { gap: space.s20 },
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
  orgField: { display: "flex", flexDirection: "column", gap: space.s4 },
  multi: { display: "flex", flexDirection: "column", gap: space.s6 },
  multiLabel: {
    display: "flex",
    cursor: "pointer",
    alignItems: "center",
    gap: space.s8,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.fg,
  },
  multiHint: {
    margin: 0,
    paddingLeft: space.s24,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.snug,
    color: color.faint,
  },
  steps: { display: "flex", flexDirection: "column", gap: space.s8 },
  strong: { fontWeight: weight.strong, color: color.tooltipFg },
  /** The hint without its top margin. Stated per width: a media rule
   *  outranks the hint's own, which would otherwise win the tie. */
  flush: { marginTop: { default: 0, [media.phone]: 0, [media.desktop]: 0 } },
});

interface GithubManifestRequest {
  owner: GithubAppOwnerType;
  returnTo: "welcome" | "settings";
  organization?: string;
  public?: boolean;
}

function GithubSetupStep({
  label,
  guide,
  caption,
  complete = false,
  href,
  disabled,
  onClick,
}: {
  label: string;
  guide: string;
  caption: ReactNode;
  complete?: boolean;
  href?: string | null;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const actionDisabled = disabled || (!href && !onClick);

  // A done step keeps the plate at full strength but is no longer a
  // control: a disabled button would dim it like a step not reached yet.
  const inert = complete && actionDisabled;
  return (
    <div {...stylex.props(styles.step)}>
      <Button
        size="xl"
        xstyle={styles.stepButton}
        className={stylex.props(styles.stepButtonStart).className}
        icon={
          <IconCheckCircleFilled
            size={20}
            {...stylex.props(complete ? styles.done : styles.pending)}
          />
        }
        iconTone="full"
        disabled={!inert && actionDisabled}
        onClick={inert ? undefined : onClick}
        {...(inert
          ? { render: <div /> }
          : href
            ? { render: <a href={href} target="_blank" rel="noreferrer" /> }
            : {})}
      >
        {label}
      </Button>
      {/* The help button rides the step's right edge, centred on it. */}
      <span {...stylex.props(styles.help)}>
        <Tooltip
          side="top"
          align="center"
          offset={6}
          multiline
          popupClassName={stylex.props(styles.guideChip).className}
          label={
            <span {...stylex.props(styles.guide)}>
              <img src={guide} alt="" {...stylex.props(styles.guideImage)} />
              <span {...sx(styles.guideCaption, SELECTABLE)}>{caption}</span>
            </span>
          }
        >
          <Button
            variant="quiet"
            size="sm"
            aria-label={`Show help for ${label.toLowerCase()}`}
            icon={<IconQuestionCircle size={20} />}
          />
        </Tooltip>
      </span>
    </div>
  );
}

export function GithubManifestSetup({
  github,
  returnTo,
  connectionStatus,
  onContentSizeChange,
}: {
  github: SetupGithub;
  returnTo: "welcome" | "settings";
  connectionStatus?: { tone: ChipTone; label: string };
  onContentSizeChange?: () => void;
}) {
  const initialOwner = githubAppCreateOwner(github.appCreateUrl);
  const [owner, setOwner] = useState<GithubAppOwnerType>(
    githubAppSetupOwner(github),
  );
  // Keep the owner-specific form in place while the segmented knob travels.
  // Once the click has visibly settled, the form can change the modal height
  // without competing with that direct feedback.
  const [formOwner, setFormOwner] = useState(owner);
  const reducedMotion = useReducedMotion();
  const [ownerDrafts, setOwnerDrafts] = useState<
    Record<GithubAppOwnerType, string>
  >({
    personal:
      initialOwner.type === "personal" ? (github.installationOwner ?? "") : "",
    organization:
      github.appOrg ??
      (initialOwner.type === "organization"
        ? (github.installationOwner ?? initialOwner.login)
        : ""),
  });
  const [starting, setStarting] = useState(false);
  const [multiAccount, setMultiAccount] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const installationOwner = ownerDrafts[owner];
  const formInstallationOwner = ownerDrafts[formOwner];
  const ownerSwitching = owner !== formOwner;
  const ownerReady = owner === "personal" || Boolean(installationOwner.trim());

  useEffect(() => {
    if (!ownerSwitching) return;
    const reveal = window.setTimeout(
      () => {
        onContentSizeChange?.();
        setFormOwner(owner);
      },
      (reducedMotion ? 0 : duration.base) * 1000,
    );
    return () => window.clearTimeout(reveal);
  }, [owner, ownerSwitching, reducedMotion, onContentSizeChange]);
  const settingsUrl = githubAppSettingsUrlForSlug(
    github.appSlug,
    github.appOrg,
  );
  const installUrl = githubAppInstallUrlForSlug(github.appSlug ?? "");
  const result =
    typeof window === "undefined"
      ? null
      : new URLSearchParams(window.location.search).get("github_manifest");

  async function createApp() {
    if (starting || !ownerReady) return;
    setStarting(true);
    setError(null);
    try {
      const json: GithubManifestRequest = { owner, returnTo };
      if (owner === "organization") {
        json.organization = installationOwner.trim();
      }
      if (multiAccount) {
        json.public = true;
      }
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
      if (returnTo === "welcome") {
        window.sessionStorage.setItem("opensession:first-mile-step", "github");
      }
      form.submit();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not start GitHub App setup",
      );
      setStarting(false);
    }
  }

  return (
    <>
      {connectionStatus ? (
        <>
          <div {...stylex.props(styles.marks)}>
            <IconTile name="github" size={48} />
            <span aria-hidden="true" {...stylex.props(styles.dots)}>
              <span {...stylex.props(styles.dot)} />
              <span {...stylex.props(styles.dot)} />
              <span {...stylex.props(styles.dot)} />
              <span {...stylex.props(styles.dot)} />
            </span>
            <img
              src={`${BASE_PATH}/mac-app-icon.png`}
              alt=""
              {...stylex.props(styles.appMark)}
            />
          </div>
          <div {...stylex.props(styles.titleRow)}>
            <div {...stylex.props(styles.title, styles.titleFit)}>
              Install Open Session for GitHub
            </div>
            <StateChip
              tone={connectionStatus.tone}
              label={connectionStatus.label}
            />
          </div>
        </>
      ) : (
        <div {...stylex.props(styles.title)}>
          Install Open Session for GitHub
        </div>
      )}
      <div
        {...stylex.props(
          styles.owner,
          formOwner === "organization" && styles.ownerOrganization,
        )}
      >
        <div {...stylex.props(styles.label)}>App owner</div>
        <Segmented
          label="GitHub App owner"
          value={owner}
          onValueChange={(value) => {
            if (value === "personal" || value === "organization") {
              setOwner(value);
            }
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
        {formOwner === "organization" && (
          <label {...stylex.props(styles.orgField)}>
            <span {...stylex.props(styles.label)}>Organization ID</span>
            <Input
              value={formInstallationOwner}
              onChange={(event) =>
                setOwnerDrafts((current) => ({
                  ...current,
                  organization: event.target.value,
                }))
              }
              placeholder="my-organization"

              disabled={starting}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
            />
          </label>
        )}
      </div>
      {!github.clientIdConfigured && (
        <div {...stylex.props(styles.multi)}>
          <label {...sx(styles.multiLabel, SELECTABLE)}>
            <Checkbox
              checked={multiAccount}
              onCheckedChange={(next) => setMultiAccount(Boolean(next))}
              disabled={starting}
            />
            <span>
              Allow installing on multiple accounts (personal + organization)
            </span>
          </label>
          <p {...stylex.props(styles.multiHint)}>
            {multiAccount
              ? "Creates a public GitHub App so one App can be installed on both your organization and personal account."
              : "Leave off for a private App on one account only. You can add another App for a personal or organization account below."}
          </p>
        </div>
      )}
      <div {...stylex.props(styles.steps)}>
        <GithubSetupStep
          label="Create GitHub app"
          guide={githubCreateAppGuide}
          caption="Keep the suggested name, then create the GitHub App for your account or organization."
          complete={github.clientIdConfigured}
          disabled={
            github.clientIdConfigured ||
            !ownerReady ||
            ownerSwitching ||
            starting
          }
          onClick={() => void createApp()}
        />
        <GithubSetupStep
          label="Enable Device Flow"
          guide={githubDeviceFlowGuide}
          caption={
            <>
              Leave OAuth during installation off, then turn on Enable Device
              Flow. Click “
              <strong {...stylex.props(styles.strong)}>Save changes</strong>” to
              finish.
            </>
          }
          href={settingsUrl}
        />
        <GithubSetupStep
          label="Install GitHub app"
          guide={githubInstallAppGuide}
          caption="Choose the repositories Open Session can access on the account that owns the App. For another account, add a GitHub App for it below."
          href={installUrl}
        />
      </div>
      {github.clientIdConfigured && <GithubAccountApps returnTo={returnTo} />}
      {result === "created" && (
        <SettingsHint className={stylex.props(styles.flush).className}>
          GitHub App created. Enable Device Flow before you install it.
        </SettingsHint>
      )}
      {result === "error" && (
        <InlineAlert>
          GitHub App setup could not be completed. Try again.
        </InlineAlert>
      )}
      {error && <InlineAlert>{error}</InlineAlert>}
    </>
  );
}
