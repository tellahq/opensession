import { Input } from "../ui/input";
import { useEffect, useState } from "react";
import {
  fetchAppleMobileSetup,
  saveAppleMobileSetup,
  type AppleMobileSetupInput,
  type AppleMobileSetupStatus,
} from "../lib/api/apple-mobile";
import { Button } from "../ui/button";
import { Modal } from "../ui/modal";
import { SettingsField, SettingsSection } from "../ui/settings";
import { InlineAlert, LoadingState } from "../ui/state";
import { Dot } from "../ui/status";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import { IconTile } from "./BrandTile";
import { IconCheck } from "./icons";
import { LinkChips, StateChip } from "./setup-shared";
import * as stylex from "@stylexjs/stylex";
import { SELECTABLE } from "../ui/dialog-styles";
import { sx } from "../ui/sx";
import {
  color,
  controlHeight,
  leading,
  media,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { appleMobile } from "../lib/integrations.stylex";

const styles = stylex.create({
  readiness: {
    display: "flex",
    alignItems: "flex-start",
    gap: space.s8,
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  readinessGlyph: {
    display: "flex",
    height: controlHeight.sm,
    width: space.s16,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  ready: { color: color.green },
  dialogTitle: { display: "flex", alignItems: "center", gap: space.s10 },
  body: { display: "flex", flexDirection: "column", gap: space.s16 },
  /** A flat panel in the dialog rather than a settings plate: no edge, the
   *  panel fill and a tighter pad. Stated per width (and padding as
   *  longhands) so each outranks the plate's own value. */
  panel: {
    borderWidth: { default: 0, [media.phone]: 0, [media.desktop]: 0 },
    backgroundColor: {
      default: color.panel,
      [media.phone]: color.panel,
      [media.desktop]: color.panel,
    },
    paddingTop: space.s16,
    paddingRight: space.s16,
    paddingBottom: space.s16,
    paddingLeft: space.s16,
  },
  panelStack: { display: "flex", flexDirection: "column", gap: space.s16 },
  toggleRow: { display: "flex", alignItems: "center", gap: space.s16 },
  toggleText: { minWidth: 0, flex: 1 },
  title: {
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    color: color.fg,
  },
  supporting: {
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  toggleDescription: { marginTop: space.s2 },
  fields: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(2, minmax(0, 1fr))",
      [media.phone]: "repeat(1, minmax(0, 1fr))",
    },
    gap: space.s12,
  },
  wideField: {
    gridColumn: {
      default: "span 2 / span 2",
      [media.phone]: "span 1 / span 1",
    },
  },
  checklist: {
    margin: 0,
    marginTop: space.s8,
    display: "grid",
    listStyle: "none",
    gap: space.s8,
    padding: 0,
  },
  footnote: {
    margin: 0,
    marginTop: space.s12,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.faint,
  },
  row: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "flex-start",
    gap: space.s12,
    paddingInline: space.s20,
    paddingBlock: space.s14,
  },
  rowText: { minWidth: appleMobile.rowTextMinWidth, flex: 1 },
  rowHead: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s8,
  },
  rowTitle: {
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  rowDescription: {
    margin: 0,
    marginTop: space.s4,
    lineHeight: leading.relaxed,
  },
  end: { marginInlineStart: "auto" },
});

function ReadinessRow({
  ready,
  children,
}: {
  ready?: boolean;
  children: string;
}) {
  return (
    <li {...sx(styles.readiness, SELECTABLE)}>
      <span {...stylex.props(styles.readinessGlyph)}>
        {ready === true ? (
          <IconCheck size={16} dense {...stylex.props(styles.ready)} />
        ) : (
          <Dot tone="faint" size="sm" />
        )}
      </span>
      <span>{children}</span>
    </li>
  );
}

function AppleMobileSetupDialog({
  open,
  status,
  teamNames,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  status: AppleMobileSetupStatus;
  teamNames: string[];
  onOpenChange: (open: boolean) => void;
  onSaved: (status: AppleMobileSetupStatus) => void;
}) {
  const [buildEnabled, setBuildEnabled] = useState(status.buildEnabled);
  const [releaseEnabled, setReleaseEnabled] = useState(status.releaseEnabled);
  const [teamId, setTeamId] = useState(status.teamId);
  const [keyId, setKeyId] = useState("");
  const [issuerId, setIssuerId] = useState("");
  const [privateKeyPath, setPrivateKeyPath] = useState("");
  const [allowedUsers, setAllowedUsers] = useState(
    status.allowedUsers.join(", "),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setBuildEnabled(status.buildEnabled);
    setReleaseEnabled(status.releaseEnabled);
    setTeamId(status.teamId);
    setKeyId("");
    setIssuerId("");
    setPrivateKeyPath("");
    setAllowedUsers(status.allowedUsers.join(", "));
    setError(null);
  }, [open, status]);

  async function save() {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const input: AppleMobileSetupInput = {
        buildEnabled,
        releaseEnabled,
        teamId: teamId.trim(),
        allowedUsers: allowedUsers
          .split(",")
          .map((user) => user.trim())
          .filter(Boolean),
      };
      if (keyId.trim()) input.keyId = keyId.trim();
      if (issuerId.trim()) input.issuerId = issuerId.trim();
      if (privateKeyPath.trim()) input.privateKeyPath = privateKeyPath.trim();
      const updated = await saveAppleMobileSetup(input);
      onSaved(updated);
      onOpenChange(false);
      toast("Apple mobile saved");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not save Apple mobile",
      );
    }
    setSaving(false);
  }

  const keyPlaceholder = status.credentials.keyId
    ? "Configured. Leave blank to keep it"
    : "ABC123DEFG";
  const issuerPlaceholder = status.credentials.issuerId
    ? "Configured. Leave blank to keep it"
    : "00000000-0000-0000-0000-000000000000";
  const privateKeyPlaceholder = status.credentials.privateKeyPath
    ? "Configured. Leave blank to keep it"
    : "/protected/apple/AuthKey_ABC123DEFG.p8";

  return (
    <Modal.Root open={open} onOpenChange={onOpenChange}>
      <Modal.Content width="2xl">
        <Modal.Header
          title={
            <span {...stylex.props(styles.dialogTitle)}>
              <IconTile name="apple-mobile" size={28} />
              Apple mobile
            </span>
          }
          description="Build Swift apps without credentials, then add a tightly restricted release connection when this Mac is ready."
        />

        <div {...stylex.props(styles.body)}>
          {error ? <InlineAlert>{error}</InlineAlert> : null}

          <SettingsSection
            className={stylex.props(styles.panel, styles.panelStack).className}
          >
            <div {...stylex.props(styles.toggleRow)}>
              <div {...stylex.props(styles.toggleText)}>
                <div {...stylex.props(styles.title)}>Development builds</div>
                <div
                  {...sx(
                    [styles.supporting, styles.toggleDescription],
                    SELECTABLE,
                  )}
                >
                  Credential-free tests, unsigned builds, and xtool development
                  IPAs.
                </div>
              </div>
              <Switch
                checked={buildEnabled}
                onCheckedChange={setBuildEnabled}
                disabled={saving}
                aria-label="Enable Apple mobile development builds"
              />
            </div>
          </SettingsSection>

          <SettingsSection
            className={stylex.props(styles.panel, styles.panelStack).className}
          >
            <div {...stylex.props(styles.toggleRow)}>
              <div {...stylex.props(styles.toggleText)}>
                <div {...stylex.props(styles.title)}>
                  Ad-hoc and TestFlight releases
                </div>
                <div
                  {...sx(
                    [styles.supporting, styles.toggleDescription],
                    SELECTABLE,
                  )}
                >
                  Xcode signing behind a reviewed, commit-bound release plan.
                </div>
              </div>
              <Switch
                checked={releaseEnabled}
                onCheckedChange={setReleaseEnabled}
                disabled={saving || !status.host.releaseCapable}
                aria-label="Enable Apple mobile release tools"
              />
            </div>

            {!status.host.releaseCapable ? (
              <InlineAlert>
                Release tools require Xcode on this Mac. Development builds can
                still use SwiftPM or xtool.
              </InlineAlert>
            ) : null}

            {releaseEnabled ? (
              <div {...stylex.props(styles.fields)}>
                <SettingsField>
                  Apple Developer Team ID
                  <Input
                    value={teamId}
                    onChange={(event) => setTeamId(event.target.value)}
                    placeholder="TEAM123456"
                    disabled={saving}
                    autoComplete="off"
                  />
                </SettingsField>
                <SettingsField>
                  App Store Connect key ID
                  <Input
                    value={keyId}
                    onChange={(event) => setKeyId(event.target.value)}
                    placeholder={keyPlaceholder}
                    disabled={saving}
                    autoComplete="off"
                  />
                </SettingsField>
                <SettingsField>
                  App Store Connect issuer ID
                  <Input
                    value={issuerId}
                    onChange={(event) => setIssuerId(event.target.value)}
                    placeholder={issuerPlaceholder}
                    disabled={saving}
                    autoComplete="off"
                  />
                </SettingsField>
                <SettingsField>
                  Private key path
                  <Input
                    value={privateKeyPath}
                    onChange={(event) => setPrivateKeyPath(event.target.value)}
                    placeholder={privateKeyPlaceholder}
                    disabled={saving}
                    autoComplete="off"
                  />
                </SettingsField>
                <SettingsField
                  className={stylex.props(styles.wideField).className}
                >
                  People allowed to release
                  <Input
                    value={allowedUsers}
                    onChange={(event) => setAllowedUsers(event.target.value)}
                    placeholder={
                      teamNames.length ? teamNames.join(", ") : "Alice, Bob"
                    }
                    disabled={saving}
                    autoComplete="off"
                  />
                </SettingsField>
              </div>
            ) : null}
          </SettingsSection>

          <SettingsSection className={stylex.props(styles.panel).className}>
            <div {...stylex.props(styles.title)}>
              Before the first ad-hoc build
            </div>
            <ul {...stylex.props(styles.checklist)}>
              <ReadinessRow ready={status.host.releaseCapable}>
                Xcode and its command-line tools are installed on this Mac.
              </ReadinessRow>
              <ReadinessRow>
                Apple Developer Program enrollment and agreements are active.
              </ReadinessRow>
              <ReadinessRow>
                An Apple Distribution certificate and private key are available
                in this Mac&rsquo;s Keychain.
              </ReadinessRow>
              <ReadinessRow>
                Target device UDIDs are registered in the Apple Developer
                portal.
              </ReadinessRow>
              <ReadinessRow>
                The App Store Connect API key can manage certificates,
                identifiers, and profiles.
              </ReadinessRow>
            </ul>
            <LinkChips
              links={[
                {
                  label: "App Store Connect API keys",
                  url: "https://appstoreconnect.apple.com/access/integrations/api",
                },
                {
                  label: "Certificates",
                  url: "https://developer.apple.com/account/resources/certificates/list",
                },
                {
                  label: "Devices",
                  url: "https://developer.apple.com/account/resources/devices/list",
                },
              ]}
            />
            <p {...stylex.props(styles.footnote)}>
              The private key must be mode 0600 and outside the app project.
              Releases run without a separate approval step. They cannot submit
              for App Review or publish an app.
            </p>
          </SettingsSection>
        </div>

        <Modal.Footer>
          <Modal.Close render={<Button disabled={saving}>Cancel</Button>} />
          <Button
            variant="primary"
            onClick={() => void save()}
            disabled={saving}
          >
            {saving ? "Saving…" : "Save"}
          </Button>
        </Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
}

