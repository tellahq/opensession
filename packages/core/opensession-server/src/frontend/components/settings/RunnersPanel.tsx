import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from "react";
import {
  bootstrapRunner,
  createRunnerPairing,
  fetchRunnerBootstrapTargets,
  fetchRunners,
  revokeRunner,
  updateRunner,
  type RunnerBootstrapTarget,
  type RunnerInfo,
} from "../../lib/api/runners";
import { Button } from "../../ui/button";
import { Field, Input } from "../../ui/input";
import { Modal } from "../../ui/modal";
import { OptionSelect } from "../../ui/select";
import { Switch } from "../../ui/switch";
import { toast } from "../../ui/toast";
import {
  SettingCard,
  SettingCardSkeleton,
  SettingsGroupLabel,
  SettingsHeader,
  SettingsPanel,
} from "../../ui/settings";
import { GlyphTile } from "../GlyphTile";
import { IconServer } from "../icons";
import { clockOptions } from "../../lib/time";
import * as stylex from "@stylexjs/stylex";
import { sx } from "../../ui/sx";
import {
  color,
  controlHeight,
  corner,
  font,
  leading,
  media,
  radius,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { settingsMedia, settingsSize } from "../../lib/settings.stylex";

const stateStyle = stylex.create({
  online: { backgroundColor: color.greenSoft, color: color.green },
  busy: { backgroundColor: color.yellowSoft, color: color.yellow },
  offline: { backgroundColor: color.hover, color: color.dim },
  maintenance: { backgroundColor: color.hover, color: color.dim },
});

function resourceSummary(runner: RunnerInfo): string {
  const values = [
    runner.resources?.cpuCores
      ? `${runner.resources.cpuCores} cores`
      : undefined,
    runner.resources?.memoryGb ? `${runner.resources.memoryGb} GB` : undefined,
    runner.resources?.gpu?.model
      ? `${runner.resources.gpu.model}${runner.resources.gpu.vramGb ? ` · ${runner.resources.gpu.vramGb} GB VRAM` : ""}`
      : undefined,
  ].filter(Boolean);
  return values.join(" · ") || "No resource inventory yet";
}

function pairingCommand(code: string): string {
  return `opensession runner connect --server ${location.origin} --code ${code}`;
}

export function RunnersPanel() {
  const [runners, setRunners] = useState<RunnerInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [pairing, setPairing] = useState<{
    code: string;
    expiresAt: number;
  } | null>(null);
  const [connectChoice, setConnectChoice] = useState<
    "choices" | "ssh" | "kubernetes" | null
  >(null);
  const [bootstrapTargets, setBootstrapTargets] = useState<{
    ssh: RunnerBootstrapTarget[];
    kubernetes: RunnerBootstrapTarget[];
  }>({ ssh: [], kubernetes: [] });
  const [bootstrapTargetId, setBootstrapTargetId] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    await (async () => {
      const data = await fetchRunners();
      setRunners(data.runners);
    })()
      .catch(async (error) => {
        toast(
          error instanceof Error ? error.message : "Failed to load Runners",
          { variant: "error" },
        );
      })
      .finally(async () => {
        setLoading(false);
      });
  };

  useEffect(() => {
    void load();
  }, []);

  const pair = async () => {
    await (async () => {
      setPairing(await createRunnerPairing());
      setConnectChoice(null);
    })().catch(async (error) => {
      toast(
        error instanceof Error ? error.message : "Could not create pairing",
        { variant: "error" },
      );
    });
  };
  const chooseBootstrap = async (kind: "ssh" | "kubernetes") => {
    await (async () => {
      const targets = await fetchRunnerBootstrapTargets();
      setBootstrapTargets(targets);
      setBootstrapTargetId(targets[kind][0]?.id || "");
      setConnectChoice(kind);
    })().catch(async (error) => {
      toast(
        error instanceof Error
          ? error.message
          : "Could not load Runner connection options",
        { variant: "error" },
      );
    });
  };
  const startBootstrap = async () => {
    if (!connectChoice || connectChoice === "choices" || !bootstrapTargetId)
      return;
    await (async () => {
      const result = await bootstrapRunner(connectChoice, bootstrapTargetId);
      setConnectChoice(null);
      toast(
        `${result.target} is connecting. It appears here when its Runner channel is online.`,
        { variant: "success" },
      );
      void load();
    })().catch(async (error) => {
      toast(
        error instanceof Error
          ? error.message
          : "Could not start Runner migration",
        { variant: "error" },
      );
    });
  };
  const copy = async () => {
    if (!pairing) return;
    await (async () => {
      await navigator.clipboard.writeText(pairingCommand(pairing.code));
      toast("Pairing command copied", { variant: "success" });
    })().catch(async () => {
      toast("Copy the command from this page", { variant: "error" });
    });
  };
  const change = async (
    runner: RunnerInfo,
    patch: Parameters<typeof updateRunner>[1],
  ) => {
    setBusyId(runner.id);
    setBusyId(runner.id);
    const updated = await updateRunner(runner.id, patch)
      .then((next) => {
        setRunners((items) =>
          items.map((item) => (item.id === next.id ? next : item)),
        );
        return true;
      })
      .catch((error) => {
        toast(
          error instanceof Error ? error.message : "Could not update Runner",
          { variant: "error" },
        );
        return false;
      })
      .finally(() => setBusyId(null));
    return updated;
  };
  const revoke = async (runner: RunnerInfo) => {
    if (
      !confirm(
        `Revoke ${runner.label || runner.name}? It disconnects immediately.`,
      )
    )
      return;
    setBusyId(runner.id);
    await (async () => {
      await revokeRunner(runner.id);
      setRunners((items) => items.filter((item) => item.id !== runner.id));
    })()
      .catch(async (error) => {
        toast(
          error instanceof Error ? error.message : "Could not revoke Runner",
          { variant: "error" },
        );
      })
      .finally(async () => {
        setBusyId(null);
      });
  };

  return (
    <SettingsPanel>
      <SettingsHeader
        title="Runners"
        actions={
          <Button size="sm" onClick={() => setConnectChoice("choices")}>
            Add Runner
          </Button>
        }
      />
      {connectChoice === "choices" && (
        <div {...stylex.props(styles.setupCard)}>
          <div {...sx(styles.setupTitle, "settings-title")}>
            Connect a Runner
          </div>
          <p {...stylex.props(styles.setupCopy)}>
            Choose the machine path first. Runners are trusted computers, not
            isolated Sandboxes.
          </p>
          <div {...stylex.props(styles.setupOptions)}>
            <Button size="sm" onClick={() => void pair()}>
              Connect on this machine
            </Button>
            <Button
              size="sm"
              variant="soft"
              onClick={() => void chooseBootstrap("ssh")}
            >
              Migrate SSH machine
            </Button>
            <Button
              size="sm"
              variant="soft"
              onClick={() => void chooseBootstrap("kubernetes")}
            >
              Connect Kubernetes GPU
            </Button>
          </div>
          <Button
            xstyle={styles.setupButton}
            size="sm"
            variant="ghost"
            onClick={() => setConnectChoice(null)}
          >
            Cancel
          </Button>
        </div>
      )}
      {(connectChoice === "ssh" || connectChoice === "kubernetes") && (
        <div {...stylex.props(styles.setupCard)}>
          <div {...sx(styles.setupTitle, "settings-title")}>
            {connectChoice === "ssh"
              ? "Migrate an SSH machine"
              : "Connect a Kubernetes GPU Runner"}
          </div>
          <p {...stylex.props(styles.setupCopy)}>
            Select a preconfigured operator target. The migration installs and
            starts only the Runner service, then the machine connects outbound.
          </p>
          {bootstrapTargets[connectChoice].length ? (
            <>
              <OptionSelect
                label="Operator target"
                value={bootstrapTargetId}
                options={bootstrapTargets[connectChoice].map((target) => ({
                  value: target.id,
                  label: `${target.label} · ${target.host ? `${target.user}@${target.host}:${target.port}` : `${target.context} / ${target.namespace} / ${target.workload}`}`,
                }))}
                onChange={setBootstrapTargetId}
              />
              <div {...stylex.props(styles.setupActions)}>
                <Button size="sm" onClick={() => void startBootstrap()}>
                  Connect
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setConnectChoice("choices")}
                >
                  Back
                </Button>
              </div>
            </>
          ) : (
            <>
              <p {...stylex.props(styles.setupNote)}>
                No configured {connectChoice === "ssh" ? "SSH" : "Kubernetes"}{" "}
                targets are available.
              </p>
              <Button
                xstyle={styles.setupButton}
                size="sm"
                variant="ghost"
                onClick={() => setConnectChoice("choices")}
              >
                Back
              </Button>
            </>
          )}
        </div>
      )}

      {pairing && (
        <div {...stylex.props(styles.setupCard)}>
          <div {...sx(styles.setupTitle, "settings-title")}>
            Connect on this machine
          </div>
          <p {...stylex.props(styles.setupCopy)}>
            Run this once on the computer. It detects capabilities and opens a
            reconnecting Runner channel.
          </p>
          <div {...stylex.props(styles.row)}>
            <Input
              readOnly
              aria-label="Pairing command"
              value={pairingCommand(pairing.code)}
              {...stylex.props(styles.pairingCommand)}
            />
            <Button onClick={() => void copy()}>Copy</Button>
            <Button variant="ghost" onClick={() => setPairing(null)}>
              Done
            </Button>
          </div>
          <p {...stylex.props(styles.pairingHint)}>
            This one-time code expires at{" "}
            {new Date(pairing.expiresAt).toLocaleTimeString([], clockOptions())}
            .
          </p>
          <p {...stylex.props(styles.pairingExpiry)}>
            New machine? Install the command first: install.sh on macOS and
            Linux, install.ps1 on Windows.
          </p>
        </div>
      )}

      <SettingsGroupLabel
        actions={
          <Button size="sm" variant="ghost" onClick={() => void load()}>
            Refresh
          </Button>
        }
      >
        Connected
      </SettingsGroupLabel>
      {loading ? (
        <SettingCardSkeleton rows={3} icon={40} label="Loading Runners" />
      ) : !runners.length ? (
        <SettingCard>
          <div {...stylex.props(styles.intro)}>
            <div {...sx(styles.introTitle, "settings-title")}>
              No Runners connected
            </div>
            <p {...stylex.props(styles.introCopy)}>
              Choose a computer, connect it with a pairing command, then choose
              its permissions.
            </p>
          </div>
        </SettingCard>
      ) : (
        <div {...stylex.props(styles.runners)}>
          {runners.map((runner) => (
            <RunnerRow
              key={runner.id}
              runner={runner}
              busy={busyId === runner.id}
              onChange={change}
              onRevoke={revoke}
            />
          ))}
        </div>
      )}
    </SettingsPanel>
  );
}

