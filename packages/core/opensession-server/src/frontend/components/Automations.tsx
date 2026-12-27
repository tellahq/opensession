import * as stylex from "@stylexjs/stylex";
import { a11y } from "../ui/visually-hidden";
import { automationsScale, pageMedia } from "../lib/pages.stylex";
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
  weight,
} from "../ui/tokens.stylex";
import { AgentName } from "./AgentIdentity";
import { BASE_PATH } from "../lib/base";
import React, { useEffect, useEffectEvent, useState } from "react";
import {
  fetchAutomations,
  createAutomationApi,
  updateAutomationApi,
  deleteAutomationApi,
  runAutomationApi,
  retriggerAutomationApi,
  fetchModels,
  fetchAutomationTemplates,
  draftAutomationApi,
  fetchConnections,
  fetchProviderAccounts,
  fetchSandboxStatus,
  relativeTime,
  type ModelOption,
  type ProviderAccountOption,
  type Automation,
  type AutomationInput,
  type AutomationRun,
  type AutomationOutput,
  type AutomationTemplate,
  type AutomationDraft,
  type AutomationPatch,
  type SandboxStatusInfo,
} from "../lib/api";
import { fetchWorkspaces } from "../lib/api/workspaces";
import {
  isAutomationsAccountOwner,
  providerAccountLabel,
} from "../lib/provider-account";
import type { Workspace } from "../lib/types";
import { getCurrentUser } from "./UserPicker";
import { CheckStatusIcon } from "./CheckStatusIcon";
import {
  IconBolt,
  IconChevronLeft,
  IconClock,
  type IconComponent,
  IconHash,
  IconPlayOutline,
  IconPlug,
  IconPlus,
  IconX,
} from "./icons";
import {
  AGENT_NAME,
  WEBHOOK_BASE_URL,
  docTitle,
  DEFAULT_DOC_TITLE,
} from "../lib/brand";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Input, Select, Textarea } from "../ui/input";
import { Modal, useEnterOnMount } from "../ui/modal";
import { EmptyState, InlineAlert, ListSkeleton } from "../ui/state";
import { WorkingPill } from "../ui/status";
import { ListRow } from "../ui/list-row";
import { Badge } from "../ui/badge";
import {
  LIBRARY_PAGE,
  libraryPanel,
  LIBRARY_PAGE_SCROLL,
} from "../lib/library-classes";
import { Page } from "../ui/page";
import { pageRowStyles } from "../ui/page-row-styles";
import { Switch } from "../ui/switch";
import { formatDuration } from "../lib/time";
import { errorMessage } from "../lib/error-message";
import { SettingsHeader, SettingsPanel } from "../ui/settings";
import {
  automationFormStyles as formStyles,
  sandboxProviderLabel,
} from "../lib/automation-form";
import { AutomationDataFlowEditor } from "./AutomationDataFlowEditor";

interface Props {
  onOpenSession: (sessionId: string) => void;
  /** Selected automation — its id, or its name for sidebar deep-links
   *  (session rows only carry the automation's name). From the route. */
  selectedId?: string;
  /** Change the selection ("" closes the detail drawer). Routed by App. */
  onSelect: (id: string) => void;
  /** Shown as a page of the app (the new layout's Library) rather than a
   *  section of Settings: a `Page` heads it, with its button there. */
  asPage?: boolean;
}

const CUSTOM = "__custom__";

const PRESETS: Array<{ label: string; cron: string }> = [
  { label: "Every 15 minutes", cron: "*/15 * * * *" },
  { label: "Every hour", cron: "0 * * * *" },
  { label: "Daily · 9:00 AM PT", cron: "0 16 * * *" },
  { label: "Daily · 9:00 AM CET", cron: "0 8 * * *" },
  { label: "Weekdays · 9:00 AM PT", cron: "0 16 * * 1-5" },
  { label: "Weekdays · 9:00 AM CET", cron: "0 8 * * 1-5" },
  { label: "Mondays · 9:00 AM CET", cron: "0 8 * * 1" },
  { label: "No schedule · webhook or manual only", cron: "" },
  { label: "Custom cron…", cron: CUSTOM },
];

const EVENT_OPTIONS: Array<{ key: string; label: string }> = [
  { key: "plain:thread_created", label: "Plain · new support ticket created" },
  {
    key: "stripe:charge.dispute.created",
    label: "Stripe · dispute (chargeback) created",
  },
  { key: "github:pr_merged", label: "GitHub · PR merged" },
];