export function AppleMobileIntegration({ teamNames }: { teamNames: string[] }) {
  const [status, setStatus] = useState<AppleMobileSetupStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let active = true;
    fetchAppleMobileSetup()
      .then((next) => {
        if (active) setStatus(next);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!status) {
    return failed ? (
      <InlineAlert>Couldn&rsquo;t load Apple mobile setup.</InlineAlert>
    ) : (
      <LoadingState placement="row">Loading Apple mobile…</LoadingState>
    );
  }

  const tone = status.releaseEnabled
    ? "on"
    : status.buildEnabled
      ? "warn"
      : "off";
  const label = status.releaseEnabled
    ? "Build and release ready"
    : status.buildEnabled
      ? "Development only"
      : "Off";

  return (
    <>
      <div {...stylex.props(styles.row)}>
        <IconTile name="apple-mobile" size={30} />
        <div {...stylex.props(styles.rowText)}>
          <div {...stylex.props(styles.rowHead)}>
            {/* data-setting-title: Settings sets a title's compact leading
                through it. */}
            <div data-setting-title="" {...stylex.props(styles.rowTitle)}>
              Apple mobile
            </div>
            {tone !== "off" && <StateChip tone={tone} label={label} />}
          </div>
          <p {...sx([styles.supporting, styles.rowDescription], SELECTABLE)}>
            iOS builds and TestFlight releases.
          </p>
        </div>
        <Button size="sm" xstyle={styles.end} onClick={() => setOpen(true)}>
          {tone === "off" ? "Set up" : "Configure"}
        </Button>
      </div>
      <AppleMobileSetupDialog
        open={open}
        status={status}
        teamNames={teamNames}
        onOpenChange={setOpen}
        onSaved={setStatus}
      />
    </>
  );
}