type RunnerChange = (
  runner: RunnerInfo,
  patch: Parameters<typeof updateRunner>[1],
) => Promise<boolean>;

function RunnerIcon() {
  return <GlyphTile tone="indigo" size={40} glyph={<IconServer />} />;
}

function RunnerRow({
  runner,
  busy,
  onChange,
  onRevoke,
}: {
  runner: RunnerInfo;
  busy: boolean;
  onChange: RunnerChange;
  onRevoke: (runner: RunnerInfo) => void;
}) {
  const [editing, setEditing] = useState(false);
  // Focus the first field rather than letting Base UI land on the ✕, which
  // opens the dialog with its close button ringed.
  const labelRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <SettingCard>
        <div {...stylex.props(styles.runner)}>
          <div {...stylex.props(styles.runnerLead)}>
            <RunnerIcon />
            <div {...stylex.props(styles.runnerText)}>
              <div {...stylex.props(styles.row)}>
                <span {...sx(styles.setupTitle, "settings-title")}>
                  {runner.label || runner.name}
                </span>
                <span {...stylex.props(styles.state, stateStyle[runner.state])}>
                  {runner.state}
                </span>
              </div>
              <div {...stylex.props(styles.runnerDescription)}>
                {runner.platform} · {runner.arch} · {resourceSummary(runner)}
              </div>
              {runner.workload && (
                <div {...stylex.props(styles.runnerResources)}>
                  Working:{" "}
                  {runner.workload.operation ||
                    runner.workload.sessionId ||
                    "session work"}
                </div>
              )}
              <div {...stylex.props(styles.runnerFacts)}>
                {runner.capabilities.toolchains.length > 0 && (
                  <div>{runner.capabilities.toolchains.join(" · ")}</div>
                )}
                {runner.resources?.localInference?.length ? (
                  <div>
                    Local inference:{" "}
                    {runner.resources.localInference
                      .map(
                        (runtime) =>
                          `${runtime.runtime}${runtime.models.length ? ` (${runtime.models.join(", ")})` : ""}`,
                      )
                      .join(" · ")}
                  </div>
                ) : null}
                {runner.migration?.kind === "kubernetes" && (
                  <div>
                    Kubernetes · {runner.migration.context} /{" "}
                    {runner.migration.namespace} / {runner.migration.workload}
                  </div>
                )}
                {runner.aws && (
                  <div
                    {...stylex.props(styles.truncate)}
                    title={runner.aws.roleArn}
                  >
                    AWS role · {runner.aws.roleArn}
                  </div>
                )}
              </div>
            </div>
          </div>
          <div {...stylex.props(styles.runnerActions)}>
            <Button size="sm" onClick={() => setEditing(true)}>
              Configure
            </Button>
          </div>
        </div>
      </SettingCard>
      <Modal.Root open={editing} onOpenChange={setEditing}>
        {/* The form is a child so Base UI's portal remounts it on every open,
           which re-reads the current runner instead of showing edits staged
           against a Runner that has since reported new state. */}
        <Modal.Content initialFocus={labelRef}>
          <RunnerDetails
            runner={runner}
            busy={busy}
            labelRef={labelRef}
            onChange={onChange}
            onRevoke={onRevoke}
            onSaved={() => setEditing(false)}
          />
        </Modal.Content>
      </Modal.Root>
    </>
  );
}