/** Claude and Codex accounts for provider-aware automation pins. */
function useProviderAccounts() {
  const [accounts, setAccounts] = useState<ProviderAccountOption[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  useEffect(() => {
    fetchProviderAccounts({
      onPoolError: (cause) =>
        setLoadError(errorMessage(cause, "Could not load provider accounts")),
    })
      .then(setAccounts)
      .catch((cause: unknown) =>
        setLoadError(errorMessage(cause, "Could not load provider accounts")),
      );
  }, []);
  return { accounts, loadError, setLoadError };
}

export function Automations({
  onOpenSession,
  selectedId,
  onSelect,
  asPage = false,
}: Props) {
  const [automations, setAutomations] = useState<Automation[]>([]);
  const pendingToggles = React.useRef(
    new Map<string, { enabled: boolean; request: number }>(),
  );
  const toggleRequest = React.useRef(0);
  const [defaultModel, setDefaultModel] = useState("");
  const [modelLoadError, setModelLoadError] = useState<string | null>(null);
  const [sandboxStatus, setSandboxStatus] = useState<SandboxStatusInfo | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const {
    accounts: providerAccounts,
    loadError: providerAccountsError,
    setLoadError: setProviderAccountsError,
  } = useProviderAccounts();

  useEffect(() => {
    fetchModels("automations")
      .then((m) => setDefaultModel(m.default))
      .catch((cause: unknown) =>
        setModelLoadError(errorMessage(cause, "Could not load models")),
      );
    fetchSandboxStatus(getCurrentUser())
      .then(setSandboxStatus)
      .catch(() => setSandboxStatus(null));
  }, []);
  // The modal is create-only; editing happens inline in the detail drawer.
  const [showModal, setShowModal] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Leaving/changing the selection always drops back to the read view.
  useEffect(() => setEditMode(false), [selectedId]);

  const load = async () => {
    try {
      const next = await fetchAutomations();
      setAutomations(
        next.map((automation) => {
          const pending = pendingToggles.current.get(automation.id);
          return pending
            ? { ...automation, enabled: pending.enabled }
            : automation;
        }),
      );
      setLoading(false);
    } catch (cause: unknown) {
      setError(errorMessage(cause, "Could not load automations"));
      setLoading(false);
    }
  };
  const loadForEffect = useEffectEvent(() => load());

  useEffect(() => {
    document.title = docTitle("Automations");
    void loadForEffect();
    const id = setInterval(() => void loadForEffect(), 10000);
    return () => {
      clearInterval(id);
      document.title = DEFAULT_DOC_TITLE;
    };
  }, []);

  // The routed selection — matched by id, or by name for sidebar deep-links.
  const sel = selectedId
    ? automations.find((a) => a.id === selectedId || a.name === selectedId) ||
      null
    : null;

  // Escape backs out one layer: inline edit → read view → closed. (The create
  // modal handles its own Escape — don't close both from one keypress.)
  const hasSelection = !!sel;
  useEffect(() => {
    if (!hasSelection || showModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const t = e.target;
      if (
        t instanceof HTMLElement &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.isContentEditable)
      )
        return;
      if (editMode) setEditMode(false);
      else onSelect("");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hasSelection, showModal, editMode, onSelect]);

  async function handleToggle(a: Automation, enabled: boolean) {
    const previous = a.enabled;
    const request = ++toggleRequest.current;
    pendingToggles.current.set(a.id, { enabled, request });
    setError(null);
    setAutomations((current) =>
      current.map((automation) =>
        automation.id === a.id ? { ...automation, enabled } : automation,
      ),
    );

    try {
      await updateAutomationApi(a.id, { enabled });
      // A second click may have superseded this request. Only the latest intent
      // gets to reconcile the optimistic state with the server response.
      if (pendingToggles.current.get(a.id)?.request !== request) return;
      await load();
      if (pendingToggles.current.get(a.id)?.request === request) {
        pendingToggles.current.delete(a.id);
      }
    } catch (cause: unknown) {
      if (pendingToggles.current.get(a.id)?.request !== request) return;
      pendingToggles.current.delete(a.id);
      setAutomations((current) =>
        current.map((automation) =>
          automation.id === a.id && automation.enabled === enabled
            ? { ...automation, enabled: previous }
            : automation,
        ),
      );
      setError(errorMessage(cause, "Could not update automation"));
    }
  }

  async function handleDelete(automation: Automation) {
    if (!confirm(`Delete automation "${automation.name}"?`)) return;
    try {
      await deleteAutomationApi(automation.id);
      if (sel?.id === automation.id) onSelect("");
      void load();
    } catch (cause: unknown) {
      setError(errorMessage(cause, "Could not delete automation"));
    }
  }

  async function handleRunNow(automation: Automation) {
    try {
      await runAutomationApi(automation.id);
      setTimeout(load, 800);
    } catch (cause: unknown) {
      setError(errorMessage(cause, "Could not run automation"));
    }
  }

  async function handleRetrigger(sessionId: string) {
    try {
      await retriggerAutomationApi(sessionId);
      setTimeout(load, 800);
    } catch (cause: unknown) {
      setError(errorMessage(cause, "Could not retrigger automation"));
    }
  }

  // The rows as the page's own list, rather than in the Settings sheet or the
  // rail beside an open automation.
  const onPage = asPage && !sel;

  const primary = (
    <Button
      variant="primary"
      icon={<IconPlus size={20} />}
      onClick={() => setShowModal(true)}
    >
      New automation
    </Button>
  );
  const body = (
    <div {...stylex.props(styles.automationsRow)}>
      {/* Drawer open: the list compresses to a narrow rail (Reviews-style), and
        on phones it steps aside entirely — Back returns to it. */}
      <div
        className={
          sel
            ? stylex.props(styles.rail).className
            : asPage
              ? LIBRARY_PAGE_SCROLL
              : LIBRARY_PAGE
        }
      >
        {/* The Library page shape Goals and Security use: the settings
            reading column with a SettingsHeader on top. */}
        <SettingsPanel xstyle={[styles.panel, asPage && !sel && libraryPanel]}>
          {!asPage && (
            <SettingsHeader
              title={
                sel ? (
                  <span {...stylex.props(styles.railTitle)}>Automations</span>
                ) : (
                  "Automations"
                )
              }
              description={
                sel
                  ? undefined
                  : `Scheduled ${AGENT_NAME} sessions. Cron runs in UTC (server time).`
              }
              // The rail's compact header is keyed on its own attribute, so
              // it outranks the header's resting values rather than tying them.
              data-rail={sel ? "" : undefined}
              className={stylex.props(styles.header).className}
              actions={primary}
            />
          )}

          {error && (
            <InlineAlert onDismiss={() => setError(null)}>{error}</InlineAlert>
          )}
          {modelLoadError && (
            <InlineAlert onDismiss={() => setModelLoadError(null)}>
              {modelLoadError}
            </InlineAlert>
          )}
          {providerAccountsError && (
            <InlineAlert onDismiss={() => setProviderAccountsError(null)}>
              {providerAccountsError}
            </InlineAlert>
          )}

          {loading ? (
            <ListSkeleton
              variant={onPage ? "rows" : undefined}
              placement={onPage ? "page" : undefined}
              rows={3}
              label="Loading automations"
            />
          ) : automations.length === 0 && !showModal ? (
            <EmptyState
              placement="page"
              icon={<IconClock size={22} />}
              title="No automations yet"
            >
              Schedule recurring work: daily PR-review sweeps, dependency
              checks, weekly changelog drafts and flaky-test hunts.
            </EmptyState>
          ) : (
            <div {...stylex.props(!onPage && styles.automationsStack)}>
              {automations.map((a) => {
                const running = a.isRunning || a.lastRunStatus === "running";
                return (
                  <div
                    key={a.id}
                    {...stylex.props(
                      onPage
                        ? [pageRowStyles.row, pageRowStyles.lit]
                        : styles.listRow,
                    )}
                  >
                    {/* Two controls in one row: opening the automation, and
                    turning it on. So the row can't be a button around the
                    switch. The open target is a button stretched under the
                    content instead, which keeps the whole row clickable and
                    keyboard-reachable without nesting one inside the other.
                    Content above it is inert unless it has its own tooltip.
                    The row's wash and its selected fill are this button's. */}
                    <ListRow
                      xstyle={[
                        styles.openTarget,
                        onPage && styles.openTargetPage,
                      ]}
                      aria-current={sel?.id === a.id || undefined}
                      onClick={() => onSelect(a.id)}
                    >
                      <span {...stylex.props(a11y.visuallyHidden)}>
                        Open {a.name}
                      </span>
                    </ListRow>
                    <TriggerIcon automation={a} />
                    <span
                      {...stylex.props(
                        styles.listRowText,
                        !a.enabled && styles.off,
                      )}
                    >
                      <span
                        {...stylex.props(styles.automationsTitle)}
                        data-setting-title
                      >
                        {a.name}
                      </span>
                      <span {...stylex.props(styles.automationsMeta)}>
                        {triggerSummary(a)}
                      </span>
                    </span>
                    {running ? (
                      <WorkingPill
                        className={stylex.props(styles.listRowPill).className}
                      />
                    ) : a.lastRunStatus === "ok" ||
                      a.lastRunStatus === "error" ? (
                      // Its own click target rather than an inert glyph: keeping
                      // pointer events is what keeps the tooltip, and the click
                      // does what the row does.
                      <span
                        {...stylex.props(
                          styles.lastRun,
                          a.lastRunStatus === "ok"
                            ? styles.lastRunOk
                            : styles.lastRunError,
                        )}
                        onClick={() => onSelect(a.id)}
                        title={
                          a.lastRunStatus === "ok"
                            ? `Last run ok${a.lastRunAt ? ` · ${relativeTime(a.lastRunAt)}` : ""}`
                            : a.lastRunError || "Last run failed"
                        }
                      >
                        {/* The 16px status glyph drawn at 14. */}
                        <span {...stylex.props(styles.lastRunGlyph)}>
                          <CheckStatusIcon
                            kind={
                              a.lastRunStatus === "ok" ? "success" : "failure"
                            }
                          />
                        </span>
                      </span>
                    ) : null}
                    {/* The graph and the next-run column are the first things to
                    go when width is scarce: the drawer's rail and phones. */}
                    <span
                      {...stylex.props(
                        styles.listRowGraph,
                        sel && styles.hidden,
                      )}
                      onClick={() => onSelect(a.id)}
                    >
                      {(a.runs?.length ?? 0) > 0 && (
                        <TriggerGraph runs={a.runs!} compact />
                      )}
                    </span>
                    <span
                      {...stylex.props(
                        styles.listRowNext,
                        sel && styles.hidden,
                      )}
                    >
                      {/* No "off" here any more: it used to be the only state a
                      row carried at this end, and now it sits beside a switch
                      that already says it. */}
                      {a.enabled && a.nextRunAt
                        ? `next ${formatNext(a.nextRunAt)}`
                        : ""}
                    </span>
                    {/* Last in the row: the switch is the one thing you act on
                    here, so it sits on the edge, in a column of its own. */}
                    <Switch
                      size="sm"
                      checked={a.enabled}
                      onCheckedChange={(enabled) => handleToggle(a, enabled)}
                      aria-label={`${a.name} · ${a.enabled ? "on" : "off"}`}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </SettingsPanel>
      </div>

      {sel && (
        <aside {...stylex.props(styles.automationsStack2)}>
          <div {...stylex.props(styles.automationsRow2)}>
            {/* Phones get Back instead of Close: there the drawer is the page.
                On a phone the actions take their own row, so the name is not
                cut to a couple of letters beside them. */}
            <span {...stylex.props(styles.narrowOnly)}>
              <Button
                variant="ghost"
                xstyle={styles.drawerBack}
                icon={<IconChevronLeft size={20} />}
                onClick={() => onSelect("")}
                title="Back to automations"
                aria-label="Back to automations"
              />
            </span>
            <span {...stylex.props(styles.automationsTitle2)}>
              {editMode ? `Edit ${sel.name}` : sel.name}
            </span>
            {!editMode && (
              <div {...stylex.props(styles.automationsRow3)}>
                <Button
                  size="sm"
                  variant="soft"
                  onClick={() => handleRunNow(sel)}
                  disabled={sel.isRunning}
                >
                  Run now
                </Button>
                <Button
                  size="sm"
                  variant="soft"
                  onClick={() => setEditMode(true)}
                >
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => handleDelete(sel)}
                >
                  Delete
                </Button>
              </div>
            )}
            <span {...stylex.props(styles.wideOnly)}>
              <Button
                variant="quiet"
                xstyle={styles.drawerClose}
                onClick={() => onSelect("")}
                title="Close"
                aria-label="Close"
                icon={<IconX size={20} />}
              />
            </span>
          </div>
          <div {...stylex.props(styles.automationsStack3)}>
            {editMode ? (
              <div {...stylex.props(styles.formInline)}>
                <AutomationForm
                  key={sel.id}
                  kind={sel.slackWatch?.channel ? "watch" : "classic"}
                  initial={sel}
                  prefill={null}
                  onBack={null}
                  onClose={() => setEditMode(false)}
                  onSaved={() => {
                    setEditMode(false);
                    load();
                  }}
                />
              </div>
            ) : (
              <>
                <div {...stylex.props(styles.automationsRow4)}>
                  <Switch
                    checked={sel.enabled}
                    onCheckedChange={(enabled) => handleToggle(sel, enabled)}
                    aria-label={`${sel.name} · ${sel.enabled ? "on" : "off"}`}
                  />
                  <span {...stylex.props(styles.automationsMuted)}>
                    {sel.enabled ? "Enabled" : "Disabled"}
                  </span>
                  {(sel.isRunning || sel.lastRunStatus === "running") && (
                    <WorkingPill />
                  )}
                  {sel.enabled && sel.nextRunAt && (
                    <span {...stylex.props(styles.automationsMuted2)}>
                      next run {formatNext(sel.nextRunAt)}
                    </span>
                  )}
                </div>

                <div>
                  <div {...stylex.props(styles.sectionLabel)}>Instructions</div>
                  <div {...stylex.props(styles.automationsChip)}>
                    {sel.prompt}
                  </div>
                </div>

                <div>
                  <div {...stylex.props(styles.sectionLabel)}>
                    Configuration
                  </div>
                  <div {...stylex.props(styles.automationsGrid)}>
                    <DetailKey>Trigger</DetailKey>
                    <span {...stylex.props(styles.automationsMuted3)}>
                      {sel.slackWatch?.channel ? (
                        <>
                          watches{" "}
                          <Badge tone="warning">
                            #{sel.slackWatch.channel}
                          </Badge>{" "}
                          · one run per top-level message
                        </>
                      ) : (
                        <>
                          {sel.schedule && (
                            <>
                              {scheduleLabel(sel.schedule) &&
                                `${scheduleLabel(sel.schedule)} · `}
                              <Badge title="Cron, UTC">{sel.schedule}</Badge>
                            </>
                          )}
                          {sel.schedule && sel.eventKey && " · "}
                          {sel.eventKey && <>on {eventLabel(sel.eventKey)}</>}
                          {!sel.schedule &&
                            !sel.eventKey &&
                            (sel.webhookEnabled === false
                              ? "manual only"
                              : "webhook / manual only")}
                        </>
                      )}
                    </span>

                    <DetailKey>Mode</DetailKey>
                    <span {...stylex.props(styles.automationsMuted4)}>
                      {sel.mode === "scratch"
                        ? sel.sandbox
                          ? "Scratch · disposable Sandbox workspace"
                          : "Scratch · full shell in an empty directory"
                        : sel.mode === "ask"
                          ? sel.sandbox
                            ? "Ask · disposable Sandbox workspace"
                            : "Ask · read-only on the main checkout"
                          : sel.sandbox
                            ? "Code · disposable Sandbox workspace"
                            : "Code · isolated worktree, can open PRs"}
                    </span>

                    <DetailKey>Environment</DetailKey>
                    <span {...stylex.props(styles.automationsMuted4)}>
                      {sel.sandbox
                        ? sandboxStatus?.automation?.available
                          ? `${sandboxProviderLabel(sandboxStatus.automation.provider)} · fresh disposable Executor`
                          : `Sandbox unavailable${sandboxStatus?.automation?.reason ? ` · ${sandboxStatus.automation.reason}` : ""}`
                        : "Host worktree"}
                    </span>

                    <DetailKey>Model</DetailKey>
                    <span {...stylex.props(styles.automationsMuted4)}>
                      {sel.model || `${defaultModel || "default"} (default)`}
                      {sel.fallbackModel && sel.fallbackModel !== "none" && (
                        <span
                          {...stylex.props(styles.automationsMuted5)}
                          title="Used only when every account for the primary model has hit its usage limit"
                        >
                          {" "}
                          · falls back to {sel.fallbackModel}
                        </span>
                      )}
                    </span>

                    {sel.accountId && (
                      <>
                        <DetailKey>Account</DetailKey>
                        <span {...stylex.props(styles.automationsMuted4)}>
                          {providerAccountLabel(
                            providerAccounts.find(
                              (x) => x.id === sel.accountId,
                            ) ?? {
                              name: "pinned account",
                            },
                          )}
                          <span {...stylex.props(styles.automationsMuted5)}>
                            {sel.accountStrict === false
                              ? " · preferred, falls back to the shared pool"
                              : " · hard pin (cost cap)"}
                            {sel.usageCredits
                              ? " · paid usage-credits allowed"
                              : ""}
                          </span>
                        </span>
                      </>
                    )}

                    <DetailKey>MCPs</DetailKey>
                    <span {...stylex.props(styles.automationsMuted3)}>
                      {sel.mcpServers === undefined
                        ? "all connectors"
                        : sel.mcpServers.length === 0
                          ? "none"
                          : sel.mcpServers.join(", ")}
                    </span>

                    {sel.mcpRunAs && (
                      <>
                        <DetailKey>MCP sign-ins</DetailKey>
                        <span {...stylex.props(styles.automationsMuted3)}>
                          {sel.mcpRunAs.person}
                          <span {...stylex.props(styles.automationsMuted5)}>
                            {` · ${sel.mcpRunAs.servers.join(", ")}`}
                          </span>
                        </span>
                      </>
                    )}

                    {sel.inputs?.length ? (
                      <>
                        <DetailKey>Inputs</DetailKey>
                        <span {...stylex.props(styles.automationsMuted3)}>
                          {sel.inputs
                            .map(
                              (input) =>
                                input.label ||
                                (input.source.type === "slack_channel"
                                  ? `Slack ${input.source.channel}`
                                  : input.source.automationId === "self"
                                    ? "previous reports"
                                    : `reports ${input.source.automationId}`),
                            )
                            .join(", ")}
                        </span>
                      </>
                    ) : null}

                    {sel.outputs?.length ? (
                      <>
                        <DetailKey>Outputs</DetailKey>
                        <span {...stylex.props(styles.automationsMuted3)}>
                          {sel.outputs
                            .map((output) => {
                              if (output.type === "report")
                                return `Reports · ${output.publish || "always"}`;
                              return `Slack ${output.channel} · ${output.enabled === false ? "disabled" : `${output.minUrgency || "high"}/${output.minConfidence || "high"}`}`;
                            })
                            .join(", ")}
                        </span>
                      </>
                    ) : null}

                    {sel.webhookEnabled !== false && sel.webhookSecret && (
                      <>
                        <DetailKey>Webhook</DetailKey>
                        <WebhookUrl id={sel.id} secret={sel.webhookSecret} />
                      </>
                    )}

                    <DetailKey>Created</DetailKey>
                    <span {...stylex.props(styles.automationsMuted4)}>
                      by {sel.createdBy}
                      {sel.createdAt &&
                        ` · ${new Date(sel.createdAt).toLocaleDateString(
                          undefined,
                          {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          },
                        )}`}
                    </span>
                  </div>
                </div>

                <div>
                  <div {...stylex.props(styles.sectionLabel)}>Activity</div>
                  {sel.lastRunAt ? (
                    <div {...stylex.props(styles.automationsMuted6)}>
                      last run {relativeTime(sel.lastRunAt)}
                      {sel.lastTrigger ? ` via ${sel.lastTrigger}` : ""}
                      {sel.lastRunStatus === "ok" && (
                        <span {...stylex.props(styles.automationsTone)}>
                          {" "}
                          ✓
                        </span>
                      )}
                      {sel.lastRunStatus === "error" && (
                        <span
                          {...stylex.props(styles.automationsTone2)}
                          title={sel.lastRunError}
                        >
                          {" "}
                          ✗
                        </span>
                      )}
                      {sel.lastRunSessionId && (
                        <>
                          {" · "}
                          <a
                            {...stylex.props(styles.link)}
                            onClick={(e) => {
                              e.preventDefault();
                              onOpenSession(sel.lastRunSessionId!);
                            }}
                            href={`${BASE_PATH}/session/${sel.lastRunSessionId}`}
                          >
                            <AgentName sessionId={sel.lastRunSessionId} />
                          </a>
                        </>
                      )}
                    </div>
                  ) : (
                    <div {...stylex.props(styles.automationsMuted7)}>
                      No runs yet.
                    </div>
                  )}
                  {(sel.runs?.length ?? 0) > 0 && (
                    <>
                      <TriggerGraph runs={sel.runs!} />
                      <RunLedger
                        runs={sel.runs!}
                        onOpenSession={onOpenSession}
                        onRetrigger={handleRetrigger}
                      />
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </aside>
      )}

      {showModal && (
        <CreateAutomationModal
          onClose={() => setShowModal(false)}
          onSaved={() => {
            setShowModal(false);
            load();
          }}
        />
      )}
    </div>
  );
  if (!asPage) return body;
  return (
    <Page
      title="Automations"
      width={sel ? "full" : "column"}
      scroll={false}
      action={primary}
    >
      {body}
    </Page>
  );
}

/**
 * The row's leading glyph: what makes this automation run. Most of them are
 * the clock, which is the point. The few that aren't (an event, a webhook, a
 * watched channel) are what you scan for, and they now show up without
 * reading the line under the name.
 */
function TriggerIcon({ automation }: { automation: Automation }) {
  const Icon = automation.slackWatch
    ? IconHash
    : automation.schedule
      ? IconClock
      : automation.eventKey
        ? IconBolt
        : automation.webhookEnabled === false
          ? IconPlayOutline
          : IconPlug;
  return (
    <span
      {...stylex.props(styles.triggerIcon, !automation.enabled && styles.off)}
    >
      {/* The standalone glyph size in a 20px slot: these glyphs draw small
          in the 24px grid, so the inline size read a step lighter than the
          name beside it. */}
      <Icon size={22} />
    </span>
  );
}

/** One-line trigger summary for the list rows. */
function triggerSummary(a: Automation): string {
  if (a.slackWatch) return `watching #${a.slackWatch.channel}`;
  const parts: string[] = [];
  if (a.schedule) parts.push(a.schedule);
  if (a.eventKey) parts.push(`on ${a.eventKey}`);
  if (!parts.length)
    parts.push(a.webhookEnabled === false ? "manual only" : "webhook / manual");
  return parts.join(" · ");
}

/** The preset's human label for a cron, when it matches one ("Daily · 9:00 AM PT"). */
function scheduleLabel(cron: string): string | null {
  const p = PRESETS.find((p) => p.cron === cron && p.cron && p.cron !== CUSTOM);
  return p ? p.label : null;
}

function eventLabel(key: string): string {
  return EVENT_OPTIONS.find((o) => o.key === key)?.label || key;
}

/** Left column of the drawer's Configuration grid. */
function DetailKey({ children }: { children: React.ReactNode }) {
  return <span {...stylex.props(styles.detailKeyMuted)}>{children}</span>;
}

// ── Trigger history graph ────────────────────────────────────

const GRAPH_DAYS = 30;
const SLOT = 9; // 7px bar + 2px gap
const PLOT_H = 26;

/** Runs-per-day bar strip for the last 30 days. Status is state, so it uses
 *  the reserved status tokens (green/yellow/red); per-bar tooltips carry the
 *  counts in text and the expanded run ledger is the table view. */
function TriggerGraph({
  runs,
  compact,
}: {
  runs: AutomationRun[];
  compact?: boolean;
}) {
  const buckets = (() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const out = Array.from({ length: GRAPH_DAYS }, (_, i) => {
      const date = new Date(
        today.getTime() - (GRAPH_DAYS - 1 - i) * 86_400_000,
      );
      return { date, ok: 0, error: 0, running: 0 };
    });
    for (const r of runs) {
      const d = new Date(r.at);
      d.setHours(0, 0, 0, 0);
      const idx = Math.round(
        (d.getTime() - out[0].date.getTime()) / 86_400_000,
      );
      if (idx >= 0 && idx < out.length) out[idx][r.status]++;
    }
    return out;
  })();

  const max = Math.max(1, ...buckets.map((b) => b.ok + b.error + b.running));
  const total = buckets.reduce((n, b) => n + b.ok + b.error + b.running, 0);
  if (total === 0) return null;

  return (
    <div {...stylex.props(styles.graph, !compact && styles.graphSpaced)}>
      <svg
        width={GRAPH_DAYS * SLOT - 2}
        height={PLOT_H + 1}
        role="img"
        aria-label={`Trigger history: ${total} runs in the last ${GRAPH_DAYS} days`}
        {...stylex.props(styles.triggerGraphGlyph)}
      >
        {/* baseline */}
        <rect
          x={0}
          y={PLOT_H}
          width={GRAPH_DAYS * SLOT - 2}
          height={1}
          fill="var(--border)"
        />
        {buckets.map((b, i) => {
          const count = b.ok + b.error + b.running;
          const label = b.date.toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
          });
          if (count === 0) {
            return (
              <rect
                key={i}
                x={i * SLOT}
                y={PLOT_H - 2}
                width={SLOT - 2}
                height={2}
                rx={1}
                fill="var(--border)"
              >
                <title>{`${label} · no runs`}</title>
              </rect>
            );
          }
          const h = Math.max(4, Math.round((count / max) * PLOT_H));
          const fill =
            b.error > 0
              ? "var(--red)"
              : b.running > 0
                ? "var(--yellow)"
                : "var(--green)";
          const parts = [
            b.ok ? `${b.ok} ok` : "",
            b.error ? `${b.error} failed` : "",
            b.running ? `${b.running} running` : "",
          ].filter(Boolean);
          // rx 3 of a 7px bar rounds the cap without closing it into a
          // capsule, so a tall bar still shows a straight side to read a
          // height off. Short ones pill anyway: ry clamps to half the height.
          return (
            <rect
              key={i}
              x={i * SLOT}
              y={PLOT_H - h}
              width={SLOT - 2}
              height={h}
              rx={3}
              fill={fill}
            >
              <title>{`${label} · ${count} run${count === 1 ? "" : "s"} (${parts.join(", ")})`}</title>
            </rect>
          );
        })}
      </svg>
      {!compact && (
        <span {...stylex.props(styles.triggerGraphMeta)}>
          {total} run{total === 1 ? "" : "s"} · last {GRAPH_DAYS}d
        </span>
      )}
    </div>
  );
}

/** Expandable run-history ledger for one automation (newest first). */
function RunLedger({
  runs,
  onOpenSession,
  onRetrigger,
}: {
  runs: AutomationRun[];
  onOpenSession: (sessionId: string) => void;
  onRetrigger: (sessionId: string) => void;
}) {
  return (
    <div {...stylex.props(styles.runLedgerStack)}>
      {runs.map((r) => (
        <div key={r.sessionId + r.at} {...stylex.props(styles.runLedgerRow)}>
          {r.status === "running" ? (
            <span {...stylex.props(styles.runLedgerTone)}>●</span>
          ) : r.status === "ok" ? (
            <span {...stylex.props(styles.runLedgerTone2)}>✓</span>
          ) : (
            <span {...stylex.props(styles.runLedgerTone3)} title={r.error}>
              ✗
            </span>
          )}
          <span
            {...stylex.props(styles.runLedgerText)}
            title={new Date(r.at).toLocaleString()}
          >
            {relativeTime(r.at)}
          </span>
          <span {...stylex.props(styles.runLedgerMuted)}>via {r.trigger}</span>
          {r.durationMs != null && (
            <span {...stylex.props(styles.runLedgerMuted)}>
              {formatDuration(r.durationMs)}
            </span>
          )}
          {r.error && (
            <span {...stylex.props(styles.runLedgerTone4)} title={r.error}>
              {r.error}
            </span>
          )}
          <a
            {...stylex.props(styles.link, styles.runLink)}
            href={`${BASE_PATH}/session/${r.sessionId}`}
            onClick={(e) => {
              e.preventDefault();
              onOpenSession(r.sessionId);
            }}
          >
            <AgentName sessionId={r.sessionId} />
          </a>
          {r.status !== "running" && (
            <Button
              variant="quiet"
              size="sm"
              xstyle={styles.retrigger}
              title={
                r.trigger === "event" || r.trigger === "webhook"
                  ? "Start a fresh run replaying this run's triggering event"
                  : "Start a fresh run of this automation"
              }
              onClick={() => onRetrigger(r.sessionId)}
            >
              Retrigger
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}

/** Secret webhook URL as a Configuration-grid value: truncated URL + copy. */
function WebhookUrl({ id, secret }: { id: string; secret: string }) {
  const [copied, setCopied] = useState(false);
  const url = `${WEBHOOK_BASE_URL}/automations/${id}/${secret}`;

  return (
    <span {...stylex.props(styles.webhookUrlRow)}>
      <span {...stylex.props(styles.webhookUrlMeta)} title={url}>
        POST {url.replace(secret, secret.slice(0, 6) + "…")}
      </span>
      <Button
        size="sm"
        variant="soft"
        xstyle={styles.noShrink}
        onClick={() => {
          navigator.clipboard.writeText(url).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
      >
        {copied ? "Copied ✓" : "Copy URL"}
      </Button>
    </span>
  );
}

function formatNext(iso: string): string {
  const diff = new Date(iso).getTime() - Date.now();
  if (diff < 60_000) return "in <1m";
  if (diff < 3_600_000) return `in ${Math.round(diff / 60_000)}m`;
  if (diff < 86_400_000) return `in ${Math.round(diff / 3_600_000)}h`;
  return `in ${Math.round(diff / 86_400_000)}d`;
}

// ── Create / edit modal ──────────────────────────────────────

type Step = "type" | "classic" | "watch";

const CATEGORY_LABELS: Record<AutomationTemplate["category"], string> = {
  sweep: "Sweep",
  digest: "Digest",
  investigator: "Investigator",
  triage: "Triage",
  hygiene: "Hygiene",
};

/** Create-only: editing renders AutomationForm in the detail drawer instead. */
function CreateAutomationModal({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const [step, setStep] = useState<Step>("type");
  const [prefill, setPrefill] = useState<AutomationDraft | null>(null);
  // The page mounts this only while it should be open, so the enter animation
  // needs one frame at open={false} first (see ui/modal.tsx).
  const open = useEnterOnMount();
  // Describing it is the first path on offer, so the caret starts there rather
  // than on the close button Base UI would otherwise pick.
  const describeRef = React.useRef<HTMLTextAreaElement>(null);

  return (
    <Modal.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Modal.Content
        width="2xl"
        initialFocus={step === "type" ? describeRef : undefined}
      >
        {step === "type" ? (
          <TypeChooser
            describeRef={describeRef}
            onPick={(draft, s) => {
              setPrefill(draft);
              setStep(s);
            }}
          />
        ) : (
          <>
            <Modal.Header
              title={
                step === "watch" ? "Watch a Slack channel" : "New automation"
              }
              description={
                step === "watch"
                  ? `${AGENT_NAME} triages every new message in the channel.`
                  : "Runs on a schedule, an internal event, or a webhook."
              }
            />
            <div {...stylex.props(styles.formInline)}>
              <AutomationForm
                kind={step}
                initial={null}
                prefill={prefill}
                onBack={() => setStep("type")}
                onClose={onClose}
                onSaved={onSaved}
              />
            </div>
          </>
        )}
      </Modal.Content>
    </Modal.Root>
  );
}

/**
 * One starting point: a blank type, or a template. Same anatomy as a row in
 * the list this creates — trigger glyph, name, one line about it — so the
 * choice looks like the thing it makes.
 */
function ChooserRow({
  icon: Icon,
  title,
  description,
  meta,
  onClick,
}: {
  icon: IconComponent;
  title: string;
  description: string;
  meta?: string;
  onClick: () => void;
}) {
  return (
    <ListRow xstyle={styles.chooserRow} onClick={onClick}>
      {/* The glyph at the list rows' size. */}
      <span {...stylex.props(styles.chooserRowRow)}>
        <Icon size={22} />
      </span>
      <span {...stylex.props(styles.chooserRowStack)}>
        <span {...stylex.props(styles.chooserRowTitle)} data-setting-title>
          {title}
        </span>
        <span {...stylex.props(styles.chooserRowMuted)}>{description}</span>
      </span>
      {meta && <span {...stylex.props(styles.chooserRowMeta)}>{meta}</span>}
    </ListRow>
  );
}

/** Step 1: describe it, start blank, or start from a template. */
function TypeChooser({
  describeRef,
  onPick,
}: {
  describeRef: React.RefObject<HTMLTextAreaElement | null>;
  onPick: (
    prefill: AutomationDraft | null,
    step: Exclude<Step, "type">,
  ) => void;
}) {
  const [templates, setTemplates] = useState<AutomationTemplate[]>([]);
  const [templateLoadError, setTemplateLoadError] = useState<string | null>(
    null,
  );
  const [description, setDescription] = useState("");
  const [drafting, setDrafting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAutomationTemplates()
      .then(setTemplates)
      .catch((cause: unknown) =>
        setTemplateLoadError(
          errorMessage(cause, "Could not load automation templates"),
        ),
      );
  }, []);

  async function handleDraft() {
    if (description.trim().length < 10 || drafting) return;
    setDrafting(true);
    setError(null);
    try {
      onPick(await draftAutomationApi(description), "classic");
    } catch (cause: unknown) {
      setError(errorMessage(cause, "Could not draft automation"));
      setDrafting(false);
    }
  }

  return (
    <>
      <Modal.Header
        title="New automation"
        description="Describe what you want, or start from a template. Everything stays editable."
      />

      <div {...stylex.props(styles.typeChooserStack)}>
        <Textarea
          ref={describeRef}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleDraft();
          }}
          rows={2}
          aria-label="Describe the automation"
          placeholder="Every weekday morning, check Sentry for new errors and rank them by impact"
        />
        {error && (
          <InlineAlert onDismiss={() => setError(null)}>{error}</InlineAlert>
        )}
        {templateLoadError && (
          <InlineAlert onDismiss={() => setTemplateLoadError(null)}>
            {templateLoadError}
          </InlineAlert>
        )}
        <div {...stylex.props(styles.typeChooserRow)}>
          <Button
            variant="primary"
            onClick={handleDraft}
            disabled={drafting || description.trim().length < 10}
          >
            {drafting ? "Drafting…" : "Draft it"}
          </Button>
        </div>
      </div>

      {/* Outdented by the rows' own padding, so each group's label shares an x
          with the rows under it (see src/frontend/AGENTS.md). */}
      <div {...stylex.props(styles.typeChooserBox)}>
        <div {...stylex.props(styles.sectionLabel, styles.sectionLabelInset)}>
          Start from scratch
        </div>
        <ChooserRow
          icon={IconClock}
          title="Schedule, event or webhook"
          description={`${AGENT_NAME} runs once each time the trigger fires.`}
          onClick={() => onPick(null, "classic")}
        />
        <ChooserRow
          icon={IconHash}
          title="Slack channel watch"
          description={`${AGENT_NAME} triages every new message, with the channel's memory as context.`}
          onClick={() => onPick(null, "watch")}
        />
      </div>

      {templates.length > 0 && (
        <div {...stylex.props(styles.typeChooserStack2)}>
          <div {...stylex.props(styles.sectionLabel, styles.sectionLabelInset)}>
            Templates
          </div>
          {/* The gallery scrolls inside the dialog rather than growing it, so
              the describe field and the two blank starts stay on screen. */}
          <div {...stylex.props(styles.templates)}>
            {templates.map((t) => (
              <ChooserRow
                key={t.id}
                icon={t.schedule ? IconClock : t.eventKey ? IconBolt : IconPlug}
                title={t.name}
                description={t.description}
                meta={CATEGORY_LABELS[t.category] || t.category}
                onClick={() => onPick(t, "classic")}
              />
            ))}
          </div>
        </div>
      )}
    </>
  );
}

// ── MCP multi-select picker ──────────────────────────────────

/** Devin-style connector picker. `value` semantics match the server:
 *  undefined = all servers, [] = none, else the named allowlist. */
function McpPicker({
  value,
  onChange,
}: {
  value: string[] | undefined;
  onChange: (v: string[] | undefined) => void;
}) {
  const [servers, setServers] = useState<
    Array<{ name: string; status: string }>
  >([]);
  const [search, setSearch] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    fetchConnections()
      .then((c) =>
        setServers(
          (c.mcpServers || []).map((server) => ({
            name: server.name,
            status: server.status,
          })),
        ),
      )
      .catch((cause: unknown) =>
        setLoadError(errorMessage(cause, "Could not load MCP servers")),
      );
  }, []);

  const all = value === undefined;
  const selected = value || [];
  const shown = servers.filter((s) =>
    s.name.toLowerCase().includes(search.trim().toLowerCase()),
  );

  function toggle(name: string) {
    if (all) {
      // Leaving "all" mode by picking: start an explicit list with just this one
      onChange([name]);
      return;
    }
    onChange(
      selected.includes(name)
        ? selected.filter((n) => n !== name)
        : [...selected, name],
    );
  }

  return (
    <div {...stylex.props(styles.mcpPickerStack)}>
      <div {...stylex.props(styles.mcpPickerRow)}>
        <span {...stylex.props(styles.mcpPickerText)}>MCPs</span>
        <span {...stylex.props(styles.mcpPickerMuted)}>
          Select which connectors this automation's runs can use
        </span>
        <a
          {...stylex.props(styles.mcpPickerLink)}
          href={`${BASE_PATH}/settings`}
        >
          Manage MCPs
        </a>
      </div>
      {loadError && (
        <InlineAlert onDismiss={() => setLoadError(null)}>
          {loadError}
        </InlineAlert>
      )}
      <div {...stylex.props(styles.mcpPickerChip)}>
        <div {...stylex.props(styles.mcpPickerRow2)}>
          {/* Bare on purpose: the picker's own panel is the surface, so a
              second well inside it would read as a box in a box. */}
          <Input
            appearance="bare"
            size="sm"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search MCPs…"
            xstyle={styles.searchField}
          />
          <span {...stylex.props(styles.mcpPickerMeta)}>
            {all ? "all connectors" : `${selected.length} selected`}
          </span>
        </div>
        <label {...stylex.props(styles.mcpPickerLabel)}>
          <Checkbox
            checked={all}
            onCheckedChange={() => onChange(all ? [] : undefined)}
          />
          <span {...stylex.props(styles.mcpPickerText2)}>All connectors</span>
          <span {...stylex.props(styles.mcpPickerMeta2)}>
            every configured server (pre-least-privilege default)
          </span>
        </label>
        <div {...stylex.props(styles.mcpList)}>
          {shown.map((s) => (
            <label key={s.name} {...stylex.props(styles.mcpPickerLabel2)}>
              <Checkbox
                checked={all || selected.includes(s.name)}
                onCheckedChange={() => toggle(s.name)}
              />
              <span {...stylex.props(styles.mcpPickerText2)}>{s.name}</span>
              {s.status !== "connected" && s.status !== "ready" && (
                <span {...stylex.props(styles.mcpPickerMeta3)}>{s.status}</span>
              )}
            </label>
          ))}
          {shown.length === 0 && (
            <div {...stylex.props(styles.mcpPickerMuted2)}>
              No connectors match.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Classic / watch form (step 2) ────────────────────────────

/** " (Claude)" / " (OpenAI Codex)" by the model's ACCOUNT POOL — the engine
 *  provider ("pi"/"pi") says nothing about whose subscription pays, and
 *  keying off it labeled every engine entry "(Claude)". Pool-less models get
 *  no suffix. */
function accountPoolSuffix(m: ModelOption): string {
  if (m.accountProvider === "codex") return " (OpenAI Codex)";
  if (m.accountProvider === "claude") return " (Claude)";
  if (m.accountProvider === "xai") return " (SuperGrok)";
  return "";
}

/** The fields themselves. Both hosts (the detail drawer and the create dialog)
 *  already name the surface, so the form carries no heading of its own. It only
 *  adds Back to its actions when there is a step to go back to. */
function AutomationForm({
  kind,
  initial,
  prefill,
  onBack,
  onClose,
  onSaved,
}: {
  kind: "classic" | "watch";
  initial: Automation | null;
  prefill?: AutomationDraft | null;
  onBack: (() => void) | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const startSchedule = initial
    ? initial.schedule
    : (prefill?.schedule ?? PRESETS[2].cron);
  const matchesPreset = PRESETS.some(
    (p) => p.cron === startSchedule && p.cron !== CUSTOM,
  );
  const initialPreset = matchesPreset ? startSchedule : CUSTOM;

  const [name, setName] = useState(initial?.name || prefill?.name || "");
  const [prompt, setPrompt] = useState(
    initial?.prompt || prefill?.prompt || "",
  );
  const [preset, setPreset] = useState(initialPreset);
  const [customCron, setCustomCron] = useState(
    !matchesPreset ? startSchedule : "",
  );
  const [mode, setMode] = useState<"ask" | "code" | "scratch">(
    initial?.mode || prefill?.mode || "ask",
  );
  const [eventKey, setEventKey] = useState(
    initial?.eventKey || prefill?.eventKey || "",
  );
  const [watchChannel, setWatchChannel] = useState(
    initial?.slackWatch?.channel || "",
  );
  const [webhookEnabled, setWebhookEnabled] = useState(
    initial ? initial.webhookEnabled !== false : false,
  );
  const [inputs, setInputs] = useState<AutomationInput[]>(() =>
    initial?.inputs ? structuredClone(initial.inputs) : [],
  );
  const [outputs, setOutputs] = useState<AutomationOutput[]>(() =>
    initial?.outputs ? structuredClone(initial.outputs) : [],
  );
  const [mcpServers, setMcpServers] = useState<string[] | undefined>(
    initial
      ? initial.mcpServers
      : (prefill?.mcpServers ?? (kind === "watch" ? ["slack"] : undefined)),
  );
  // Who is accountable for what this automation does to the codebase. Empty
  // means nobody has taken it, which is what every automation written before
  // owners existed still says.
  const [owner, setOwner] = useState(initial?.owner || "");
  const [workspaceId, setWorkspaceId] = useState(initial?.workspaceId || "");
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [model, setModel] = useState(initial?.model || "");
  const [fallbackModel, setFallbackModel] = useState(
    initial?.fallbackModel || "",
  );
  const [accountId, setAccountId] = useState(initial?.accountId || "");
  const [accountStrict, setAccountStrict] = useState(
    initial?.accountStrict !== false,
  );
  const [usageCredits, setUsageCredits] = useState(!!initial?.usageCredits);
  // "Run MCP sign-ins as". Only the signed-in person can pick themselves; a
  // value naming someone else can be kept or cleared, never chosen.
  const me = getCurrentUser();
  const initialRunAs = initial?.mcpRunAs?.person;
  const initialRunAsIsMe =
    !!initialRunAs && initialRunAs.split(" ")[0] === me.split(" ")[0];
  const [runAs, setRunAs] = useState<"" | "me" | "keep">(
    initialRunAs ? (initialRunAsIsMe ? "me" : "keep") : "",
  );
  const [sandbox, setSandbox] = useState(!!initial?.sandbox);
  const [sandboxAvailability, setSandboxAvailability] = useState<
    SandboxStatusInfo["automation"] | null
  >(null);
  const [sandboxProviders, setSandboxProviders] = useState<
    SandboxStatusInfo["providers"]
  >([]);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [defaultModel, setDefaultModel] = useState("");
  const [modelLoadError, setModelLoadError] = useState<string | null>(null);
  const [workspaceLoadError, setWorkspaceLoadError] = useState<string | null>(
    null,
  );
  const {
    accounts: providerAccounts,
    loadError: providerAccountsError,
    setLoadError: setProviderAccountsError,
  } = useProviderAccounts();

  useEffect(() => {
    fetchModels("automations")
      .then((m) => {
        setModels(m.models);
        setDefaultModel(m.default);
      })
      .catch((cause: unknown) =>
        setModelLoadError(errorMessage(cause, "Could not load models")),
      );
    fetchWorkspaces({
      onError: (cause) =>
        setWorkspaceLoadError(errorMessage(cause, "Could not load workspaces")),
    }).then(setWorkspaces);
    fetchSandboxStatus(getCurrentUser())
      .then((status) => {
        setSandboxProviders(status.providers);
        setSandboxAvailability(
          status.automation || {
            provider: "daytona",
            available: false,
            reason: "The server does not support sandbox automations yet.",
          },
        );
      })
      .catch((cause: unknown) =>
        setSandboxAvailability({
          provider: "daytona",
          available: false,
          reason: errorMessage(
            cause,
            "Could not check sandbox automation availability",
          ),
        }),
      );
  }, []);
  const effectiveModel = model || defaultModel;
  const accountProvider = models.find(
    (item) => item.id === effectiveModel,
  )?.accountProvider;
  const eligibleAccounts = providerAccounts.filter(
    (account) => account.provider === accountProvider,
  );
  useEffect(() => {
    const account = providerAccounts.find((item) => item.id === accountId);
    if (account && account.provider !== accountProvider) setAccountId("");
  }, [accountId, accountProvider, providerAccounts]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isWatch = kind === "watch";
  const schedule = isWatch
    ? ""
    : preset === CUSTOM
      ? customCron.trim()
      : preset;
  const scheduleValid =
    isWatch || preset !== CUSTOM || customCron.trim().length > 0;
  const watchValid =
    !isWatch || /^[CG][A-Z0-9]{6,}$/i.test(watchChannel.trim());

  /** Send mcpRunAs only when it changes, or when your own one should follow
   *  an edited MCP list. Every other save leaves the stored value alone. */
  function mcpRunAsPatch(): Pick<AutomationPatch, "mcpRunAs"> {
    if (runAs === "" && initialRunAs) return { mcpRunAs: "" };
    if (runAs !== "me") return {};
    const listChanged =
      (mcpServers ?? []).join("\n") !== (initial?.mcpServers ?? []).join("\n");
    return !initialRunAsIsMe || listChanged ? { mcpRunAs: me } : {};
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const slackWatch = isWatch
        ? { channel: watchChannel.trim().toUpperCase() }
        : initial?.slackWatch
          ? { channel: "" } // editing a watch automation into a classic one clears it
          : undefined;
      if (initial) {
        await updateAutomationApi(initial.id, {
          name,
          prompt,
          schedule,
          mode,
          eventKey: isWatch ? "" : eventKey,
          model,
          fallbackModel,
          accountId,
          accountStrict,
          usageCredits,
          sandbox,
          mcpServers: mcpServers ?? null,
          slackWatch,
          webhookEnabled: isWatch ? false : webhookEnabled,
          inputs: isWatch ? [] : inputs,
          outputs: isWatch ? [] : outputs,
          owner: owner.trim(),
          workspaceId,
          ...mcpRunAsPatch(),
        });
      } else {
        await createAutomationApi({
          name,
          prompt,
          schedule,
          mode,
          eventKey: (!isWatch && eventKey) || undefined,
          model: model || undefined,
          fallbackModel: fallbackModel || undefined,
          accountId: accountId || undefined,
          accountStrict: accountId && !accountStrict ? false : undefined,
          usageCredits: usageCredits || undefined,
          sandbox: sandbox || undefined,
          mcpServers,
          slackWatch,
          webhookEnabled: isWatch ? false : webhookEnabled,
          inputs: isWatch ? undefined : inputs,
          outputs: isWatch ? undefined : outputs,
          ...mcpRunAsPatch(),
          owner: owner.trim() || undefined,
          workspaceId: workspaceId || undefined,
          createdBy: getCurrentUser(),
        });
      }
      onSaved();
    } catch (cause: unknown) {
      setError(errorMessage(cause, "Could not save automation"));
      setSaving(false);
    }
  }

  return (
    <>
      <label {...stylex.props(formStyles.fieldLabel)}>
        Automation name
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={
            isWatch ? "Support channel triage" : "Daily PR review sweep"
          }
        />
      </label>

      <div {...stylex.props(styles.automationFormRow)}>
        <label {...stylex.props(formStyles.fieldLabel)}>
          Owner
          <Input
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
            placeholder={getCurrentUser() || "Kent"}
          />
          <span {...stylex.props(styles.automationFormMuted)}>
            Who reviews what it does. It appears in their sidebar.
          </span>
        </label>
        <label {...stylex.props(formStyles.fieldLabel)}>
          Workspace
          <Select
            value={workspaceId}
            onChange={(e) => setWorkspaceId(e.target.value)}
          >
            <option value="">No workspace</option>
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </Select>
          <span {...stylex.props(styles.automationFormMuted)}>
            Files the automation under a workspace. Its runs stay in the
            Automations section.
          </span>
        </label>
      </div>

      {isWatch ? (
        <label {...stylex.props(formStyles.fieldLabel)}>
          Slack channel: what channel should {AGENT_NAME} watch?
          <Input
            value={watchChannel}
            onChange={(e) => setWatchChannel(e.target.value)}
            placeholder="C0123456789 (channel id)"
            className="mono-input"
          />
          <span {...stylex.props(styles.automationFormMuted)}>
            Invite @{AGENT_NAME} to the channel first. The bot only receives
            messages for channels it's a member of. One run per top-level
            message; thread replies don't re-trigger. Channel id is in the
            channel's “About” tab.
          </span>
        </label>
      ) : (
        <div {...stylex.props(styles.automationFormStack)}>
          <div>
            <span {...stylex.props(styles.automationFormText)}>Triggers</span>
            <span {...stylex.props(styles.automationFormMuted2)}>
              Run the automation when any of these conditions are met
            </span>
          </div>
          <div {...stylex.props(styles.automationFormStack2)}>
            <label {...stylex.props(formStyles.fieldLabel)}>
              Schedule
              <Select
                value={preset}
                onChange={(e) => setPreset(e.target.value)}
              >
                {PRESETS.map((p) => (
                  <option key={p.label} value={p.cron}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </label>
            {preset === CUSTOM && (
              <label {...stylex.props(formStyles.fieldLabel)}>
                Cron expression (UTC)
                <Input
                  value={customCron}
                  onChange={(e) => setCustomCron(e.target.value)}
                  placeholder="0 16 * * 1-5"
                  className="mono-input"
                />
              </label>
            )}
            <label {...stylex.props(formStyles.fieldLabel)}>
              Internal event
              <Select
                value={eventKey}
                onChange={(e) => setEventKey(e.target.value)}
              >
                <option value="">None</option>
                {EVENT_OPTIONS.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </label>
            <div {...stylex.props(styles.automationFormMuted3)}>
              Schedules and events can be combined. Manual “Run now” is always
              available.
            </div>
            <label {...stylex.props(styles.automationFormLabel)}>
              <Checkbox
                checked={webhookEnabled}
                onCheckedChange={setWebhookEnabled}
              />
              <span>
                Accept webhook triggers
                <span {...stylex.props(styles.automationFormMuted4)}>
                  Creates a secret external POST URL
                </span>
              </span>
            </label>
          </div>
        </div>
      )}

      <label {...stylex.props(formStyles.fieldLabel)}>
        Instructions: what {AGENT_NAME} does{" "}
        {isWatch ? "with each message" : "when triggers activate"}
        <Textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={6}
          xstyle={styles.brief}
          placeholder={
            isWatch
              ? `Tell ${AGENT_NAME} how to handle messages in this channel. e.g. “triage each report: reproduce, check Sentry, file a Linear issue, reply in the thread with what you found.”`
              : `What should ${AGENT_NAME} do on each run?`
          }
        />
      </label>

      <McpPicker value={mcpServers} onChange={setMcpServers} />

      {!isWatch && (
        <AutomationDataFlowEditor
          inputs={inputs}
          outputs={outputs}
          onInputsChange={setInputs}
          onOutputsChange={setOutputs}
        />
      )}

      <div>
        <Button
          size="sm"
          variant="soft"
          onClick={() => setShowAdvanced(!showAdvanced)}
        >
          {showAdvanced ? "Hide advanced" : "Advanced"}
        </Button>
      </div>

      {showAdvanced && (
        <div {...stylex.props(formStyles.formRow, formStyles.formRowWrap)}>
          <label {...stylex.props(formStyles.fieldLabel)}>
            Mode
            <Select
              value={mode}
              onChange={(e) =>
                setMode(
                  e.target.value === "code" || e.target.value === "scratch"
                    ? e.target.value
                    : "ask",
                )
              }
            >
              <option value="ask">Ask · read-only on main</option>
              <option value="scratch">Scratch · full shell, no checkout</option>
              <option value="code">Code · fresh worktree per run</option>
            </Select>
          </label>

          <label
            {...stylex.props(
              formStyles.fieldLabel,
              formStyles.fieldLabelFullRow,
            )}
          >
            Execution environment
            <Select
              value={sandbox ? "daytona" : ""}
              onChange={(event) => {
                const checked = event.target.value === "daytona";
                setSandbox(checked);
                if (checked) {
                  setAccountStrict(true);
                  setFallbackModel("");
                  setMcpServers((current) => current ?? []);
                }
              }}
            >
              <option value="">Host worktree</option>
              <option
                value="daytona"
                disabled={!sandbox && !sandboxAvailability?.available}
              >
                Daytona
                {sandboxAvailability?.available ? "" : " · unavailable"}
              </option>
              {sandboxProviders
                .filter((provider) => provider.id !== "daytona")
                .map((provider) => (
                  <option key={provider.id} value={provider.id} disabled>
                    {sandboxProviderLabel(provider.id)} · unavailable for
                    automations
                  </option>
                ))}
            </Select>
            <span {...stylex.props(styles.automationFormMuted)}>
              {sandboxAvailability?.available
                ? "Daytona uses a fresh disposable Executor with pinned credentials and restricted network access."
                : sandboxAvailability?.reason || "Checking availability"}
            </span>
          </label>

          <label {...stylex.props(formStyles.fieldLabel)}>
            Model
            <Select value={model} onChange={(e) => setModel(e.target.value)}>
              <option value="">
                Default{defaultModel ? ` · ${defaultModel}` : ""}
              </option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                  {accountPoolSuffix(m)}
                </option>
              ))}
            </Select>
          </label>

          <label {...stylex.props(formStyles.fieldLabel)}>
            Fallback (when all accounts hit usage limits)
            <Select
              value={fallbackModel}
              onChange={(e) => setFallbackModel(e.target.value)}
              disabled={sandbox}
            >
              <option value="">None · fail instead of falling back</option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                  {accountPoolSuffix(m)}
                </option>
              ))}
            </Select>
          </label>

          <label
            {...stylex.props(formStyles.fieldLabel)}
            title="Pin runs to one account from the selected model's provider pool."
          >
            Provider account
            <Select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
            >
              <option value="">
                {eligibleAccounts.some((x) =>
                  isAutomationsAccountOwner(x.owner),
                )
                  ? "Auto · Automations accounts, then shared pool"
                  : "Auto · shared pool rotation"}
              </option>
              {eligibleAccounts.map((x) => (
                <option key={x.id} value={x.id}>
                  {providerAccountLabel(x)}
                  {!x.owner
                    ? ""
                    : isAutomationsAccountOwner(x.owner)
                      ? " · Automations"
                      : ` · ${x.owner}'s`}
                </option>
              ))}
            </Select>
          </label>

          {accountId && (
            <label
              {...stylex.props(formStyles.fieldLabel)}
              title="Out of usage, runs switch to the fallback model rather than the shared pool, so this account's limits cap the cost. Prefer it rotates into the pool instead."
            >
              When the pinned account is out of usage
              <Select
                value={accountStrict ? "strict" : "pool"}
                onChange={(e) => setAccountStrict(e.target.value === "strict")}
                disabled={sandbox}
              >
                <option value="strict">
                  This account only · fall back by model (cost cap)
                </option>
                <option value="pool">
                  Prefer it · fall back to the shared pool
                </option>
              </Select>
            </label>
          )}

          <label
            {...stylex.props(formStyles.fieldLabel)}
            title="Pay-as-you-go spend past the subscription's included limits. Only applies to accounts with extra usage enabled at claude.ai, bounded by their monthly credit cap."
          >
            Usage credits
            <Select
              value={usageCredits ? "allow" : "never"}
              onChange={(e) => setUsageCredits(e.target.value === "allow")}
            >
              <option value="never">
                Never · stop or fall back at the limit
              </option>
              <option value="allow">
                Allowed · keep going on paid credits
              </option>
            </Select>
          </label>

          <label
            {...stylex.props(formStyles.fieldLabel)}
            title="Runs use this person's own sign-ins for the MCPs above that have no workspace connection. Only you can choose yourself. Needs an MCP list."
          >
            Run MCP sign-ins as
            <Select
              value={runAs}
              onChange={(e) =>
                setRunAs(
                  e.target.value === "me" || e.target.value === "keep"
                    ? e.target.value
                    : "",
                )
              }
              disabled={mcpServers === undefined && runAs === ""}
            >
              <option value="">Workspace connections only</option>
              {initialRunAs && !initialRunAsIsMe ? (
                <option value="keep">{initialRunAs}</option>
              ) : null}
              <option value="me">Me ({me})</option>
            </Select>
          </label>
        </div>
      )}

      {error && (
        <InlineAlert onDismiss={() => setError(null)}>{error}</InlineAlert>
      )}
      {modelLoadError && (
        <InlineAlert onDismiss={() => setModelLoadError(null)}>
          {modelLoadError}
        </InlineAlert>
      )}
      {workspaceLoadError && (
        <InlineAlert onDismiss={() => setWorkspaceLoadError(null)}>
          {workspaceLoadError}
        </InlineAlert>
      )}
      {providerAccountsError && (
        <InlineAlert onDismiss={() => setProviderAccountsError(null)}>
          {providerAccountsError}
        </InlineAlert>
      )}

      <div {...stylex.props(styles.formActions)}>
        {onBack && (
          <Button
            variant="ghost"
            xstyle={styles.formBack}
            icon={<IconChevronLeft size={20} />}
            onClick={onBack}
            disabled={saving}
          >
            Back
          </Button>
        )}
        <Button variant="ghost" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button
          variant="primary"
          onClick={handleSave}
          disabled={
            saving ||
            !name.trim() ||
            !prompt.trim() ||
            !scheduleValid ||
            !watchValid ||
            (sandbox && (!accountId || sandboxAvailability?.available !== true))
          }
        >
          {saving ? "Saving…" : initial ? "Save changes" : "Create automation"}
        </Button>
      </div>
    </>
  );
}

const styles = stylex.create({
  // The open target under a list row's content: the row look, stretched
  // over the whole row, square and flat.
  openTarget: {
    position: "absolute",
    inset: 0,
    minHeight: 0,
    borderRadius: 0,
    padding: 0,
  },
  // On a page row the wash takes the row's own corner.
  openTargetPage: { borderRadius: radius.control },
  chooserRow: {
    gap: space.s12,
    paddingInline: space.s10,
    paddingBlock: space.s8,
  },

  // The list compressed to a rail beside the open automation.
  rail: {
    display: { default: "flex", [pageMedia.paneNarrow]: "none" },
    minWidth: 0,
    flex: automationsScale.railFlex,
    justifyContent: "center",
    overflowY: "auto",
    borderRightStyle: "solid",
    borderRightWidth: stroke.hairline,
    borderColor: color.line,
    paddingInline: space.s10,
    paddingTop: space.s16,
    paddingBottom: space.s40,
  },
  panel: { alignSelf: "flex-start" },
  header: {
    flexDirection: { default: null, [media.phone]: "column" },
    alignItems: { default: null, [media.phone]: "flex-start" },
    gap: { default: null, [media.phone]: space.s12 },
    marginBottom: { default: null, ":is([data-rail])": space.s12 },
    paddingInline: { default: null, ":is([data-rail])": space.s8 },
  },
  // A block inside the page title's h1, so the h1's own line box does not
  // hold the row to the page title's height.
  railTitle: { display: "block", fontSize: text.itemTitle },
  listRow: {
    position: "relative",
    display: "flex",
    width: "100%",
    minWidth: 0,
    alignItems: "center",
    gap: { default: space.s12, [media.narrow]: space.s10 },
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderColor: color.line,
    paddingInline: { default: space.s10, [media.narrow]: space.s4 },
    paddingBlock: space.s12,
    textAlign: "left",
    fontSize: text.itemTitle,
    color: color.fg,
  },
  listRowText: {
    pointerEvents: "none",
    position: "relative",
    display: "flex",
    minWidth: 0,
    flex: 1,
    flexDirection: "column",
    gap: space.s2,
  },
  off: { opacity: automationsScale.offOpacity },
  listRowPill: {
    pointerEvents: "none",
    position: "relative",
    maxWidth: { default: null, [media.narrow]: automationsScale.pillNarrowMax },
    overflow: { default: null, [media.narrow]: "hidden" },
    textOverflow: { default: null, [media.narrow]: "ellipsis" },
  },
  lastRun: {
    position: "relative",
    display: "flex",
    width: controlHeight.xs,
    height: controlHeight.xs,
    flexShrink: 0,
    alignSelf: "flex-start",
    cursor: "pointer",
    alignItems: "center",
    justifyContent: "center",
  },
  lastRunOk: { color: color.green },
  lastRunError: { color: color.red },
  lastRunGlyph: { display: "flex", scale: automationsScale.statusGlyphScale },
  listRowGraph: {
    position: "relative",
    display: { default: "flex", [media.narrow]: "none" },
    flexShrink: 0,
    cursor: "pointer",
  },
  listRowNext: {
    pointerEvents: "none",
    position: "relative",
    display: { default: null, [media.narrow]: "none" },
    width: automationsScale.nextRunWidth,
    flexShrink: 0,
    textAlign: "right",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  hidden: { display: "none" },
  narrowOnly: {
    display: { default: "none", [pageMedia.paneNarrow]: "contents" },
  },
  wideOnly: {
    display: { default: "contents", [pageMedia.paneNarrow]: "none" },
  },
  drawerBack: { marginInline: `-${space.s8}`, flexShrink: 0 },
  drawerClose: { marginBlock: `-${space.s4}` },
  // The form's own layout, with no chrome: whatever hosts it (the detail
  // drawer, the create dialog) provides the surface, padding and heading.
  formInline: { display: "flex", flexDirection: "column", gap: space.s14 },
  // A multi-line brief keeps paragraph leading.
  brief: { lineHeight: leading.body },
  formActions: {
    display: "flex",
    justifyContent: "flex-end",
    gap: space.s10,
  },
  formBack: { marginInlineEnd: "auto" },
  sectionLabel: {
    marginBottom: space.s6,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.faint,
  },
  sectionLabelInset: { paddingInline: space.s10 },
  link: {
    cursor: "pointer",
    color: color.link,
    textDecorationLine: {
      default: "none",
      ":hover": { default: null, [media.hover]: "underline" },
    },
  },
  runLink: {
    marginLeft: "auto",
    maxWidth: "100%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    display: { default: null, [media.phone]: "inline-flex" },
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    alignItems: { default: null, [media.phone]: "center" },
  },
  retrigger: { marginBlock: `-${space.s4}`, flexShrink: 0 },
  noShrink: { flexShrink: 0 },
  searchField: { minWidth: 0, flex: 1 },
  triggerIcon: {
    pointerEvents: "none",
    position: "relative",
    display: "flex",
    width: controlHeight.xs,
    height: controlHeight.xs,
    flexShrink: 0,
    alignSelf: "flex-start",
    alignItems: "center",
    justifyContent: "center",
    color: color.faint,
  },
  graph: { display: "flex", alignItems: "flex-end", gap: space.s8 },
  graphSpaced: { marginTop: space.s8 },
  templates: {
    minHeight: 0,
    overflowY: "auto",
    overscrollBehavior: "contain",
    maxHeight: {
      default: null,
      [media.phone]: "none",
      [media.desktop]: automationsScale.templatesMax,
    },
  },
  mcpList: { maxHeight: automationsScale.mcpListMax, overflowY: "auto" },
  automationsRow: {
    position: "relative",
    display: "flex",
    minHeight: 0,
    minWidth: 0,
    flex: 1,
  },
  automationsStack: {
    display: "flex",
    flexDirection: "column",
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderColor: color.line,
  },
  automationsTitle: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.itemTitle,
    lineHeight: leading.box20,
    fontWeight: weight.strong,
  },
  automationsMeta: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  automationsStack2: {
    display: "flex",
    minHeight: 0,
    minWidth: 0,
    flex: "auto",
    flexDirection: "column",
    borderLeftStyle: {
      default: "solid",
      [pageMedia.paneNarrow]: "solid",
    },
    borderLeftWidth: {
      default: stroke.hairline,
      [pageMedia.paneNarrow]: 0,
    },
    borderColor: color.line,
    backgroundColor: color.panel,
  },
  automationsRow2: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s10,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderColor: color.divider,
    paddingInline: space.s16,
    paddingBlock: space.s12,
    flexWrap: {
      default: null,
      [media.phone]: "wrap",
    },
  },
  automationsTitle2: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.strong,
    flex: {
      default: null,
      [media.phone]: 1,
    },
  },
  automationsRow3: {
    marginLeft: {
      default: "auto",
      [media.phone]: 0,
    },
    display: "flex",
    flexShrink: 0,
    gap: space.s6,
    width: {
      default: null,
      [media.phone]: "100%",
    },
  },
  automationsStack3: {
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
    gap: space.s14,
    overflowY: "auto",
    paddingInline: space.s20,
    paddingTop: space.s16,
    paddingBottom: space.s40,
  },
  automationsRow4: {
    display: "flex",
    alignItems: "center",
    gap: space.s10,
  },
  automationsMuted: {
    fontSize: text.label,
    color: color.dim,
  },
  automationsMuted2: {
    marginLeft: "auto",
    flexShrink: 0,
    fontSize: text.label,
    color: color.faint,
  },
  automationsChip: {
    borderRadius: radius.control,
    backgroundColor: color.page,
    paddingInline: space.s14,
    paddingBlock: space.s12,
    fontSize: text.label,
    lineHeight: leading.relaxed,
    whiteSpace: "pre-wrap",
    color: color.dim,
    ["cornerShape"]: corner.squircle,
  },
  automationsGrid: {
    display: "grid",
    gridTemplateColumns: "max-content 1fr",
    alignItems: "baseline",
    columnGap: space.s20,
    rowGap: space.s8,
    fontSize: text.label,
  },
  automationsMuted3: {
    minWidth: 0,
    color: color.dim,
  },
  automationsMuted4: {
    color: color.dim,
  },
  automationsMuted5: {
    color: color.faint,
  },
  automationsMuted6: {
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  automationsTone: {
    color: color.green,
  },
  automationsTone2: {
    color: color.red,
  },
  automationsMuted7: {
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
  detailKeyMuted: {
    fontSize: text.label,
    lineHeight: leading.relaxed,
    whiteSpace: "nowrap",
    color: color.faint,
  },
  triggerGraphGlyph: {
    flexShrink: 0,
  },
  triggerGraphMeta: {
    paddingBottom: geometry.hairline,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.none,
    color: color.faint,
  },
  runLedgerStack: {
    marginTop: space.s10,
    display: "flex",
    flexDirection: "column",
    gap: space.s4,
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderColor: color.line,
    paddingTop: space.s8,
  },
  runLedgerRow: {
    display: "flex",
    minWidth: 0,
    alignItems: "baseline",
    gap: space.s8,
    fontSize: text.label,
    color: color.dim,
    flexWrap: {
      default: null,
      [media.phone]: "wrap",
    },
  },
  runLedgerTone: {
    flexShrink: 0,
    color: color.yellow,
  },
  runLedgerTone2: {
    flexShrink: 0,
    color: color.green,
  },
  runLedgerTone3: {
    flexShrink: 0,
    color: color.red,
  },
  runLedgerText: {
    flexShrink: 0,
  },
  runLedgerMuted: {
    flexShrink: 0,
    color: color.faint,
  },
  runLedgerTone4: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: color.red,
  },
  webhookUrlRow: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
  },
  webhookUrlMeta: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  chooserRowRow: {
    display: "flex",
    width: controlHeight.xs,
    height: controlHeight.xs,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    color: color.faint,
  },
  chooserRowStack: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    flexDirection: "column",
    gap: space.s2,
  },
  chooserRowTitle: {
    fontSize: text.itemTitle,
    lineHeight: leading.box20,
    fontWeight: weight.strong,
    color: color.fg,
  },
  chooserRowMuted: {
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.body,
    color: color.faint,
  },
  chooserRowMeta: {
    marginTop: space.s2,
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  typeChooserStack: {
    display: "flex",
    flexDirection: "column",
    gap: space.s8,
  },
  typeChooserRow: {
    display: "flex",
    justifyContent: "flex-end",
  },
  typeChooserBox: {
    marginInline: `-${space.s10}`,
  },
  typeChooserStack2: {
    marginInline: `-${space.s10}`,
    display: "flex",
    minHeight: 0,
    flexDirection: "column",
  },
  mcpPickerStack: {
    display: "flex",
    flexDirection: "column",
    gap: space.s6,
  },
  mcpPickerRow: {
    display: "flex",
    alignItems: "baseline",
    gap: space.s8,
  },
  mcpPickerText: {
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  mcpPickerMuted: {
    fontSize: text.label,
    color: color.dim,
  },
  mcpPickerLink: {
    marginLeft: "auto",
    flexShrink: 0,
    fontSize: text.label,
    color: color.dim,
    textDecorationLine: "underline",
  },
  mcpPickerChip: {
    overflow: "hidden",
    borderRadius: radius.control,
    backgroundColor: color.page,
    ["cornerShape"]: corner.squircle,
  },
  mcpPickerRow2: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderColor: color.divider,
    paddingInline: space.s12,
    paddingBlock: space.s4,
  },
  mcpPickerMeta: {
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  mcpPickerLabel: {
    display: "flex",
    cursor: "pointer",
    alignItems: "center",
    gap: space.s10,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderColor: color.line,
    paddingInline: space.s12,
    paddingBlock: space.s8,
    fontSize: text.label,
    backgroundColor: {
      default: null,
      ":hover": {
        default: null,
        [media.hover]: color.hover,
      },
    },
  },
  mcpPickerText2: {
    color: color.fg,
  },
  mcpPickerMeta2: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  mcpPickerLabel2: {
    display: "flex",
    cursor: "pointer",
    alignItems: "center",
    gap: space.s10,
    paddingInline: space.s12,
    paddingBlock: space.s6,
    fontSize: text.label,
    backgroundColor: {
      default: null,
      ":hover": {
        default: null,
        [media.hover]: color.hover,
      },
    },
  },
  mcpPickerMeta3: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.yellow,
  },
  mcpPickerMuted2: {
    paddingInline: space.s12,
    paddingBlock: space.s8,
    fontSize: text.label,
    color: color.faint,
  },
  automationFormRow: {
    display: "flex",
    gap: space.s12,
  },
  automationFormMuted: {
    marginTop: space.s4,
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.snug,
    color: color.faint,
  },
  automationFormStack: {
    display: "flex",
    flexDirection: "column",
    gap: space.s6,
  },
  automationFormText: {
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  automationFormMuted2: {
    marginLeft: space.s8,
    fontSize: text.label,
    color: color.dim,
  },
  automationFormStack2: {
    display: "flex",
    flexDirection: "column",
    gap: space.s10,
    borderRadius: radius.control,
    backgroundColor: color.page,
    paddingInline: space.s12,
    paddingBlock: space.s10,
    ["cornerShape"]: corner.squircle,
  },
  automationFormMuted3: {
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
  automationFormLabel: {
    display: "flex",
    minHeight: controlHeight.xl,
    alignItems: "center",
    gap: space.s10,
    fontSize: text.label,
    color: color.dim,
  },
  automationFormMuted4: {
    marginLeft: space.s6,
    color: color.faint,
  },
});
