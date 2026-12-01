import React, { useEffect, useEffectEvent, useState } from "react";
import {
  fetchGithubOrganizationProfile,
  fetchOrganizationSettings,
  removeOrganizationIcon,
  saveOrganizationSettings,
  uploadOrganizationIcon,
  type OrganizationSettingsDto,
} from "../../lib/api";
import { rememberOrganizationIcon } from "../../hooks/useOrganizationIcon";
import { PRODUCT_NAME } from "../../lib/brand";
import { pngFromImageFile, pngFromImageUrl } from "../../lib/icon-image";
import { REPO_TILE_INK, repoColor, repoIconFill } from "../../lib/repo-colors";
import { errorMessage } from "../../lib/error-message";
import { OverlayAction } from "../../ui/overlay-action";
import { overlayActionMarker } from "../../ui/markers.stylex";
import { Field, Input } from "../../ui/input";
import { ListRow } from "../../ui/list-row";
import { pickFiles } from "../../lib/file-picker";
import {
  SettingCard,
  SettingCardSkeleton,
  SettingRow,
  SettingRowControl,
  SettingRowDescription,
  SettingRowText,
  SettingRowTitle,
  SettingsGroupLabel,
  SettingsHeader,
  SettingsHint,
  SettingsPanel,
} from "../../ui/settings";
import { toast } from "../../ui/toast";
import { InlineAlert } from "../../ui/state";
import { IconArrowUpToLine, IconTrash } from "../icons";
import { IdentityRows } from "../SetupIdentity";
import { useSetupStatus } from "../../hooks/useSetupStatus";
import { shouldReloadAfterGithubAuthEnabled } from "../../lib/github-app-setup";
import { Segmented, SegmentedOption } from "../../ui/segmented";
import { setupRequest, type SetupGithub } from "../setup-shared";
import { SetupRestart } from "../SetupRestart";
import { DefaultRepoRow, SharedCheckoutSetting } from "./ReposPanel";
import * as stylex from "@stylexjs/stylex";
import { sx } from "../../ui/sx";
import {
  color,
  controlHeight,
  corner,
  geometry,
  leading,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../../ui/tokens.stylex";
import {
  settingsMedia,
  settingsSize,
  uploadMarker,
} from "../../lib/settings.stylex";
import { focusStyles } from "../../ui/focus-styles";

/**
 * The organization's name and mark.
 *
 * In onboarding this step runs directly after GitHub, and `githubOrganization`
 * is the org that was just connected. Rather than ask for two things the
 * connection already knows, the first render of a fresh instance fills them in
 * from GitHub: the org's display name and avatar. It leaves both editable and
 * only fills values nobody has set, so re-opening onboarding cannot overwrite
 * a rename.
 */
export function OrganizationProfileSection({
  githubOrganization,
  onboarding = false,
}: {
  githubOrganization?: string;
  onboarding?: boolean;
} = {}) {
  const [settings, setSettings] = useState<OrganizationSettingsDto | null>(
    null,
  );
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [iconFailed, setIconFailed] = useState(false);
  // One attempt per mount: a failed lookup must not retry on every render, and
  // a successful one must not fight the operator's own edits.
  const prefilled = React.useRef(false);

  async function load(cancelled?: () => boolean) {
    setLoadError(null);
    await (async () => {
      const next = await fetchOrganizationSettings();
      if (cancelled?.()) return;
      setSettings(next);
      setDraft(next.organizationName);
      rememberOrganizationIcon(next);
    })().catch(async (error) => {
      if (cancelled?.()) return;
      const message = errorMessage(
        error,
        "Couldn’t load organization settings",
      );
      setLoadError(message);
      toast(message, { variant: "error" });
    });
  }

  useEffect(() => {
    let cancelled = false;
    void load(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, []);

  async function update(
    work: () => Promise<OrganizationSettingsDto>,
    message: string,
  ) {
    if (busy) return;
    setBusy(true);
    await (async () => {
      const next = await work();
      setSettings(next);
      setDraft(next.organizationName);
      setIconFailed(false);
      rememberOrganizationIcon(next);
      toast(message, { variant: "success" });
    })()
      .catch(async (error) => {
        toast(errorMessage(error, "Couldn’t save organization settings"), {
          variant: "error",
        });
        if (settings) setDraft(settings.organizationName);
      })
      .finally(async () => {
        setBusy(false);
      });
  }

  async function commitName() {
    const next = draft.trim();
    if (!settings || next === settings.organizationName || busy) {
      if (settings) setDraft(settings.organizationName);
      return;
    }
    await update(
      () => saveOrganizationSettings({ organizationName: next }),
      "Organization name saved.",
    );
  }

  // Fill only what is still unset. A fresh install has no icon and a name that
  // is still the product's own.
  // The body reads `update` through an effect event: the trigger set stays the
  // org/settings state, while the call always reaches the latest closure.
  const maybePrefillFromGithub = useEffectEvent(() => {
    const login = githubOrganization?.trim();
    if (!login || !settings || prefilled.current || busy) return;
    const needsName =
      !settings.organizationName || settings.organizationName === PRODUCT_NAME;
    const needsIcon = !settings.organizationIconUrl;
    if (!needsName && !needsIcon) return;
    prefilled.current = true;
    void (async () => {
      const profile = await fetchGithubOrganizationProfile(login);
      await update(async () => {
        if (needsIcon && profile?.avatarUrl) {
          const icon = await pngFromImageUrl(profile.avatarUrl);
          if (icon) await uploadOrganizationIcon(icon);
        }
        return needsName
          ? saveOrganizationSettings({
              organizationName: profile?.name || login,
            })
          : saveOrganizationSettings({});
      }, `Filled in from ${login} on GitHub.`);
    })();
  });
  useEffect(() => {
    maybePrefillFromGithub();
  }, [githubOrganization, settings, busy]);

  async function upload(file: File) {
    await update(async () => {
      const png = await pngFromImageFile(file);
      return uploadOrganizationIcon(png);
    }, "Organization icon updated.");
  }

  function removeIcon() {
    void update(removeOrganizationIcon, "Organization icon removed.");
  }

  const nameParts = (settings?.organizationName || "Organization")
    .trim()
    .split(/\s+/);
  const initials = (
    nameParts.length > 1
      ? `${nameParts[0].charAt(0)}${nameParts.at(-1)?.charAt(0) || ""}`
      : nameParts[0].slice(0, 2)
  ).toUpperCase();
  const showIcon = !!settings?.organizationIconUrl && !iconFailed;
  const fallbackColor = repoColor(settings?.organizationName || "organization");
  const iconEditor = (
    <div {...stylex.props(overlayActionMarker, styles.iconEditor)}>
      <ListRow
        variant="bare"
        disabled={busy}
        onClick={() =>
          void pickFiles({ multiple: false, accept: "image/*" }).then(
            ([file]) => {
              if (file) void upload(file);
            },
          )
        }
        aria-label={
          showIcon ? "Change organization icon" : "Upload organization icon"
        }
        {...sx(
          [
            focusStyles.ring,
            uploadMarker,
            styles.iconButton,
            onboarding ? styles.iconButtonLarge : styles.iconButtonSize,
          ],
          "settings-title",
        )}
        style={
          showIcon
            ? undefined
            : {
                backgroundImage: repoIconFill(fallbackColor),
                color: REPO_TILE_INK,
              }
        }
      >
        {showIcon ? (
          <img
            src={settings?.organizationIconUrl || undefined}
            alt=""
            {...stylex.props(styles.iconImage)}
            onError={() => setIconFailed(true)}
          />
        ) : (
          initials
        )}
        {/* ui-audit-keep: the upload hint over an avatar that is itself the button. */}
        <span {...stylex.props(styles.uploadHint)}>
          <IconArrowUpToLine size={20} />
        </span>
      </ListRow>
      {settings?.organizationIconUrl && (
        <OverlayAction
          icon={<IconTrash {...stylex.props(styles.removeGlyph)} size={20} />}
          disabled={busy}
          onClick={removeIcon}
          aria-label="Remove organization icon"
          title="Remove icon"
        />
      )}
    </div>
  );
  const organizationNameInput = (
    <Input
      {...stylex.props(styles.nameInput, onboarding && styles.nameInputLarge)}
      // data-setup-field: FirstMile promotes this to the large field step.
      data-setup-field="org-name"
      value={draft}
      maxLength={80}
      disabled={busy}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => void commitName()}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        else if (event.key === "Escape")
          setDraft(settings?.organizationName || "");
      }}
      aria-label="Organization name"
    />
  );

  return (
    <>
      {loadError && !settings ? (
        <InlineAlert onRetry={() => void load()}>{loadError}</InlineAlert>
      ) : settings ? (
        <>
          <SettingCard
            {...stylex.props(onboarding ? styles.onboardingCard : null)}
          >
            {onboarding ? (
              <div {...stylex.props(styles.onboardingBody)}>
                <div {...stylex.props(styles.onboardingIcon)}>{iconEditor}</div>
                <div {...stylex.props(styles.onboardingFields)}>
                  <Field
                    label={
                      <span {...stylex.props(styles.fieldLabel)}>
                        Organization name
                      </span>
                    }
                  >
                    {organizationNameInput}
                  </Field>
                  <IdentityRows compact showProductName={false} />
                </div>
              </div>
            ) : (
              <>
                <SettingRow>
                  <SettingRowText>
                    <SettingRowTitle>Icon</SettingRowTitle>
                    <SettingRowDescription>
                      Also the app and browser tab icon.
                    </SettingRowDescription>
                  </SettingRowText>
                  <SettingRowControl {...stylex.props(styles.iconControl)}>
                    {iconEditor}
                  </SettingRowControl>
                </SettingRow>
                <SettingRow>
                  <SettingRowText>
                    <SettingRowTitle>Organization name</SettingRowTitle>
                  </SettingRowText>
                  {organizationNameInput}
                </SettingRow>
                <IdentityRows />
              </>
            )}
          </SettingCard>
        </>
      ) : (
        <SettingCardSkeleton rows={2} label="Loading organization settings" />
      )}
    </>
  );
}

