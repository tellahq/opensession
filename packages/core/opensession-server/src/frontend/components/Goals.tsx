import * as stylex from "@stylexjs/stylex";
import { automationsScale, pageMedia } from "../lib/pages.stylex";
import {
  color,
  controlHeight,
  corner,
  font,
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
import { repoLabel } from "../lib/repo-label";
import { BASE_PATH } from "../lib/base";
import React, { useEffect, useEffectEvent, useState } from "react";
import {
  fetchGoals,
  fetchGoal,
  createGoalApi,
  updateGoalApi,
  deleteGoalApi,
  runGoalApi,
  resumeGoalApi,
  pauseGoalApi,
  fetchModels,
  fetchRepos,
  cachedRepos,
  relativeTime,
  type Goal,
  type GoalStatus,
  type ModelOption,
  type RepoInfo,
} from "../lib/api";
import { getCurrentUser } from "./UserPicker";
import { docTitle, DEFAULT_DOC_TITLE } from "../lib/brand";
import { Button } from "../ui/button";
import { CheckStatusIcon } from "./CheckStatusIcon";
import { IconChevronLeft, IconPlus, IconTarget, IconX } from "./icons";
import { Field, FieldGrid, Input, Textarea } from "../ui/input";
import { OptionSelect } from "../ui/select";
import {
  SettingCard,
  SettingsForm,
  SettingsFormActions,
  SettingsFormTitle,
  SettingsHeader,
  SettingsPanel,
} from "../ui/settings";
import { EmptyState, InlineAlert, ListSkeleton } from "../ui/state";
import { Dot, type DotTone, WorkingPill } from "../ui/status";
import { ListRow } from "../ui/list-row";
import { Badge, type BadgeProps } from "../ui/badge";
import {
  LIBRARY_PAGE,
  libraryPanel,
  LIBRARY_PAGE_SCROLL,
} from "../lib/library-classes";
import { Page } from "../ui/page";
import { errorMessage } from "../lib/error-message";

/* Goals is a tool surface hosted inside Settings, so it reads as one of its
   pages: the settings reading column, a SettingsHeader on top, the rows on a
   SettingCard plate, and the form in the settings form shapes. What it keeps
   of its own is the master/detail split — selecting a goal opens a drawer and
   the list steps back to a rail (see Automations.tsx, same shape). */

/** The two rules that reach in from the form to its fields: 16px on phones, so
    iOS doesn't zoom a focused field, and paragraph leading in a textarea. */

interface Props {
  onOpenSession: (sessionId: string) => void;
  /** Selected goal id (or name) — from the route. */
  selectedId?: string;
  /** Change the selection ("" closes the detail drawer). Routed by App. */
  onSelect: (id: string) => void;
  /** Shown as a page of the app (the new layout's Library) rather than a
   *  section of Settings: a `Page` heads it, with its button there. */
  asPage?: boolean;
}

const STATUS_TONE: Record<GoalStatus, DotTone> = {
  active: "green",
  paused: "yellow",
  done: "blue",
  failed: "red",
};
const STATUS_BADGE = {
  active: "success",
  paused: "warning",
  done: "info",
  failed: "danger",
} as const satisfies Record<GoalStatus, BadgeProps["tone"]>;

export function Goals({
  onOpenSession,
  selectedId,
  onSelect,
  asPage = false,
}: Props) {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [defaultModel, setDefaultModel] = useState("");
  const [modelLoadError, setModelLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchModels()
      .then((m) => setDefaultModel(m.default))
      .catch((cause: unknown) =>
        setModelLoadError(errorMessage(cause, "Could not load models")),
      );
  }, []);

  const load = async () => {
    try {
      setGoals(await fetchGoals());
    } catch (cause: unknown) {
      setError(errorMessage(cause, "Could not load goals"));
    }
    setLoading(false);
  };
  const loadForEffect = useEffectEvent(() => load());

  useEffect(() => {
    document.title = docTitle("Goals");
    void loadForEffect();
    const id = setInterval(() => void loadForEffect(), 10000);
    return () => {
      clearInterval(id);
      document.title = DEFAULT_DOC_TITLE;
    };
  }, []);

  // The routed selection — matched by id, or by name for deep-links.
  const sel = selectedId
    ? goals.find((g) => g.id === selectedId || g.name === selectedId) || null
    : null;

  // Leaving the selection also leaves edit mode.
  useEffect(() => setEditMode(false), [sel?.id]);

  // Escape backs out one layer: inline edit → read view → closed.
  const hasSelection = !!sel;
  useEffect(() => {
    if (!hasSelection) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      )
        return;
      if (editMode) setEditMode(false);
      else onSelect("");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hasSelection, editMode, onSelect]);

  async function act<Result>(
    action: () => Promise<Result>,
    refreshDelay = 400,
  ) {
    try {
      await action();
      setTimeout(load, refreshDelay);
    } catch (cause: unknown) {
      setError(errorMessage(cause, "Could not update goal"));
    }
  }

  async function handleDelete(g: Goal) {
    if (
      !confirm(
        `Delete goal "${g.name}" and its ledger? The session it created is left as-is.`,
      )
    )
      return;
    if (sel?.id === g.id) onSelect("");
    await act(() => deleteGoalApi(g.id), 100);
  }

  // On the page the rows are the list; in the Settings sheet and beside an
  // open goal they sit on a card.
  const Rows = asPage && !sel ? "div" : SettingCard;

  const primary = (
    <Button
      variant="primary"
      icon={<IconPlus size={20} />}
      onClick={() => setShowForm(true)}
    >
      New goal
    </Button>
  );
  const body = (
    <div {...stylex.props(styles.goalsRow)}>
      {/* Drawer open: the list compresses to a narrow rail, and on phones it
        steps aside entirely — Back returns to it. */}
      <div
        className={
          sel
            ? stylex.props(styles.rail).className
            : asPage
              ? LIBRARY_PAGE_SCROLL
              : LIBRARY_PAGE
        }
      >
        <SettingsPanel xstyle={[styles.panel, asPage && !sel && libraryPanel]}>
          {!asPage && (
            <SettingsHeader
              title={
                sel ? (
                  <span {...stylex.props(styles.railTitle)}>Goals</span>
                ) : (
                  "Goals"
                )
              }
              description={
                sel
                  ? undefined
                  : "Long-running missions that pace themselves, keep a ledger, and stop when done."
              }
              // The rail's compact header is keyed on its own attribute, so
              // it outranks the header's resting values rather than tying them.
              data-rail={sel ? "" : undefined}
              className={stylex.props(styles.header).className}
              actions={primary}
            />
          )}

          {error && (
            <InlineAlert xstyle={styles.alert} onDismiss={() => setError(null)}>
              {error}
            </InlineAlert>
          )}
          {modelLoadError && (
            <InlineAlert
              xstyle={styles.alert}
              onDismiss={() => setModelLoadError(null)}
            >
              {modelLoadError}
            </InlineAlert>
          )}

          {showForm && (
            <GoalForm
              initial={null}
              onClose={() => setShowForm(false)}
              onSaved={() => {
                setShowForm(false);
                load();
              }}
            />
          )}

          {loading ? (
            <Rows>
              <ListSkeleton
                variant="rows"
                placement={asPage && !sel ? "page" : undefined}
                rows={3}
                label="Loading goals"
              />
            </Rows>
          ) : goals.length === 0 && !showForm ? (
            <EmptyState
              placement="page"
              icon={<IconTarget size={22} />}
              title="No goals yet"
            >
              A goal pursues one mission over days or weeks. It wakes itself,
              reads its ledger, ships work via PRs, measures, and iterates until
              the objective is met.
            </EmptyState>
          ) : (
            <Rows>
              {goals.map((g) => {
                const running = g.isRunning || g.lastRunStatus === "running";
                return (
                  <ListRow
                    key={g.id}
                    variant={asPage && !sel ? "page" : "plain"}
                    align="center"
                    // A row of the card: square, its padding the card's.
                    xstyle={
                      asPage && !sel
                        ? undefined
                        : [styles.goalRow, sel && styles.goalRowRail]
                    }
                    aria-current={sel?.id === g.id || undefined}
                    onClick={() => onSelect(g.id)}
                  >
                    <Dot
                      tone={STATUS_TONE[g.status]}
                      title={g.pauseReason || g.doneReason || g.status}
                    />
                    <span
                      {...stylex.props(
                        styles.goalRowText,
                        g.status !== "active" && styles.off,
                      )}
                    >
                      <span
                        {...stylex.props(styles.goalsTitle)}
                        data-setting-title
                      >
                        {g.name}
                      </span>
                      <span {...stylex.props(styles.goalsMuted)}>
                        {g.status}
                        {g.phase ? ` · ${g.phase}` : ""}
                        {` · wake #${g.wakeCount}${g.maxWakes ? ` / ${g.maxWakes}` : ""}`}
                      </span>
                    </span>
                    {/* Only the next wake: the status itself is already the first
                    word of the line on the left, and saying it twice made a
                    paused goal read as two different facts. It comes before the
                    last run's glyph, so every row ends on the list's edge. */}
                    {!sel && g.status === "active" && g.nextWakeAt && (
                      <span {...stylex.props(styles.nextWake)}>
                        next {formatNext(g.nextWakeAt)}
                      </span>
                    )}
                    {running ? (
                      <WorkingPill />
                    ) : g.lastRunStatus === "ok" ||
                      g.lastRunStatus === "error" ? (
                      <span
                        {...stylex.props(
                          styles.lastRun,
                          g.lastRunStatus === "ok"
                            ? styles.lastRunOk
                            : styles.lastRunError,
                          // History, not state: it quiets with the rest of a
                          // goal that is not running, so a paused goal does
                          // not read as a success.
                          g.status !== "active" && styles.off,
                        )}
                        title={
                          g.lastRunStatus === "ok"
                            ? `Last wake ok${g.lastRunAt ? ` · ${relativeTime(g.lastRunAt)}` : ""}`
                            : g.lastRunError || "Last wake failed"
                        }
                      >
                        {/* The 16px status glyph drawn at 14. */}
                        <span {...stylex.props(styles.lastRunGlyph)}>
                          <CheckStatusIcon
                            kind={
                              g.lastRunStatus === "ok" ? "success" : "failure"
                            }
                          />
                        </span>
                      </span>
                    ) : null}
                  </ListRow>
                );
              })}
            </Rows>
          )}
        </SettingsPanel>
      </div>

      {sel && (
        <aside {...stylex.props(styles.goalsStack)}>
          <div {...stylex.props(styles.goalsRow2)}>
            {/* Phones get Back instead of Close: there the drawer is the page.
                On a phone the actions take their own row, so the name is not
                cut to a couple of letters beside them. */}
            <span {...stylex.props(styles.narrowOnly)}>
              <Button
                variant="ghost"
                xstyle={styles.drawerBack}
                icon={<IconChevronLeft size={20} />}
                onClick={() => onSelect("")}
                title="Back to goals"
                aria-label="Back to goals"
              />
            </span>
            <span {...stylex.props(styles.goalsTitle2)}>
              {editMode ? `Edit ${sel.name}` : sel.name}
            </span>
            {!editMode && (
              <div {...stylex.props(styles.goalsRow3)}>
                {sel.status === "active" && (
                  <Button
                    size="sm"
                    variant="soft"
                    onClick={() => act(() => runGoalApi(sel.id))}
                    disabled={sel.isRunning}
                  >
                    Wake now
                  </Button>
                )}
                {sel.status === "active" ? (
                  <Button
                    size="sm"
                    variant="soft"
                    onClick={() => act(() => pauseGoalApi(sel.id))}
                  >
                    Pause
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="soft"
                    onClick={() => act(() => resumeGoalApi(sel.id))}
                  >
                    Resume
                  </Button>
                )}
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
          <div {...stylex.props(styles.goalsStack2)}>
            {editMode ? (
              <GoalForm
                key={sel.id}
                inline
                initial={sel}
                onClose={() => setEditMode(false)}
                onSaved={() => {
                  setEditMode(false);
                  load();
                }}
              />
            ) : (
              <>
                <div {...stylex.props(styles.goalsRow4)}>
                  <Badge tone={STATUS_BADGE[sel.status]}>{sel.status}</Badge>
                  {(sel.isRunning || sel.lastRunStatus === "running") && (
                    <WorkingPill />
                  )}
                  {sel.status === "active" && sel.nextWakeAt && (
                    <span
                      {...stylex.props(styles.goalsMuted2)}
                      title={sel.nextWakeAt}
                    >
                      next wake {formatNext(sel.nextWakeAt)}
                    </span>
                  )}
                </div>
                {sel.status === "paused" && sel.pauseReason && (
                  <div {...stylex.props(styles.goalsMuted3)}>
                    Paused: {sel.pauseReason}
                  </div>
                )}
                {(sel.status === "done" || sel.status === "failed") &&
                  sel.doneReason && (
                    <div {...stylex.props(styles.goalsMuted3)}>
                      {sel.status === "done" ? "Done" : "Failed"}:{" "}
                      {sel.doneReason}
                    </div>
                  )}

                <div>
                  <div {...stylex.props(styles.sectionLabel)}>Mission</div>
                  <div {...stylex.props(styles.goalsChip)}>{sel.mission}</div>
                </div>

                <div>
                  <div {...stylex.props(styles.sectionLabel)}>
                    Configuration
                  </div>
                  <div {...stylex.props(styles.goalsGrid)}>
                    <DetailKey>Mode</DetailKey>
                    <span {...stylex.props(styles.goalsMuted4)}>
                      {sel.mode === "ask"
                        ? "Ask · read-only research and measurement"
                        : `Code · persistent worktree${sel.repo ? ` in ${repoLabel(sel.repo)}` : ""}, can open PRs`}
                    </span>

                    {sel.phase && (
                      <>
                        <DetailKey>Phase</DetailKey>
                        <span {...stylex.props(styles.goalsMuted5)}>
                          {sel.phase}
                        </span>
                      </>
                    )}

                    <DetailKey>Model</DetailKey>
                    <span {...stylex.props(styles.goalsMuted4)}>
                      {sel.model || `${defaultModel || "default"} (default)`}
                      {sel.fallbackModel && sel.fallbackModel !== "none" && (
                        <span
                          {...stylex.props(styles.goalsMuted6)}
                          title="Used only when every account for the primary model has hit its usage limit"
                        >
                          {" "}
                          · falls back to {sel.fallbackModel}
                        </span>
                      )}
                    </span>

                    <DetailKey>Cadence</DetailKey>
                    <span {...stylex.props(styles.goalsMuted4)}>
                      at least {sel.minWakeMinutes}m between wakes
                      {sel.maxWakes ? ` · capped at ${sel.maxWakes} wakes` : ""}
                    </span>

                    <DetailKey>MCPs</DetailKey>
                    <span {...stylex.props(styles.goalsMuted5)}>
                      {sel.mcpServers?.length
                        ? sel.mcpServers.join(", ")
                        : "all connectors"}
                    </span>

                    {sel.bksSessionId && (
                      <>
                        <DetailKey>Session</DetailKey>
                        <span {...stylex.props(styles.goalsText)}>
                          <a
                            {...stylex.props(styles.link)}
                            onClick={(e) => {
                              e.preventDefault();
                              onOpenSession(sel.bksSessionId!);
                            }}
                            href={`${BASE_PATH}/session/${sel.bksSessionId}`}
                          >
                            <AgentName sessionId={sel.bksSessionId} />
                          </a>
                        </span>
                      </>
                    )}

                    <DetailKey>Created</DetailKey>
                    <span {...stylex.props(styles.goalsMuted4)}>
                      by {sel.createdBy}
                    </span>
                  </div>
                </div>

                <div>
                  <div {...stylex.props(styles.sectionLabel)}>Activity</div>
                  <div {...stylex.props(styles.goalsMuted7)}>
                    wake #{sel.wakeCount}
                    {sel.maxWakes ? ` of ${sel.maxWakes}` : ""}
                    {sel.lastRunAt && (
                      <>
                        {" · last wake "}
                        {relativeTime(sel.lastRunAt)}
                        {sel.lastRunStatus === "ok" && (
                          <span {...stylex.props(styles.goalsTone)}> ✓</span>
                        )}
                        {sel.lastRunStatus === "error" && (
                          <span
                            {...stylex.props(styles.goalsTone2)}
                            title={sel.lastRunError}
                          >
                            {" "}
                            ✗
                          </span>
                        )}
                      </>
                    )}
                  </div>
                  <GoalLedger id={sel.id} />
                </div>
              </>
            )}
          </div>
        </aside>
      )}
    </div>
  );
  if (!asPage) return body;
  return (
    <Page
      title="Goals"
      width={sel ? "full" : "column"}
      scroll={false}
      action={primary}
    >
      {body}
    </Page>
  );
}

/** Left column of the drawer's Configuration grid. */
function DetailKey({ children }: { children: React.ReactNode }) {
  return <span {...stylex.props(styles.detailKeyMuted)}>{children}</span>;
}

/** Lazily fetch + show a goal's full mission + ledger. */
function GoalLedger({ id }: { id: string }) {
  const [ledger, setLedger] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    fetchGoal(id)
      .then((g) => {
        if (alive) setLedger(g.ledger || "(ledger is empty)");
      })
      .catch((cause: unknown) => {
        if (alive)
          setLedger(`(${errorMessage(cause, "Failed to load ledger")})`);
      });
    return () => {
      alive = false;
    };
  }, [id]);
  return (
    <pre
      style={{
        whiteSpace: "pre-wrap",
        wordBreak: "break-word",
        maxHeight: 360,
        overflow: "auto",
        margin: 0,
        padding: "10px 12px",
        background: "var(--bg-raised)",
        color: "var(--text)",
        border: "1px solid var(--border)",
        borderRadius: 8,
        fontFamily: "var(--mono)",
        fontSize: 13,
        lineHeight: 1.5,
      }}
    >
      {ledger === null ? "Loading ledger…" : ledger}
    </pre>
  );
}

