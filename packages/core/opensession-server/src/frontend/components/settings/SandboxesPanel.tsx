import { useEffect, useRef, useState } from "react";
import { useRememberedHeight } from "../../hooks/useRememberedHeight";
import type {
  SandboxConnectionInfo,
  SandboxHostSetting,
  SandboxOperationInfo,
} from "../../lib/api";
import type { SandboxConnectionsResponse } from "../../lib/api/sandboxes";
import type {
  SandboxEnvironmentInfo,
  SandboxMachineSettings,
} from "../../lib/api/sandboxes";
import {
  connectSandbox,
  disconnectSandbox,
  fetchSandboxEnvironments,
  fetchSandboxConnections,
  rebuildSandboxEnvironment,
  setSandboxKeepReady,
  testSandboxConnection,
  updateSandboxConnection,
} from "../../lib/api/sandboxes";
import { fetchRunners, type RunnerInfo } from "../../lib/api/runners";
import { errorMessage } from "../../lib/error-message";
import { Button } from "../../ui/button";
import { Field, Input, Select } from "../../ui/input";
import { Modal } from "../../ui/modal";
import {
  SettingCard,
  SettingCardSkeleton,
  SettingsGroupLabel,
  SettingsHeader,
  SettingsHint,
  SettingsPanel,
} from "../../ui/settings";
import { InlineAlert } from "../../ui/state";
import { Badge } from "../../ui/badge";
import { Switch } from "../../ui/switch";
import { toast } from "../../ui/toast";
import { IconX } from "../icons";
import { WorkspaceSandboxDefaults } from "./SandboxDefaults";
import { SandboxProviderLogo } from "./SandboxProviderLogo";
import { SandboxSleepSettings } from "./SandboxSleepSettings";
import * as stylex from "@stylexjs/stylex";
import {
  color,
  controlHeight,
  corner,
  leading,
  media,
  motion,
  radius,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { settingsMedia, settingsSize } from "../../lib/settings.stylex";

const PROVIDERS: Array<{
  id: SandboxConnectionInfo["provider"];
  label: string;
  description: string;
}> = [
  {
    id: "daytona",
    label: "Daytona",
    description: "Linux workspaces in your Daytona account.",
  },
  {
    id: "box",
    label: "Boat",
    description: "Linux VMs in your Boat account.",
  },
  {
    id: "tart",
    label: "Mac VM",
    description: "macOS VMs with Xcode on a Mac Runner.",
  },
  {
    id: "usecomputer",
    label: "use.computer",
    description: "macOS VMs with Xcode on reserved Mac minis.",
  },
  {
    id: "modal",
    label: "Modal",
    description: "Linux containers with optional GPUs.",
  },
];

/** Apple allows two macOS guests per host; the server's default. */
const DEFAULT_MAX_VMS = 2;

/** The Macs a Mac VM connection may use, with the older single-host form
 *  folded in. */
function macHostsOf(
  settings: SandboxConnectionInfo["settings"],
): SandboxHostSetting[] {
  if (settings.hosts?.length) return settings.hosts;
  if (!settings.runner) return [];
  const host: SandboxHostSetting = { runner: settings.runner };
  if (settings.maxVms) host.maxVms = settings.maxVms;
  return [host];
}

interface MacHostRow {
  runner: string;
  maxVms: string;
}

/** One row per Mac: which paired Runner, and how many VMs it may run. A
 *  Runner can appear once; the last row cannot be removed. */
function MacHostsEditor({
  hosts,
  onChange,
  runners,
}: {
  hosts: MacHostRow[];
  onChange: (next: MacHostRow[]) => void;
  runners: RunnerInfo[] | null;
}) {
  const unused = (runners || []).filter(
    (candidate) => !hosts.some((row) => row.runner === candidate.name),
  );
  const update = (index: number, patch: Partial<MacHostRow>) =>
    onChange(hosts.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  return (
    <div {...stylex.props(styles.hosts)}>
      <div {...stylex.props(styles.hostsHead)}>
        <span {...stylex.props(styles.hostsTitle)}>Mac hosts</span>
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            onChange([...hosts, { runner: unused[0]?.name || "", maxVms: "" }])
          }
          disabled={!unused.length}
        >
          Add Mac
        </Button>
      </div>
      {!runners?.length && (
        <p {...stylex.props(styles.copy)}>
          {runners === null
            ? "Loading Runners…"
            : "No macOS Runner is paired yet. Pair a Mac under Settings > Runners first."}
        </p>
      )}
      {hosts.map((row, index) => (
        <div key={index} {...stylex.props(styles.host)}>
          <Select
            aria-label="Mac host"
            value={row.runner}
            onChange={(event) => update(index, { runner: event.target.value })}
            disabled={!runners?.length}
          >
            {!row.runner && <option value="">Choose a Mac</option>}
            {(runners || []).map((candidate) => (
              <option
                key={candidate.id}
                value={candidate.name}
                disabled={
                  candidate.name !== row.runner &&
                  hosts.some((other) => other.runner === candidate.name)
                }
              >
                {candidate.name}
                {candidate.state !== "online" ? " (offline)" : ""}
              </option>
            ))}
          </Select>
          <Input
            aria-label="Max VMs"
            type="number"
            min="1"
            max="8"
            value={row.maxVms}
            onChange={(event) => update(index, { maxVms: event.target.value })}
            placeholder={String(DEFAULT_MAX_VMS)}
          />
          <Button
            variant="ghost"
            icon={<IconX size={20} />}
            aria-label="Remove Mac"
            onClick={() => onChange(hosts.filter((_, i) => i !== index))}
            disabled={hosts.length === 1}
          />
        </div>
      ))}
      <p {...stylex.props(styles.note)}>
        Max VMs is per Mac; Apple allows two macOS guests on one host. New
        sessions go to the Mac with the most free slots.
      </p>
    </div>
  );
}

const STATE_LABEL: Record<SandboxConnectionInfo["state"], string> = {
  not_configured: "Not configured",
  checking: "Checking",
  ready: "Ready",
  needs_attention: "Needs attention",
  disabled: "Disabled",
};

function statusTone(
  state: SandboxConnectionInfo["state"],
): "success" | "danger" | "accent" | "neutral" {
  if (state === "ready") return "success";
  if (state === "needs_attention") return "danger";
  if (state === "checking") return "accent";
  return "neutral";
}

function latestOperation(
  provider: SandboxConnectionInfo["provider"],
  operations: SandboxOperationInfo[],
): SandboxOperationInfo | undefined {
  return operations.find(
    (operation) =>
      operation.provider === provider && operation.kind === "qualification",
  );
}

function providerLabel(provider: SandboxConnectionInfo["provider"]): string {
  return (
    PROVIDERS.find((candidate) => candidate.id === provider)?.label || provider
  );
}

function machineSummary(environment: SandboxEnvironmentInfo): string {
  const settings = environment.settings;
  if (!settings || !Object.keys(settings).length) {
    return "Provider defaults";
  }
  return [
    settings.cpu ? `${settings.cpu} vCPU` : undefined,
    settings.memoryMb
      ? `${settings.memoryMb >= 1024 ? `${settings.memoryMb / 1024} GB` : `${settings.memoryMb} MB`} memory`
      : undefined,
    settings.diskGb ? `${settings.diskGb} GB disk` : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
}

type MachineProfile = {
  id: string;
  label: string;
  detail: string;
  settings: SandboxMachineSettings;
};

const MACHINE_PROFILES: Record<
  SandboxConnectionInfo["provider"],
  MachineProfile[]
> = {
  tart: [
    {
      id: "small",
      label: "Small",
      detail: "2 CPU · 4 GB",
      settings: { cpu: 2, memoryMb: 4096 },
    },
    {
      id: "medium",
      label: "Medium",
      detail: "4 CPU · 6 GB",
      settings: { cpu: 4, memoryMb: 6144 },
    },
    {
      id: "large",
      label: "Large",
      detail: "6 CPU · 10 GB",
      settings: { cpu: 6, memoryMb: 10_240 },
    },
  ],
  modal: [
    {
      id: "small",
      label: "Small",
      detail: "2 CPU · 8 GB",
      settings: { cpu: 2, memoryMb: 8192 },
    },
    {
      id: "medium",
      label: "Medium",
      detail: "4 CPU · 16 GB",
      settings: { cpu: 4, memoryMb: 16_384 },
    },
    {
      id: "large",
      label: "Large",
      detail: "8 CPU · 32 GB",
      settings: { cpu: 8, memoryMb: 32_768 },
    },
  ],
  usecomputer: [
    {
      id: "split",
      label: "Split",
      detail: "5 CPU · 8 GB (two VMs per reserved Mac)",
      settings: { cpu: 5, memoryMb: 8192 },
    },
  ],
  daytona: [
    {
      id: "small",
      label: "Small",
      detail: "1 vCPU · 1 GB · 3 GB disk",
      settings: { cpu: 1, memoryMb: 1024, diskGb: 3 },
    },
    {
      id: "medium",
      label: "Medium",
      detail: "2 vCPU · 4 GB · 8 GB disk",
      settings: { cpu: 2, memoryMb: 4096, diskGb: 8 },
    },
    {
      id: "large",
      label: "Large",
      detail: "4 vCPU · 8 GB · 10 GB disk",
      settings: { cpu: 4, memoryMb: 8192, diskGb: 10 },
    },
  ],
  box: [
    {
      id: "small",
      label: "Small",
      detail: "2 shared vCPU · 4 GB · 40+ GB SSD",
      settings: { cpu: 2, memoryMb: 4096, diskGb: 40 },
    },
    {
      id: "default",
      label: "Medium",
      detail: "4 shared vCPU · 8 GB · 80+ GB SSD",
      settings: { cpu: 4, memoryMb: 8192, diskGb: 80 },
    },
    {
      id: "large",
      label: "Large",
      detail: "8 shared vCPU · 16 GB · 100+ GB SSD",
      settings: { cpu: 8, memoryMb: 16_384, diskGb: 100 },
    },
  ],
};

function machineProfiles(
  provider: SandboxConnectionInfo["provider"],
): MachineProfile[] {
  return MACHINE_PROFILES[provider];
}

function defaultMachineProfile(
  provider: SandboxConnectionInfo["provider"],
): string {
  if (provider === "box") return "default";
  if (provider === "usecomputer") return "split";
  return "medium";
}

function machineProfileForSettings(
  provider: SandboxConnectionInfo["provider"],
  settings?: SandboxMachineSettings,
): string {
  if (!settings) return defaultMachineProfile(provider);
  return (
    machineProfiles(provider).find(
      (profile) =>
        profile.settings.cpu === settings.cpu &&
        profile.settings.memoryMb === settings.memoryMb &&
        profile.settings.diskGb === settings.diskGb,
    )?.id || defaultMachineProfile(provider)
  );
}

function ConnectDialog({
  connection,
  open,
  onOpenChange,
  onChanged,
}: {
  connection: SandboxConnectionInfo;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged: (response: SandboxConnectionsResponse) => void;
}) {
  const provider = PROVIDERS.find(
    (candidate) => candidate.id === connection.provider,
  )!;
  const [apiKey, setApiKey] = useState("");
  const [region, setRegion] = useState(
    String(connection.settings.region || ""),
  );
  const [snapshot, setSnapshot] = useState(
    String(connection.settings.snapshot || ""),
  );
  const [cpu, setCpu] = useState(String(connection.settings.cpu || ""));
  const [memoryMb, setMemoryMb] = useState(
    String(connection.settings.memoryMb || ""),
  );
  const isMac = connection.provider === "tart";
  const isUseComputer = connection.provider === "usecomputer";
  const isModal = connection.provider === "modal";
  const [tokenId, setTokenId] = useState(
    String(connection.settings.tokenId || ""),
  );
  const [reservation, setReservation] = useState(
    String(connection.settings.reservation || ""),
  );
  const [image, setImage] = useState(String(connection.settings.image || ""));
  const [hosts, setHosts] = useState<MacHostRow[]>(() =>
    macHostsOf(connection.settings).map((host) => ({
      runner: host.runner,
      maxVms: host.maxVms ? String(host.maxVms) : "",
    })),
  );
  const [macRunners, setMacRunners] = useState<RunnerInfo[] | null>(null);
  useEffect(() => {
    if (!isMac || !open) return;
    let cancelled = false;
    fetchRunners()
      .then((response) => {
        if (cancelled) return;
        const macs = response.runners.filter(
          (candidate) => candidate.platform === "darwin",
        );
        setMacRunners(macs);
        setHosts((current) =>
          current.length || !macs[0]
            ? current
            : [{ runner: macs[0].name, maxVms: "" }],
        );
      })
      .catch(() => {
        if (!cancelled) setMacRunners([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isMac, open]);
  const [saving, setSaving] = useState(false);
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);
  // The credential field, so the dialog opens ready to paste rather than with
  // focus on its close button.
  const firstFieldRef = useRef<HTMLInputElement>(null);

  async function connect() {
    setSaving(true);
    await (async () => {
      const settings: NonNullable<
        Parameters<typeof connectSandbox>[1]["settings"]
      > = {};
      const body: Parameters<typeof connectSandbox>[1] = { settings };
      if (apiKey) body.apiKey = apiKey;
      if (region) settings.region = region;
      if (snapshot) settings.snapshot = snapshot;
      if (cpu) settings.cpu = Number(cpu);
      if (memoryMb) settings.memoryMb = Number(memoryMb);
      if (isUseComputer && reservation) settings.reservation = reservation;
      if (isModal) {
        if (!tokenId.trim() && !/^ak-\S+[:\s]+as-\S+$/.test(apiKey.trim()))
          throw new Error("Enter the Modal token id");
        if (tokenId.trim()) settings.tokenId = tokenId.trim();
      }
      if (isMac) {
        const chosen = hosts.filter((row) => row.runner);
        if (!chosen.length) throw new Error("Add at least one Mac");
        settings.hosts = chosen.map((row) => {
          const host: SandboxHostSetting = { runner: row.runner };
          if (row.maxVms) host.maxVms = Number(row.maxVms);
          return host;
        });
        if (image) settings.image = image;
      }
      const response = await connectSandbox(connection.provider, body);
      onChanged(response);
      onOpenChange(false);
      toast(`${provider.label} connection check started`, {
        variant: "success",
      });
    })()
      .catch(async (error) => {
        toast(errorMessage(error, `Failed to connect ${provider.label}`), {
          variant: "error",
        });
      })
      .finally(async () => {
        setSaving(false);
      });
  }

  async function disconnect() {
    setSaving(true);
    await (async () => {
      const response = await disconnectSandbox(connection.provider);
      onChanged(response);
      onOpenChange(false);
      toast(`${provider.label} disconnected`, { variant: "success" });
    })()
      .catch(async (error) => {
        toast(errorMessage(error, `Failed to disconnect ${provider.label}`), {
          variant: "error",
        });
      })
      .finally(async () => {
        setSaving(false);
      });
  }

  const exists = connection.state !== "not_configured";
  return (
    <Modal.Root
      open={open}
      onOpenChange={(next) => {
        setConfirmingDisconnect(false);
        onOpenChange(next);
      }}
    >
      <Modal.Content width="lg" initialFocus={firstFieldRef}>
        <Modal.Header
          title={`${exists ? "Configure" : "Connect"} ${provider.label}`}
          description={
            isMac
              ? "No credential needed: each Mac is a paired Runner. The first setup downloads about 70 GB."
              : isModal
                ? "Credentials stay on this server. Create a token at modal.com/settings/tokens."
                : "Credentials stay on this server. Connecting runs a short test."
          }
        />

        {isMac ? (
          <>
            <MacHostsEditor
              hosts={hosts}
              onChange={setHosts}
              runners={macRunners}
            />
            <div {...stylex.props(styles.fieldGrid)}>
              <Field label="Image" {...stylex.props(styles.fieldWide)}>
                <Input
                  ref={firstFieldRef}
                  value={image}
                  onChange={(event) => setImage(event.target.value)}
                  placeholder="ghcr.io/cirruslabs/macos-tahoe-xcode:26.5"
                />
              </Field>
              <Field label="CPU">
                <Input
                  type="number"
                  min="1"
                  value={cpu}
                  onChange={(event) => setCpu(event.target.value)}
                  placeholder="4"
                />
              </Field>
              <Field label="Memory (MB)">
                <Input
                  type="number"
                  min="2048"
                  value={memoryMb}
                  onChange={(event) => setMemoryMb(event.target.value)}
                  placeholder="6144"
                />
              </Field>
            </div>
          </>
        ) : isModal ? (
          <div {...stylex.props(styles.fields)}>
            <Field label="Token id">
              <Input
                ref={firstFieldRef}
                autoComplete="off"
                value={tokenId}
                onChange={(event) => setTokenId(event.target.value)}
                placeholder="ak-…"
              />
            </Field>
            <Field label="Token secret">
              <Input
                type="password"
                autoComplete="off"
                placeholder={
                  connection.hasCredentials
                    ? "Leave blank to keep the current secret"
                    : "as-…"
                }
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
              />
            </Field>
          </div>
        ) : (
          <Field
            label={
              connection.provider === "box"
                ? "Boat API key"
                : isUseComputer
                  ? "use.computer API key"
                  : "Daytona API key"
            }
          >
            <Input
              ref={firstFieldRef}
              type="password"
              autoComplete="off"
              placeholder={
                connection.hasCredentials
                  ? "Leave blank to keep current key"
                  : `Enter ${connection.provider === "box" ? "boat_…" : isUseComputer ? "uc_live_…" : "API key"}`
              }
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
            />
          </Field>
        )}

        <>
          <p {...stylex.props(styles.copy)}>
            Sandboxes reach this server through Public callback under Domains
            for run streaming and workload identity.
          </p>
          {isUseComputer && (
            <details {...stylex.props(styles.details)}>
              <summary {...stylex.props(styles.summary)}>
                Provider settings
              </summary>
              <div {...stylex.props(styles.detailsBody)}>
                <Field label="Reservation id">
                  <Input
                    value={reservation}
                    onChange={(event) => setReservation(event.target.value)}
                    placeholder="The account's active reservation"
                  />
                </Field>
                <p {...stylex.props(styles.note)}>
                  Needed only when the account holds more than one active Mac
                  reservation. Reserve Macs at use.computer; each runs two VMs.
                </p>
              </div>
            </details>
          )}
          {connection.provider === "daytona" && (
            <details {...stylex.props(styles.details)}>
              <summary {...stylex.props(styles.summary)}>
                Provider settings
              </summary>
              <div {...stylex.props(styles.detailsGrid)}>
                <Field label="Region">
                  <Input
                    value={region}
                    onChange={(event) => setRegion(event.target.value)}
                    placeholder="Provider default"
                  />
                </Field>
                <Field label="CPU">
                  <Input
                    type="number"
                    min="1"
                    value={cpu}
                    onChange={(event) => setCpu(event.target.value)}
                    placeholder="Provider default"
                  />
                </Field>
                <Field label="Memory (MB)">
                  <Input
                    type="number"
                    min="512"
                    value={memoryMb}
                    onChange={(event) => setMemoryMb(event.target.value)}
                    placeholder="Provider default"
                  />
                </Field>
                {connection.provider === "daytona" ? (
                  <Field label="Base snapshot">
                    <Input
                      value={snapshot}
                      onChange={(event) => setSnapshot(event.target.value)}
                      placeholder="Daytona default"
                    />
                  </Field>
                ) : null}
              </div>
            </details>
          )}
        </>

        <Modal.Footer {...stylex.props(styles.footer)}>
          {exists &&
            (confirmingDisconnect ? (
              <>
                <Button
                  variant="ghost"
                  onClick={() => setConfirmingDisconnect(false)}
                  disabled={saving}
                >
                  Keep connection
                </Button>
                <Button
                  variant="danger-strong"
                  onClick={() => void disconnect()}
                  disabled={saving}
                >
                  Disconnect now
                </Button>
              </>
            ) : (
              <Button
                variant="danger"
                onClick={() => setConfirmingDisconnect(true)}
                disabled={saving}
              >
                Disconnect
              </Button>
            ))}
          <span {...stylex.props(styles.spacer)} />
          <Modal.Close
            render={
              <Button variant="ghost" disabled={saving}>
                Cancel
              </Button>
            }
          />
          <Button
            variant="primary"
            onClick={() => void connect()}
            disabled={saving}
          >
            {saving ? "Starting…" : "Connect and test"}
          </Button>
        </Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
}

function ConnectionCard({
  connection,
  operations,
  onChanged,
}: {
  connection: SandboxConnectionInfo;
  operations: SandboxOperationInfo[];
  onChanged: (response: SandboxConnectionsResponse) => void;
}) {
  const provider = PROVIDERS.find(
    (candidate) => candidate.id === connection.provider,
  )!;
  const operation = latestOperation(connection.provider, operations);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function testAgain() {
    setBusy(true);
    await (async () => {
      onChanged(await testSandboxConnection(connection.provider));
    })()
      .catch(async (error) => {
        toast(errorMessage(error, `Failed to test ${provider.label}`), {
          variant: "error",
        });
      })
      .finally(async () => {
        setBusy(false);
      });
  }

  async function toggle(enabled: boolean) {
    setBusy(true);
    await (async () => {
      onChanged(
        await updateSandboxConnection(connection.provider, { enabled }),
      );
    })()
      .catch(async (error) => {
        toast(errorMessage(error, `Failed to update ${provider.label}`), {
          variant: "error",
        });
      })
      .finally(async () => {
        setBusy(false);
      });
  }

  const checking =
    connection.state === "checking" || operation?.status === "running";
  const summary = checking
    ? operation?.stage || "Checking connection"
    : connection.qualification?.failureSummary;
  const macHosts =
    connection.provider === "tart" ? macHostsOf(connection.settings) : [];

  return (
    <>
      <div>
        <div {...stylex.props(styles.provider)}>
          <div {...stylex.props(styles.providerLead)}>
            <SandboxProviderLogo provider={connection.provider} />
            <div {...stylex.props(styles.grow)}>
              <div {...stylex.props(styles.providerTitleRow)}>
                <div {...stylex.props(styles.providerName)}>
                  {provider.label}
                </div>
                {(checking || connection.state !== "not_configured") && (
                  <Badge
                    tone={statusTone(checking ? "checking" : connection.state)}
                  >
                    {checking ? "Checking" : STATE_LABEL[connection.state]}
                  </Badge>
                )}
              </div>
              <p {...stylex.props(styles.providerCopy)}>
                {provider.description}
              </p>
              {macHosts.length > 0 && (
                <p {...stylex.props(styles.providerMeta)}>
                  {macHosts.length === 1 ? "Host" : "Hosts"}:{" "}
                  {macHosts
                    .map(
                      (host) =>
                        `${host.runner} (${host.maxVms || DEFAULT_MAX_VMS} VM${(host.maxVms || DEFAULT_MAX_VMS) === 1 ? "" : "s"})`,
                    )
                    .join(", ")}
                </p>
              )}
              {summary && (
                <p
                  {...stylex.props(
                    styles.providerState,
                    connection.state === "needs_attention"
                      ? styles.toneRed
                      : styles.toneDim,
                  )}
                >
                  {summary}
                </p>
              )}
            </div>
          </div>
          <div {...stylex.props(styles.providerActions)}>
            {connection.state === "not_configured" ? (
              <Button
                size="sm"
                onClick={() => setDialogOpen(true)}
                disabled={checking}
              >
                Connect
              </Button>
            ) : (
              <Switch
                aria-label={`${connection.enabled ? "Disable" : "Enable"} ${provider.label}`}
                checked={connection.enabled}
                disabled={busy || checking}
                onCheckedChange={(checked) => void toggle(checked)}
              />
            )}
          </div>
          {(connection.qualification ||
            connection.state !== "not_configured") && (
            <div {...stylex.props(styles.providerFoot)}>
              {connection.qualification && (
                <details {...stylex.props(styles.log)}>
                  <summary {...stylex.props(styles.logSummary)}>
                    Diagnostics
                  </summary>
                  <div {...stylex.props(styles.logLines)}>
                    <span>Connection {connection.id}</span>
                    <span>
                      Adapter {connection.qualification.adapterSignature}
                    </span>
                    {connection.qualification.checkedAt && (
                      <span>
                        Checked{" "}
                        {new Date(
                          connection.qualification.checkedAt,
                        ).toLocaleString()}
                      </span>
                    )}
                    {connection.qualification.failureCode && (
                      <span>Code {connection.qualification.failureCode}</span>
                    )}
                  </div>
                </details>
              )}
              {connection.state !== "not_configured" && (
                <div {...stylex.props(styles.footActions)}>
                  {connection.state === "ready" && !checking && (
                    <Button
                      size="sm"
                      onClick={() => void testAgain()}
                      disabled={busy}
                    >
                      Test again
                    </Button>
                  )}
                  <Button
                    size="sm"
                    onClick={() => setDialogOpen(true)}
                    disabled={checking}
                  >
                    Configure
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      <ConnectDialog
        connection={connection}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onChanged={onChanged}
      />
    </>
  );
}

function ProjectEnvironmentDialog({
  open,
  onOpenChange,
  target,
  available,
  onStarted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target?: SandboxEnvironmentInfo;
  available: SandboxEnvironmentInfo[];
  onStarted: (
    operation: SandboxOperationInfo,
    environment: SandboxEnvironmentInfo,
    settings?: SandboxMachineSettings,
  ) => void;
}) {
  const first = target || available[0];
  const [provider, setProvider] = useState<SandboxConnectionInfo["provider"]>(
    first?.provider || "daytona",
  );
  const [repo, setRepo] = useState(first?.repo || "");
  const [profile, setProfile] = useState(
    machineProfileForSettings(first?.provider || "daytona", first?.settings),
  );
  const [saving, setSaving] = useState(false);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open && !wasOpen.current) {
      const selected = target || available[0];
      if (selected) {
        setProvider(selected.provider);
        setRepo(selected.repo);
        setProfile(
          machineProfileForSettings(selected.provider, selected.settings),
        );
      }
    }
    wasOpen.current = open;
  }, [open, target, available]);

  const providerOptions = Array.from(
    new Set(available.map((environment) => environment.provider)),
  );
  const projectOptions = available.filter(
    (environment) => environment.provider === provider,
  );
  const selected =
    target || projectOptions.find((environment) => environment.repo === repo);

  function chooseProvider(next: SandboxConnectionInfo["provider"]) {
    setProvider(next);
    const nextEnvironment = available.find(
      (environment) => environment.provider === next,
    );
    if (nextEnvironment) setRepo(nextEnvironment.repo);
    setProfile(defaultMachineProfile(next));
  }

  async function prepare() {
    if (!selected) return;
    const settings = machineProfiles(provider).find(
      (candidate) => candidate.id === profile,
    )?.settings;
    setSaving(true);
    await (async () => {
      const response = await rebuildSandboxEnvironment(
        selected.repo,
        provider,
        settings,
      );
      onStarted(response.operation, selected, settings);
      onOpenChange(false);
      toast(
        `${providerLabel(provider)} snapshot build started for ${selected.repo}`,
        {
          variant: "success",
        },
      );
    })()
      .catch(async (error) => {
        toast(errorMessage(error, "Failed to build project snapshot"), {
          variant: "error",
        });
      })
      .finally(async () => {
        setSaving(false);
      });
  }

  return (
    <Modal.Root open={open} onOpenChange={onOpenChange}>
      <Modal.Content width="lg">
        <Modal.Header
          title={
            target
              ? `Configure ${target.repo} snapshot`
              : "Create a project snapshot"
          }
          description="A credential-free snapshot, so new sandboxes start faster."
        />
        {!target ? (
          <div {...stylex.props(styles.fieldGrid)}>
            <Field label="Provider">
              <Select
                value={provider}
                onChange={(event) => {
                  const nextProvider = providerOptions.find(
                    (candidate) => candidate === event.target.value,
                  );
                  if (nextProvider) chooseProvider(nextProvider);
                }}
              >
                {providerOptions.map((candidate) => (
                  <option key={candidate} value={candidate}>
                    {providerLabel(candidate)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Project">
              <Select
                value={repo}
                onChange={(event) => setRepo(event.target.value)}
              >
                {projectOptions.map((environment) => (
                  <option key={environment.repo} value={environment.repo}>
                    {environment.repo}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        ) : (
          <div {...stylex.props(styles.connect)}>
            <SandboxProviderLogo provider={target.provider} />
            <div>
              <div {...stylex.props(styles.itemTitle)}>{target.repo}</div>
              <div {...stylex.props(styles.itemCopy)}>
                {providerLabel(target.provider)}
              </div>
            </div>
          </div>
        )}

        <Field label="Machine size">
          <Select
            value={profile}
            onChange={(event) => setProfile(event.target.value)}
          >
            {machineProfiles(provider).map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.label} · {candidate.detail}
              </option>
            ))}
          </Select>
        </Field>
        <div {...stylex.props(styles.wellCopy)}>
          {provider === "daytona" &&
            "Only documented sizes, to avoid invalid setups."}
          {provider === "box" &&
            "Three fixed machine types. The disk survives stop and resume."}
          {provider === "tart" &&
            "Applies when a VM boots. VMs share the Mac's memory."}
          {provider === "usecomputer" &&
            "Each sandbox is one of two VMs on a reserved Mac (5 CPU, 8 GB)."}
          {provider === "modal" && "GPU sessions get at least 8 CPU and 32 GB."}
        </div>

        <Modal.Footer>
          <Modal.Close
            render={
              <Button variant="ghost" disabled={saving}>
                Cancel
              </Button>
            }
          />
          <Button
            variant="primary"
            onClick={() => void prepare()}
            disabled={saving || !selected}
          >
            {saving
              ? "Starting…"
              : target
                ? "Save and rebuild snapshot"
                : "Build snapshot"}
          </Button>
        </Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
}

export function SandboxesPanel() {
  const [connections, setConnections] = useState<SandboxConnectionInfo[]>([]);
  const [operations, setOperations] = useState<SandboxOperationInfo[]>([]);
  const [environments, setEnvironments] = useState<SandboxEnvironmentInfo[]>(
    [],
  );
  const [loading, setLoading] = useState(true);
  const { ref: providersRef, reserved: providersReserved } =
    useRememberedHeight("settings-sandbox-providers", !loading);
  const [connectionsError, setConnectionsError] = useState<string | null>(null);
  const [environmentsError, setEnvironmentsError] = useState<string | null>(
    null,
  );
  const [environmentDialogOpen, setEnvironmentDialogOpen] = useState(false);
  const [environmentTarget, setEnvironmentTarget] =
    useState<SandboxEnvironmentInfo>();
  const [keepReadySaving, setKeepReadySaving] = useState<string | null>(null);

  async function toggleKeepReady(
    environment: SandboxEnvironmentInfo,
    enabled: boolean,
  ) {
    const key = `${environment.repo}:${environment.provider}`;
    setKeepReadySaving(key);
    await setSandboxKeepReady(environment.repo, environment.provider, enabled)
      .then((response) => setEnvironments(response.environments))
      .catch((error) =>
        toast(errorMessage(error, "Failed to update the ready Sandbox"), {
          variant: "error",
        }),
      )
      .finally(() => setKeepReadySaving(null));
  }

  function apply(response: SandboxConnectionsResponse) {
    setConnections(response.connections);
    setOperations(response.operations);
  }

  const hasRunningValue = operations.some(
    (operation) => operation.status === "running",
  );
  useEffect(() => {
    let active = true;
    const load = () => {
      void fetchSandboxEnvironments()
        .then((response) => {
          if (!active) return;
          setEnvironments(response.environments);
          setEnvironmentsError(null);
        })
        .catch((error) => {
          if (active) {
            setEnvironmentsError(
              errorMessage(error, "Failed to load sandbox environments"),
            );
          }
        });
      return fetchSandboxConnections().then(
        (response) => {
          if (!active) return;
          apply(response);
          setConnectionsError(null);
          setLoading(false);
        },
        (error) => {
          if (!active) return;
          setConnectionsError(
            errorMessage(error, "Failed to load sandbox connections"),
          );
          setLoading(false);
        },
      );
    };
    void load();
    const interval = setInterval(() => {
      if (hasRunningValue) void load();
    }, 2_000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [hasRunningValue]);

  function environmentStarted(
    operation: SandboxOperationInfo,
    environment: SandboxEnvironmentInfo,
    settings?: SandboxMachineSettings,
  ) {
    setOperations((current) => [operation, ...current]);
    setEnvironments((current) =>
      current.map((candidate) =>
        candidate.repo === environment.repo &&
        candidate.provider === environment.provider
          ? {
              ...candidate,
              state: "preparing",
              updatedAt: new Date().toISOString(),
              settings,
            }
          : candidate,
      ),
    );
  }

  const reusableEnvironments = environments.filter((environment) =>
    connections.some(
      (connection) =>
        connection.provider === environment.provider &&
        connection.state === "ready",
    ),
  );
  const configuredEnvironments = reusableEnvironments.filter(
    (environment) => environment.state !== "not_prepared",
  );
  const availableEnvironments = reusableEnvironments.filter(
    (environment) => environment.state === "not_prepared",
  );

  return (
    <SettingsPanel>
      <SettingsHeader title="Sandboxes" />
      <WorkspaceSandboxDefaults />
      {connectionsError && <InlineAlert>{connectionsError}</InlineAlert>}
      {environmentsError && <InlineAlert>{environmentsError}</InlineAlert>}
      <SettingsGroupLabel>Providers</SettingsGroupLabel>
      {/* The skeleton takes the room the providers took last time, so the
          sections under it do not drop when they arrive. */}
      <div
        ref={providersRef}
        style={
          loading && providersReserved
            ? { minHeight: providersReserved }
            : undefined
        }
      >
        {loading && (
          <SettingCardSkeleton
            rows={3}
            icon={40}
            label="Loading sandbox connections"
          />
        )}
        {connections.length > 0 && (
          <SettingCard>
            {connections.map((connection) => (
              <ConnectionCard
                key={connection.provider}
                connection={connection}
                operations={operations}
                onChanged={apply}
              />
            ))}
          </SettingCard>
        )}
      </div>
      <SandboxSleepSettings />
      {reusableEnvironments.length > 0 && (
        <>
          <SettingsGroupLabel
            actions={
              availableEnvironments.length > 0 && (
                <Button
                  size="sm"
                  onClick={() => {
                    setEnvironmentTarget(undefined);
                    setEnvironmentDialogOpen(true);
                  }}
                >
                  Create snapshot
                </Button>
              )
            }
          >
            Project snapshots
          </SettingsGroupLabel>
          <div {...stylex.props(styles.fields)}>
            {configuredEnvironments.length === 0 && (
              <SettingCard>
                <div {...stylex.props(styles.empty)}>
                  <div {...stylex.props(styles.itemTitle)}>
                    No project snapshots
                  </div>
                  <p {...stylex.props(styles.emptyCopy)}>
                    Choose only the projects that should get a reusable sandbox
                    snapshot. Nothing is built automatically.
                  </p>
                </div>
              </SettingCard>
            )}
            {configuredEnvironments.map((environment) => {
              const provider = PROVIDERS.find(
                (candidate) => candidate.id === environment.provider,
              )!;
              const operation = operations.find(
                (operation) =>
                  operation.kind === "environment_rebuild" &&
                  operation.repo === environment.repo &&
                  operation.provider === environment.provider,
              );
              const running = operation?.status === "running";
              const status = running
                ? operation.stage
                : environment.state === "ready"
                  ? "Snapshot ready"
                  : environment.state === "failed"
                    ? environment.failureSummary || "Setup failed"
                    : "Snapshot is stale";
              return (
                <SettingCard
                  key={`${environment.repo}:${environment.provider}`}
                >
                  <div {...stylex.props(styles.environment)}>
                    <div {...stylex.props(styles.environmentLead)}>
                      <SandboxProviderLogo provider={environment.provider} />
                      <div {...stylex.props(styles.grow)}>
                        <div {...stylex.props(styles.itemTitle)}>
                          {environment.repo}
                        </div>
                        <div
                          {...stylex.props(
                            styles.environmentState,
                            environment.state === "failed" && !running
                              ? styles.toneRed
                              : styles.toneDim,
                          )}
                        >
                          {provider.label} · {status}
                        </div>
                        <div {...stylex.props(styles.meta)}>
                          {machineSummary(environment)}
                        </div>
                        {environment.state === "ready" && !running && (
                          <label {...stylex.props(styles.toggle)}>
                            <Switch
                              size="sm"
                              checked={Boolean(environment.keepReady)}
                              disabled={
                                keepReadySaving ===
                                `${environment.repo}:${environment.provider}`
                              }
                              onCheckedChange={(checked) =>
                                void toggleKeepReady(environment, checked)
                              }
                              aria-label={`Keep one ${provider.label} Sandbox ready for ${environment.repo}`}
                            />
                            <span>
                              Keep one ready
                              {environment.keepReady &&
                                environment.readyState && (
                                  <span {...stylex.props(styles.faint)}>
                                    {" · "}
                                    {environment.readyState === "ready"
                                      ? "waiting"
                                      : environment.readyState === "failed"
                                        ? "failed, retrying"
                                        : "preparing"}
                                  </span>
                                )}
                            </span>
                          </label>
                        )}
                        {running && (
                          <div {...stylex.props(styles.progress)}>
                            <div {...stylex.props(styles.progressTrack)}>
                              <div
                                {...stylex.props(styles.progressFill)}
                                style={{ width: `${operation.progress || 2}%` }}
                              />
                            </div>
                            {operation.detail && (
                              <div {...stylex.props(styles.meta)}>
                                {operation.detail}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    <div {...stylex.props(styles.providerFoot)}>
                      {(operation || environment.failureCode) && (
                        <details {...stylex.props(styles.log)}>
                          <summary {...stylex.props(styles.logSummary)}>
                            Details
                          </summary>
                          <div {...stylex.props(styles.logLines)}>
                            {operation && (
                              <span>
                                {operation.stage} · updated{" "}
                                {new Date(operation.updatedAt).toLocaleString()}
                              </span>
                            )}
                            {(environment.failureCode ||
                              operation?.failureCode) && (
                              <span>
                                Code{" "}
                                {environment.failureCode ||
                                  operation?.failureCode}
                              </span>
                            )}
                          </div>
                        </details>
                      )}
                      <Button
                        xstyle={styles.pushRight}
                        size="sm"
                        disabled={running}
                        onClick={() => {
                          setEnvironmentTarget(environment);
                          setEnvironmentDialogOpen(true);
                        }}
                      >
                        {running
                          ? "Preparing…"
                          : environment.state === "failed"
                            ? "Retry"
                            : environment.state === "stale"
                              ? "Refresh"
                              : "Configure"}
                      </Button>
                    </div>
                  </div>
                </SettingCard>
              );
            })}
          </div>
          <SettingsHint>
            Snapshots refresh daily and never contain credentials.
          </SettingsHint>
        </>
      )}
      <ProjectEnvironmentDialog
        open={environmentDialogOpen}
        onOpenChange={setEnvironmentDialogOpen}
        target={environmentTarget}
        available={
          environmentTarget ? [environmentTarget] : availableEnvironments
        }
        onStarted={environmentStarted}
      />
    </SettingsPanel>
  );
}

const styles = stylex.create({
  hosts: {
    display: "grid",
    gap: space.s8,
  },
  hostsHead: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s12,
  },
  hostsTitle: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  copy: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    margin: 0,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  host: {
    display: "grid",
    gridTemplateColumns: `minmax(0, 1fr) ${settingsSize.hostVms} auto`,
    alignItems: "center",
    gap: space.s8,
  },
  note: {
    margin: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  fieldGrid: {
    display: "grid",
    gap: space.s12,
    gridTemplateColumns: {
      default: "repeat(2, minmax(0, 1fr))",
      [media.small]: "none",
    },
  },
  fieldWide: {
    gridColumn: {
      default: "span 2 / span 2",
      [media.small]: "auto",
    },
  },
  fields: {
    display: "grid",
    gap: space.s12,
  },
  details: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    borderRadius: radius.control,
    backgroundColor: color.page,
    padding: space.s12,
    fontSize: text.label,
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
    gap: space.s12,
  },
  detailsGrid: {
    marginTop: space.s12,
    display: "grid",
    gap: space.s12,
    gridTemplateColumns: {
      default: "repeat(2, minmax(0, 1fr))",
      [media.small]: "none",
    },
  },
  footer: {
    // Over Modal.Footer's own value (settingsMedia.over).
    marginTop: { default: null, [settingsMedia.over]: space.s4 },
  },
  spacer: {
    flex: 1,
  },
  provider: {
    display: "grid",
    gridTemplateColumns: {
      default: `minmax(0, 1fr) ${settingsSize.hostAction}`,
      [media.desktop]: `minmax(0, 1fr) ${settingsSize.hostActionDesktop}`,
    },
    columnGap: space.s16,
    rowGap: space.s12,
    paddingInline: space.s20,
    paddingBlock: space.s16,
  },
  providerLead: {
    gridColumnStart: 1,
    gridRowStart: 1,
    display: "flex",
    minWidth: 0,
    alignItems: "flex-start",
    gap: space.s12,
  },
  grow: {
    minWidth: 0,
    flex: 1,
  },
  providerTitleRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s8,
  },
  providerName: {
    lineHeight: leading.title,
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  providerCopy: {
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
  providerMeta: {
    margin: 0,
    marginTop: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  providerState: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    margin: 0,
    marginTop: space.s8,
    fontSize: text.label,
    fontWeight: weight.regular,
  },
  toneRed: {
    color: color.red,
  },
  toneDim: {
    color: color.dim,
  },
  providerActions: {
    gridColumnStart: 2,
    gridRowStart: 1,
    display: "flex",
    justifyContent: "flex-end",
    alignSelf: "flex-start",
  },
  providerFoot: {
    gridColumn: "span 2 / span 2",
    gridRowStart: 2,
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: space.s16,
  },
  log: {
    marginLeft: space.s40,
    minWidth: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  logSummary: {
    height: controlHeight.sm,
    width: "fit-content",
    cursor: "pointer",
    lineHeight: leading.box26,
    WebkitUserSelect: "none",
    userSelect: "none",
    color: {
      default: null,
      ":hover": {
        default: null,
        [media.hover]: color.fg,
      },
    },
  },
  logLines: {
    marginTop: space.s4,
    display: "grid",
    gap: space.s2,
    paddingLeft: space.s12,
  },
  footActions: {
    marginLeft: "auto",
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
  },
  connect: {
    display: "flex",
    alignItems: "center",
    gap: space.s12,
    borderRadius: radius.control,
    backgroundColor: color.page,
    padding: space.s12,
    ["cornerShape"]: corner.squircle,
  },
  itemTitle: {
    lineHeight: leading.title,
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    color: color.fg,
  },
  itemCopy: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  wellCopy: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    borderRadius: radius.control,
    backgroundColor: color.page,
    padding: space.s12,
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.dim,
    ["cornerShape"]: corner.squircle,
  },
  empty: {
    paddingInline: space.s20,
    paddingBlock: space.s20,
    textAlign: "center",
  },
  emptyCopy: {
    marginInline: "auto",
    marginTop: space.s4,
    marginBottom: 0,
    maxWidth: settingsSize.emptyCopyWide,
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  environment: {
    display: "grid",
    gridTemplateColumns: "minmax(0,1fr) auto",
    columnGap: space.s16,
    rowGap: space.s12,
    paddingInline: space.s20,
    paddingBlock: space.s14,
  },
  environmentLead: {
    gridColumn: "span 2 / span 2",
    gridRowStart: 1,
    display: "flex",
    minWidth: 0,
    alignItems: "flex-start",
    gap: space.s12,
  },
  environmentState: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    marginTop: space.s2,
    fontSize: text.label,
    fontWeight: weight.regular,
  },
  meta: {
    marginTop: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  toggle: {
    marginTop: space.s8,
    display: "flex",
    width: "fit-content",
    cursor: "pointer",
    alignItems: "center",
    gap: space.s8,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  faint: {
    color: color.faint,
  },
  progress: {
    marginTop: space.s8,
    maxWidth: settingsSize.progressMax,
  },
  progressTrack: {
    height: space.s4,
    overflow: "hidden",
    borderRadius: radius.pill,
    ["cornerShape"]: "round",
    backgroundColor: color.hover,
  },
  progressFill: {
    height: "100%",
    borderRadius: radius.pill,
    ["cornerShape"]: "round",
    backgroundColor: color.accent,
    transitionProperty: "width",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.standard,
  },
  pushRight: {
    marginInlineStart: "auto",
    flexShrink: 0,
  },
});