/** Who can sign in: nobody (the server is reached privately) or anyone with
 *  GitHub. Saving may need a restart, which SetupRestart offers in place. */
function SignInSection() {
  const setup = useSetupStatus();
  const { status, failed } = setup;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const github = status?.github;

  async function select(provider: string) {
    if (!github) return;
    const enabled = provider === "github";
    if (saving || enabled === github.userPrAuth) return;
    setSaving(true);
    setError(null);
    await setupRequest<{ github: SetupGithub; restartRequired: boolean }>(
      "/api/setup/github",
      { method: "PUT", json: { userPrAuth: enabled } },
    )
      .then((body) => {
        toast(`GitHub sign-in ${enabled ? "on" : "off"}`);
        setup.applyGithub(body.github, body.restartRequired === true);
        if (
          shouldReloadAfterGithubAuthEnabled(
            github.userPrAuth,
            body.github.userPrAuth,
          )
        )
          window.location.reload();
      })
      .catch((cause) => {
        const message = errorMessage(cause, "Could not update sign-in");
        setError(message);
        toast(message, { variant: "error" });
      });
    setSaving(false);
  }

  return (
    <div {...stylex.props(styles.signIn)}>
      <SettingsGroupLabel>Sign-in</SettingsGroupLabel>
      {!github ? (
        failed ? (
          <InlineAlert>Couldn&rsquo;t load sign-in settings.</InlineAlert>
        ) : (
          <SettingCardSkeleton rows={1} label="Loading sign-in" />
        )
      ) : (
        <SettingCard>
          <SettingRow>
            <SettingRowText>
              <SettingRowTitle>Sign in with</SettingRowTitle>
              <SettingRowDescription>
                {error ||
                  "With GitHub, anyone who can reach this server can join."}
              </SettingRowDescription>
            </SettingRowText>
            <SettingRowControl>
              <Segmented
                label="Sign in with"
                value={github.userPrAuth ? "github" : "none"}
                onValueChange={(value) => void select(value)}
              >
                <SegmentedOption
                  value="none"
                  disabled={saving}
                  {...stylex.props(styles.signInOption)}
                >
                  None
                </SegmentedOption>
                <SegmentedOption
                  value="github"
                  disabled={saving}
                  {...stylex.props(styles.signInOption)}
                >
                  GitHub
                </SegmentedOption>
              </Segmented>
            </SettingRowControl>
          </SettingRow>
        </SettingCard>
      )}
      <SetupRestart setup={setup} />
    </div>
  );
}