function formatNext(iso: string): string {
  const diff = new Date(iso).getTime() - Date.now();
  if (diff < 60_000) return "in <1m";
  if (diff < 3_600_000) return `in ${Math.round(diff / 60_000)}m`;
  if (diff < 86_400_000) return `in ${Math.round(diff / 3_600_000)}h`;
  return `in ${Math.round(diff / 86_400_000)}d`;
}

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

function GoalForm({
  initial,
  inline,
  onClose,
  onSaved,
}: {
  initial: Goal | null;
  /** Hosted in the detail drawer: drop the card chrome + redundant title. */
  inline?: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(initial?.name || "");
  const [mission, setMission] = useState(initial?.mission || "");
  const [mode, setMode] = useState<"ask" | "code">(initial?.mode || "ask");
  const [repo, setRepo] = useState(initial?.repo || "");
  // Seeded from the repos this browser saw last (lib/repo-cache), so the repo
  // picker opens on the real list rather than empty; the fetch below corrects it.
  const [repos, setRepos] = useState<RepoInfo[]>(cachedRepos);
  const [model, setModel] = useState(initial?.model || "");
  const [fallbackModel, setFallbackModel] = useState(
    initial?.fallbackModel || "",
  );
  const [mcpServers, setMcpServers] = useState(
    (initial?.mcpServers || []).join(", "),
  );
  const [minWakeMinutes, setMinWakeMinutes] = useState(
    String(initial?.minWakeMinutes ?? 30),
  );
  const [maxWakes, setMaxWakes] = useState(
    initial?.maxWakes ? String(initial.maxWakes) : "",
  );
  const [models, setModels] = useState<ModelOption[]>([]);
  const [defaultModel, setDefaultModel] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modelLoadError, setModelLoadError] = useState<string | null>(null);
  const [repoLoadError, setRepoLoadError] = useState<string | null>(null);

  useEffect(() => {
    fetchModels()
      .then((catalog) => {
        setModels(catalog.models);
        setDefaultModel(catalog.default);
      })
      .catch((cause: unknown) =>
        setModelLoadError(errorMessage(cause, "Could not load models")),
      );
    fetchRepos()
      .then((repoItems) => {
        if (repoItems.length) setRepos(repoItems);
        setRepo(
          (current) =>
            current ||
            repoItems.find((item) => item.default)?.id ||
            repoItems[0]?.id ||
            "",
        );
      })
      .catch((cause: unknown) =>
        setRepoLoadError(errorMessage(cause, "Could not load repositories")),
      );
  }, []);

  async function handleSave() {
    setSaving(true);
    setError(null);
    const servers = mcpServers
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const payload = {
      name,
      mission,
      mode,
      repo: repo.trim() || undefined,
      model: model || undefined,
      fallbackModel: fallbackModel || undefined,
      mcpServers: servers.length ? servers : undefined,
      minWakeMinutes: Number(minWakeMinutes) || undefined,
      maxWakes: maxWakes.trim() ? Number(maxWakes) : undefined,
    };
    try {
      if (initial) {
        await updateGoalApi(initial.id, payload);
      } else {
        await createGoalApi({ ...payload, createdBy: getCurrentUser() });
      }
      onSaved();
    } catch (cause: unknown) {
      setError(errorMessage(cause, "Could not save goal"));
      setSaving(false);
    }
  }

  const fields = (
    <>
      <Field label="Name">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Rank #1: screen recording software"
        />
      </Field>

      <Field label="Mission">
        <Textarea
          value={mission}
          onChange={(e) => setMission(e.target.value)}
          rows={12}
          xstyle={styles.brief}
          placeholder="The full mission brief: objective, strategy, operating loop, hard rules. It's restated to the agent every wake."
        />
      </Field>

      <FieldGrid>
        <Field label="Mode">
          <OptionSelect<"ask" | "code">
            label="Mode"
            value={mode}
            options={[
              {
                value: "ask",
                label: "Ask · read-only research and measurement",
              },
              {
                value: "code",
                label: "Code · persistent worktree, can open PRs",
              },
            ]}
            onChange={setMode}
          />
        </Field>

        <Field label="Repository">
          <OptionSelect
            label="Repository"
            value={repo}
            options={repos.map((item) => ({
              value: item.id,
              label: item.label || repoLabel(item.id),
            }))}
            onChange={setRepo}
          />
        </Field>

        <Field label="Model">
          <OptionSelect
            label="Model"
            value={model}
            options={[
              {
                value: "",
                label: `Default${defaultModel ? ` · ${defaultModel}` : ""}`,
              },
              ...models.map((m) => ({
                value: m.id,
                label: m.label + accountPoolSuffix(m),
              })),
            ]}
            onChange={setModel}
          />
        </Field>

        <Field
          label="Fallback model"
          title="Used only when every account for the primary model has hit its usage limit"
        >
          <OptionSelect
            label="Fallback model"
            value={fallbackModel}
            options={[
              { value: "", label: "None · fail instead" },
              ...models.map((m) => ({
                value: m.id,
                label: m.label + accountPoolSuffix(m),
              })),
            ]}
            onChange={setFallbackModel}
          />
        </Field>
      </FieldGrid>

      <Field
        label="MCP servers"
        title="Comma-separated. Blank means every connector."
      >
        <Input
          value={mcpServers}
          onChange={(e) => setMcpServers(e.target.value)}
          placeholder="ahrefs, slack"
          xstyle={styles.mono}
        />
      </Field>

      <FieldGrid>
        <Field
          label="Minutes between wakes"
          title="The goal never wakes sooner than this."
        >
          <Input
            type="number"
            value={minWakeMinutes}
            onChange={(e) => setMinWakeMinutes(e.target.value)}
            placeholder="30"
          />
        </Field>

        <Field label="Max wakes" title="Safety cap. Blank means no limit.">
          <Input
            type="number"
            value={maxWakes}
            onChange={(e) => setMaxWakes(e.target.value)}
            placeholder="–"
          />
        </Field>
      </FieldGrid>

      {error && <InlineAlert>{error}</InlineAlert>}
      {modelLoadError && (
        <InlineAlert onDismiss={() => setModelLoadError(null)}>
          {modelLoadError}
        </InlineAlert>
      )}
      {repoLoadError && (
        <InlineAlert onDismiss={() => setRepoLoadError(null)}>
          {repoLoadError}
        </InlineAlert>
      )}

      <SettingsFormActions>
        <Button variant="ghost" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button
          variant="primary"
          onClick={handleSave}
          disabled={saving || !name.trim() || !mission.trim()}
        >
          {saving ? "Saving…" : initial ? "Save changes" : "Create goal"}
        </Button>
      </SettingsFormActions>
    </>
  );

  // In the drawer the panel is already the surface, so the form drops the
  // plate and the title the drawer's own header carries.
  if (inline) return <div {...stylex.props(styles.formInline)}>{fields}</div>;

  return (
    <SettingsForm>
      {/* Flush: the form's gap is the space under its title. */}
      <SettingsFormTitle xstyle={styles.formTitle}>
        {initial ? `Edit "${initial.name}"` : "New goal"}
      </SettingsFormTitle>
      {fields}
    </SettingsForm>
  );
}