function RunnerDetails({
  runner,
  busy,
  labelRef,
  onChange,
  onRevoke,
  onSaved,
}: {
  runner: RunnerInfo;
  busy: boolean;
  labelRef: RefObject<HTMLInputElement | null>;
  onChange: RunnerChange;
  onRevoke: (runner: RunnerInfo) => void;
  onSaved: () => void;
}) {
  const [label, setLabel] = useState(runner.label || "");
  const [tags, setTags] = useState(runner.capabilities.tags.join(", "));
  const [users, setUsers] = useState(runner.allowedUsers.join(", "));
  const [repos, setRepos] = useState(runner.allowedRepos.join(", "));
  const [maintenance, setMaintenance] = useState(Boolean(runner.maintenance));
  const [commands, setCommands] = useState(runner.permissions.commands);
  const [inferenceModels, setInferenceModels] = useState(
    runner.localInferencePolicy?.allowedModels.join(", ") || "",
  );
  const [inferenceEnabled, setInferenceEnabled] = useState(
    Boolean(runner.localInferencePolicy?.enabled),
  );
  const [awsRoleArn, setAwsRoleArn] = useState(runner.aws?.roleArn || "");
  const [awsExternalId, setAwsExternalId] = useState(
    runner.aws?.externalId || "",
  );
  const inference = Boolean(runner.resources?.localInference?.length);
  // Every field commits on Save, the switches included: a dialog with its own
  // Save button that also applies two of its controls the moment they move
  // leaves Cancel meaning different things in one form.
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const roleArn = awsRoleArn.trim();
    const patch: Parameters<typeof updateRunner>[1] = {
      label: label.trim() || undefined,
      capabilities: { tags: list(tags) },
      allowedUsers: list(users),
      allowedRepos: list(repos),
      maintenance,
      permissions: { commands },
      // An emptied ARN removes the role; the server validates the ARN shape.
      aws: roleArn
        ? { roleArn, externalId: awsExternalId.trim() || undefined }
        : null,
    };
    if (inference) {
      patch.localInferencePolicy = {
        enabled: inferenceEnabled,
        allowedUsers: list(users),
        allowedModels: list(inferenceModels),
        allowedTasks: ["chat", "embedding", "image", "video"],
      };
    }
    const saved = await onChange(runner, patch);
    if (saved) onSaved();
  };
  return (
    <>
      <Modal.Header
        title={runner.label || runner.name}
        description={
          <>
            <span
              {...stylex.props(styles.capitalize, stateStyle[runner.state])}
            >
              {runner.state}
            </span>{" "}
            · {runner.platform} · {runner.arch} · {resourceSummary(runner)}
          </>
        }
      />
      {/* Every field here is a comma-separated LIST, and a list clips in a
		    half-dialog column (the same reason SetupTeam runs its email and
		    alias full width). So none of them pair up, and the dialog keeps the
		    standard width rather than widening to fit a grid. */}
      {/* Below the title every line in this dialog is 13px, so hierarchy can
		    only come from grouping. The three zones are what the fields
		    actually are: what the Runner is called, who may use it, and what
		    it is doing. 20px between them against 12px inside. */}
      <form
        {...stylex.props(styles.form)}
        onSubmit={(event) => void save(event)}
      >
        <div {...stylex.props(styles.fields)}>
          <Field label="Label">
            <Input
              ref={labelRef}
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              placeholder={runner.name}
              spellCheck={false}
            />
          </Field>
          <Field label="Tags" title="Comma-separated.">
            <Input
              value={tags}
              onChange={(event) => setTags(event.target.value)}
              placeholder="No tags"
              autoCapitalize="none"
              spellCheck={false}
            />
          </Field>
        </div>
        <div {...stylex.props(styles.fields)}>
          <Field
            label="Allowed people"
            title="Comma-separated. Blank means every workspace member."
          >
            <Input
              value={users}
              onChange={(event) => setUsers(event.target.value)}
              placeholder="All workspace members"
              autoCapitalize="none"
              spellCheck={false}
            />
          </Field>
          <Field
            label="Allowed repositories"
            title="Comma-separated. Blank means every repository."
          >
            <Input
              value={repos}
              onChange={(event) => setRepos(event.target.value)}
              placeholder="All repositories"
              autoCapitalize="none"
              spellCheck={false}
            />
          </Field>
          {inference ? (
            <Field label="Allowed local models" title="Comma-separated.">
              <Input
                value={inferenceModels}
                onChange={(event) => setInferenceModels(event.target.value)}
                placeholder="Model names"
                autoCapitalize="none"
                spellCheck={false}
              />
            </Field>
          ) : null}
        </div>
        {/* What runs on the Runner may reach in AWS. The host assumes this
		    role and hands the Runner the role session only, so blank means
		    no AWS credentials from Open Session at all. */}
        <div {...stylex.props(styles.fields)}>
          <Field
            label="AWS role ARN"
            title="Runs on this Runner get a session for this IAM role, assumed by the Open Session host. Blank means no AWS credentials."
          >
            <Input
              value={awsRoleArn}
              onChange={(event) => setAwsRoleArn(event.target.value)}
              placeholder="arn:aws:iam::123456789012:role/name"
              autoCapitalize="none"
              spellCheck={false}
              {...stylex.props(styles.monoInput)}
            />
          </Field>
          <Field
            label="AWS external ID"
            title="Optional. Sent with the AssumeRole call when the role's trust policy requires one."
          >
            <Input
              value={awsExternalId}
              onChange={(event) => setAwsExternalId(event.target.value)}
              placeholder="None"
              autoCapitalize="none"
              spellCheck={false}
              disabled={!awsRoleArn.trim()}
            />
          </Field>
        </div>
        {/* Label left, control right: the shape every toggle in settings
			    already has, so two of them read as a list rather than as pairs
			    floating in a row. */}
        <div {...stylex.props(styles.column)}>
          <SwitchRow
            label="Maintenance"
            checked={maintenance}
            onChange={setMaintenance}
            disabled={busy}
          />
          <SwitchRow
            label="Commands"
            checked={commands}
            onChange={setCommands}
            disabled={busy}
          />
          {inference ? (
            <SwitchRow
              label="Local inference"
              checked={inferenceEnabled}
              onChange={setInferenceEnabled}
              disabled={busy}
            />
          ) : null}
        </div>
        <Modal.Footer>
          <Button
            variant="danger"
            onClick={() => onRevoke(runner)}
            disabled={busy}
          >
            Revoke
          </Button>
          <span {...stylex.props(styles.spacer)} />
          <Modal.Close
            render={
              <Button variant="ghost" disabled={busy}>
                Cancel
              </Button>
            }
          />
          <Button variant="primary" type="submit" disabled={busy}>
            Save
          </Button>
        </Modal.Footer>
      </form>
    </>
  );
}