export function GeneralPanel() {
  return (
    <SettingsPanel>
      <SettingsHeader title="General" {...stylex.props(styles.header)} />
      <OrganizationProfileSection />
      <SignInSection />
      <SettingsGroupLabel>Repositories</SettingsGroupLabel>
      <DefaultRepoRow />
      <SharedCheckoutSetting />
    </SettingsPanel>
  );
}

const styles = stylex.create({
  iconEditor: {
    position: "relative",
    display: "flex",
    flexShrink: 0,
    flexDirection: "column",
    alignItems: "center",
    gap: space.s6,
  },
  nameInput: {
    // Over Input's own width (settingsMedia.over).
    width: { default: null, [settingsMedia.over]: settingsSize.input },
    maxWidth: "100%",
  },
  // Over Input's own metrics, at both widths (settingsMedia.over): the
  // onboarding step's large field.
  nameInputLarge: {
    height: {
      default: null,
      [settingsMedia.over]: { default: space.s48, [media.phone]: space.s48 },
    },
    minHeight: {
      default: null,
      [settingsMedia.over]: { default: space.s48, [media.phone]: space.s48 },
    },
    width: { default: null, [settingsMedia.over]: "100%" },
    paddingInline: { default: null, [settingsMedia.over]: space.s14 },
    fontSize: {
      default: null,
      [settingsMedia.over]: { default: text.body, [media.phone]: text.body },
    },
    lineHeight: { default: null, [settingsMedia.over]: leading.body },
  },
  iconButton: {
    position: "relative",
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: radius.lg,
    fontSize: text.sectionTitle,
    fontWeight: weight.strong,
    outlineStyle: "solid",
    outlineWidth: stroke.hairline,
    outlineColor: color.divider,
    pointerEvents: {
      default: null,
      ":disabled": "none",
    },
    ["cornerShape"]: corner.squircle,
  },
  iconButtonLarge: {
    width: settingsSize.orgIconOnboarding,
    height: settingsSize.orgIconOnboarding,
  },
  iconButtonSize: {
    width: settingsSize.orgIcon,
    height: settingsSize.orgIcon,
  },
  iconImage: {
    width: "100%",
    height: "100%",
    objectFit: "cover",
  },
  uploadHint: {
    pointerEvents: "none",
    position: "absolute",
    inset: 0,
    display: "grid",
    placeItems: "center",
    borderRadius: "inherit",
    backgroundColor: tint.black50,
    color: color.onScrim,
    opacity: {
      default: 0,
      [stylex.when.ancestor(":hover", uploadMarker)]: {
        default: null,
        [media.hover]: 1,
      },
      [stylex.when.ancestor(":focus-visible", uploadMarker)]: 1,
    },
    transitionProperty: "opacity",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
    ["cornerShape"]: corner.squircle,
  },
  removeGlyph: {
    color: color.red,
  },
  onboardingCard: {
    marginInline: "auto",
    maxWidth: geometry.card,
    // Over SettingCard's own value (settingsMedia.over).
    backgroundColor: { default: null, [settingsMedia.over]: tint.popup76 },
  },
  onboardingBody: {
    padding: {
      default: space.s24,
      [media.phone]: space.s20,
    },
  },
  onboardingIcon: {
    display: "flex",
    justifyContent: "center",
    paddingBlock: space.s16,
  },
  onboardingFields: {
    marginInline: "auto",
    marginTop: space.s20,
    display: "grid",
    width: "100%",
    maxWidth: settingsSize.onboardingFields,
    gridTemplateColumns: "repeat(1, minmax(0, 1fr))",
    gap: space.s16,
  },
  fieldLabel: {
    color: color.fg,
  },
  iconControl: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: space.s8,
  },
  signIn: {
    position: "relative",
  },
  signInOption: {
    // Over SegmentedOption's phone height (settingsMedia.over).
    minHeight: {
      default: null,
      [settingsMedia.over]: {
        default: null,
        [media.phone]: controlHeight.touch,
      },
    },
  },
  header: {
    display: {
      default: null,
      [media.phone]: "none",
    },
  },
});