const styles = stylex.create({
  // The list compressed to a rail beside the open goal.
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
  alert: { marginBottom: space.s12 },
  // A row of the card: square, its padding the card's.
  goalRow: {
    gap: space.s12,
    borderRadius: 0,
    paddingInline: space.s20,
    paddingBlock: space.s14,
  },

  goalRowRail: {
    gap: space.s10,
    paddingInline: space.s12,
    paddingBlock: space.s10,
  },
  goalRowText: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    flexDirection: "column",
  },
  off: { opacity: automationsScale.offOpacity },
  lastRun: {
    display: "flex",
    width: controlHeight.xs,
    height: controlHeight.xs,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  lastRunOk: { color: color.green },
  lastRunError: { color: color.red },
  lastRunGlyph: { display: "flex", scale: automationsScale.statusGlyphScale },
  nextWake: {
    display: { default: null, [media.phone]: "none" },
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  narrowOnly: {
    display: { default: "none", [pageMedia.paneNarrow]: "contents" },
  },
  wideOnly: {
    display: { default: "contents", [pageMedia.paneNarrow]: "none" },
  },
  drawerBack: { marginInline: `-${space.s8}`, flexShrink: 0 },
  drawerClose: { marginBlock: `-${space.s4}` },
  sectionLabel: {
    marginBottom: space.s6,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.faint,
  },
  link: {
    cursor: "pointer",
    color: color.link,
    textDecorationLine: {
      default: "none",
      ":hover": { default: null, [media.hover]: "underline" },
    },
  },
  mono: { fontFamily: font.mono },
  // A mission brief keeps paragraph leading.
  brief: { lineHeight: leading.body },
  formInline: { display: "flex", flexDirection: "column", gap: space.s14 },
  formTitle: { marginBottom: space.s0 },
  goalsRow: {
    position: "relative",
    display: "flex",
    minHeight: 0,
    minWidth: 0,
    flex: 1,
  },
  goalsTitle: {
    // A title: its surface's line (Settings sets titles to 1.1).
    lineHeight: leading.heading,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    color: color.fg,
  },
  goalsMuted: {
    marginTop: space.s2,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  goalsStack: {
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
  goalsRow2: {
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
  goalsTitle2: {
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
  goalsRow3: {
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
  goalsStack2: {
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
  goalsRow4: {
    display: "flex",
    alignItems: "center",
    gap: space.s10,
  },
  goalsMuted2: {
    marginLeft: "auto",
    flexShrink: 0,
    fontSize: text.label,
    color: color.faint,
  },
  goalsMuted3: {
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.snug,
    color: color.dim,
  },
  goalsChip: {
    borderRadius: radius.control,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.line,
    backgroundColor: color.page,
    paddingInline: space.s14,
    paddingBlock: space.s12,
    fontSize: text.label,
    lineHeight: leading.relaxed,
    whiteSpace: "pre-wrap",
    color: color.dim,
    ["cornerShape"]: corner.squircle,
  },
  goalsGrid: {
    display: "grid",
    gridTemplateColumns: "max-content 1fr",
    alignItems: "baseline",
    columnGap: space.s20,
    rowGap: space.s8,
    fontSize: text.label,
  },
  goalsMuted4: {
    color: color.dim,
  },
  goalsMuted5: {
    minWidth: 0,
    color: color.dim,
  },
  goalsMuted6: {
    color: color.faint,
  },
  goalsText: {
    minWidth: 0,
  },
  goalsMuted7: {
    marginBottom: space.s8,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  goalsTone: {
    color: color.green,
  },
  goalsTone2: {
    color: color.red,
  },
  detailKeyMuted: {
    fontSize: text.label,
    lineHeight: leading.relaxed,
    whiteSpace: "nowrap",
    color: color.faint,
  },
});