function SwitchRow({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled: boolean;
}) {
  // `text-dim`, matching Field's label: both name a control, so both are
  // chrome. Two label colours at one size in one dialog reads as arbitrary,
  // and it is the values (the typed text, the lit switch) that should carry.
  return (
    <label {...stylex.props(styles.field)}>
      {label}
      <Switch
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled}
      />
    </label>
  );
}

function list(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

const styles = stylex.create({
  capitalize: { textTransform: "capitalize" },
  setupCard: {
    marginInline: space.s16,
    marginBottom: space.s16,
    borderRadius: radius.lg,
    backgroundColor: color.raised,
    padding: space.s16,
    ["cornerShape"]: corner.squircle,
  },
  setupTitle: {
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  setupCopy: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    marginTop: space.s4,
    marginBottom: space.s12,
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  setupOptions: {
    display: "grid",
    gap: space.s8,
    gridTemplateColumns: {
      default: "repeat(3, minmax(0, 1fr))",
      [media.small]: "none",
    },
  },
  setupButton: {
    marginTop: space.s12,
  },
  setupActions: {
    marginTop: space.s12,
    display: "flex",
    gap: space.s8,
  },
  setupNote: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    marginBottom: 0,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  row: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s8,
  },
  pairingCommand: {
    minWidth: 0,
    flex: 1,
    fontFamily: font.mono,
    // Over Input's own type, at both widths (settingsMedia.over).
    fontSize: {
      default: null,
      [settingsMedia.over]: { default: text.label, [media.phone]: text.label },
    },
    lineHeight: { default: null, [settingsMedia.over]: leading.small },
  },
  pairingHint: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    marginTop: space.s8,
    marginBottom: 0,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
  pairingExpiry: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    marginTop: space.s4,
    marginBottom: 0,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
  intro: {
    paddingInline: space.s20,
    paddingBlock: space.s20,
  },
  introTitle: {
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    color: color.fg,
  },
  introCopy: {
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
  runners: {
    display: "grid",
    gap: space.s12,
  },
  runner: {
    display: "grid",
    gridTemplateColumns: {
      default: `minmax(0, 1fr) ${settingsSize.hostAction}`,
      [media.desktop]: `minmax(0, 1fr) ${settingsSize.hostActionDesktop}`,
    },
    columnGap: space.s16,
    paddingInline: space.s20,
    paddingBlock: space.s16,
  },
  runnerLead: {
    gridColumnStart: 1,
    gridRowStart: 1,
    display: "flex",
    minWidth: 0,
    alignItems: "flex-start",
    gap: space.s12,
  },
  runnerText: {
    minWidth: 0,
    flex: 1,
  },
  state: {
    borderRadius: radius.pill,
    ["cornerShape"]: "round",
    paddingInline: space.s8,
    paddingBlock: space.s2,
    fontSize: text.meta,
    fontWeight: weight.medium,
    textTransform: "capitalize",
  },
  runnerDescription: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    marginTop: space.s4,
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  runnerResources: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    marginTop: space.s8,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  runnerFacts: {
    marginTop: space.s8,
    display: "grid",
    gap: space.s2,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  runnerActions: {
    gridColumnStart: 2,
    gridRowStart: 1,
    display: "flex",
    justifyContent: "flex-end",
    alignSelf: "flex-start",
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: space.s20,
  },
  fields: {
    display: "flex",
    flexDirection: "column",
    gap: space.s12,
  },
  monoInput: {
    fontFamily: font.mono,
    // Over Input's own type, at both widths (settingsMedia.over).
    fontSize: {
      default: null,
      [settingsMedia.over]: { default: text.label, [media.phone]: text.label },
    },
    lineHeight: { default: null, [settingsMedia.over]: leading.small },
  },
  column: {
    display: "flex",
    flexDirection: "column",
  },
  spacer: {
    flex: 1,
  },
  field: {
    display: "flex",
    minHeight: controlHeight.lg,
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s16,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.dim,
  },
});
