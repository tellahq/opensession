import { AgentName } from "./AgentIdentity";
import { repoLabel } from "../lib/repo-label";
import { BASE_PATH } from "../lib/base";
import React, { useCallback, useEffect, useState } from "react";
import {
  fetchSecurity,
  startScanApi,
  deleteScanApi,
  createScanProfileApi,
  updateScanProfileApi,
  deleteScanProfileApi,
  fetchAutomations,
  relativeTime,
  type SecurityScan,
  type ScanProfile,
} from "../lib/api";
import { getCurrentUser } from "./UserPicker";
import { AGENT_NAME, docTitle, DEFAULT_DOC_TITLE } from "../lib/brand";
import { Segmented, SegmentedOption } from "../ui/segmented";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { MENU_ICON, Menu, MenuLabel } from "../ui/menu";
import { StatusDot } from "../ui/status";
import {
  LIBRARY_PAGE,
  LIBRARY_PAGE_PANEL,
  LIBRARY_PAGE_PANEL_STYLE,
  LIBRARY_PAGE_SCROLL,
} from "../lib/library-classes";
import { Page } from "../ui/page";
import { Modal } from "../ui/modal";
import { CheckStatusIcon } from "./CheckStatusIcon";
import { IconDotsHorizontal, IconPencil, IconPlus, IconTrash } from "./icons";
import { SOURCE_CHIP } from "../lib/source-chip-classes";
import { errorMessage } from "../lib/error-message";
import { Field, Input, Textarea } from "../ui/input";
import { OptionSelect } from "../ui/select";
import {
  SettingCard,
  SettingRow,
  SettingRowControl,
  SettingRowDescription,
  SettingRowText,
  SettingRowTitle,
  SettingsGroupLabel,
  SettingsHeader,
  SettingsPanel,
  StatusChip,
} from "../ui/settings";
import { EmptyState, InlineAlert, LoadingState } from "../ui/state";
import * as stylex from "@stylexjs/stylex";
import { SELECTABLE } from "../ui/dialog-styles";
import { sx } from "../ui/sx";
import { cn } from "../ui/cn";
import { security } from "../lib/integrations.stylex";
import {
  color,
  controlHeight,
  leading,
  media,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";

/* Security is a tool surface hosted inside Settings, so it reads as one of its
   pages: the settings reading column, a SettingsHeader on top, and each group
   of rows on a SettingCard plate. Its two forms are real dialogs (ui/modal)
   rather than hand-rolled overlays, which is what gets them a focus trap. */

const styles = stylex.create({
  /** A link inside a row: the session an entry points at, the page that
   *  owns it. */
  link: {
    cursor: "pointer",
    color: color.link,
    textDecorationLine: {
      default: "none",
      ":hover": { default: null, [media.hover]: "underline" },
    },
  },
  linkEnd: { marginLeft: "auto", flexShrink: 0 },
  /** Paragraph leading in a dialog's textarea. Stated per width: a media
   *  rule outranks the field's own leading, which would otherwise win the
   *  tie. */
  textarea: {
    lineHeight: {
      default: leading.body,
      [media.phone]: leading.body,
      [media.desktop]: leading.body,
    },
  },
  runGlyph: {
    display: "flex",
    width: controlHeight.xs,
    height: controlHeight.xs,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  /** CheckStatusIcon draws a 16px glyph; the run list reads it at 14. */
  runGlyphInk: { display: "flex", scale: security.runGlyphScale },
  ok: { color: color.green },
  failed: { color: color.red },
  top: { alignSelf: "flex-start" },
  header: {
    flexDirection: { default: null, [media.phone]: "column" },
    alignItems: { default: null, [media.phone]: "flex-start" },
    gap: { default: null, [media.phone]: space.s12 },
  },
  tabs: { marginBottom: space.s16, paddingInline: space.s20 },
  alert: { marginBottom: space.s12 },
  /** Top-aligned. Stated per width: a media rule outranks the settings
   *  row's own centring, which would otherwise tie with it. */
  rowTop: {
    alignItems: {
      default: "flex-start",
      [media.phone]: "flex-start",
      [media.desktop]: "flex-start",
    },
  },
  clamp: {
    overflow: "hidden",
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 2,
  },
  meta: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  mt4: { marginTop: space.s4 },
  mt8: { marginTop: space.s8 },
  /** The first group label sits flush. Stated per width: a media rule
   *  outranks the label's own top margin, which would otherwise win. */
  flushTop: {
    marginTop: { default: 0, [media.phone]: 0, [media.desktop]: 0 },
  },
  controls: { display: "flex", alignItems: "center", gap: space.s12 },
  /** The ⋯ is a 44px box on a phone: pull the pair up so the status reads
   *  on the title's line. */
  scanControls: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    marginBlock: { default: null, [media.phone]: `calc(-1 * ${space.s12})` },
  },
  titleLine: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s8,
  },
  runs: {
    marginTop: space.s8,
    display: "flex",
    flexDirection: "column",
    gap: space.s4,
  },
  run: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
    fontSize: text.label,
    color: color.dim,
  },
  runRepo: { flexShrink: 0, color: color.fg },
  runError: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: color.red,
  },
  form: { display: "flex", flexDirection: "column", gap: space.s14 },
  hint: {
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
  interactive: {
    display: "flex",
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space.s10,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.dim,
  },
  interactiveOn: { cursor: "pointer" },
  interactiveOff: { opacity: security.unavailableOpacity },
  checkbox: { marginTop: space.s2 },
  interactiveHint: {
    marginTop: space.s2,
    display: "block",
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
});

interface Props {
  onOpenSession: (sessionId: string) => void;
  /** Shown as a page of the app (the new layout's Library) rather than a
   *  section of Settings: a `Page` heads it, with its button there. */
  asPage?: boolean;
}

interface RecurringScan {
  id: string;
  name: string;
  schedule: string;
  enabled: boolean;
  lastRunAt?: string;
  lastRunStatus?: string;
  lastRunSessionId?: string;
}

type Tab = "scans" | "profiles";

/** A scan's state as the settings row reads it: a dot and a word. */
function scanStatus(status: SecurityScan["status"]) {
  if (status === "running") return { label: "Running", dot: "var(--yellow)" };
  if (status === "done") return { label: "Done", dot: "var(--green)" };
  if (status === "interactive")
    return { label: "Interactive", dot: "var(--accent)" };
  return { label: "Error", dot: "var(--red)" };
}

/** The ✓/✗ a finished run carries, in the app's shared check glyph. */
function RunGlyph({ ok, title }: { ok: boolean; title?: string }) {
  return (
    <span
      {...stylex.props(styles.runGlyph, ok ? styles.ok : styles.failed)}
      title={title}
    >
      <span {...stylex.props(styles.runGlyphInk)}>
        <CheckStatusIcon kind={ok ? "success" : "failure"} />
      </span>
    </span>
  );
}

export function Security({ onOpenSession, asPage = false }: Props) {
  const [scans, setScans] = useState<SecurityScan[]>([]);
  const [profiles, setProfiles] = useState<ScanProfile[]>([]);
  const [repos, setRepos] = useState<Array<{ id: string }>>([]);
  const [recurring, setRecurring] = useState<RecurringScan[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("scans");
  const [showNewScan, setShowNewScan] = useState(false);
  const [editProfile, setEditProfile] = useState<ScanProfile | "new" | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await fetchSecurity();
      setScans(data.scans);
      setProfiles(data.profiles);
      setRepos(data.repos);
    } catch (error) {
      setError(errorMessage(error, "Failed to load security scans"));
    }
    setLoading(false);
    try {
      const automations = await fetchAutomations();
      setRecurring(
        automations.filter((automation) =>
          /deepsec|security scan/i.test(automation.name),
        ),
      );
    } catch (error) {
      setError(errorMessage(error, "Failed to load recurring scans"));
    }
  }, []);

  useEffect(() => {
    document.title = docTitle("Security");
    load();
    const id = setInterval(load, 10000);
    return () => {
      clearInterval(id);
      document.title = DEFAULT_DOC_TITLE;
    };
  }, [load]);

  async function handleDeleteScan(s: SecurityScan) {
    if (!confirm("Remove this scan record? Its sessions are left as-is."))
      return;
    try {
      await deleteScanApi(s.id);
      void load();
    } catch (error) {
      setError(errorMessage(error, "Failed to remove scan"));
    }
  }

  async function handleDeleteProfile(p: ScanProfile) {
    if (!confirm(`Delete profile "${p.name}"?`)) return;
    try {
      await deleteScanProfileApi(p.id);
      void load();
    } catch (error) {
      setError(errorMessage(error, "Failed to delete profile"));
    }
  }

  const primary =
    tab === "profiles" ? (
      <Button
        variant="primary"
        icon={<IconPlus size={20} />}
        onClick={() => setEditProfile("new")}
      >
        New profile
      </Button>
    ) : (
      <Button
        variant="primary"
        icon={<IconPlus size={20} />}
        onClick={() => setShowNewScan(true)}
      >
        New scan
      </Button>
    );
  const views = (
    <Segmented
      label="Security view"
      size={asPage ? "sm" : undefined}
      value={tab}
      onValueChange={(next) =>
        setTab(next === "profiles" ? "profiles" : "scans")
      }
    >
      <SegmentedOption value="scans">Scans {scans.length}</SegmentedOption>
      <SegmentedOption value="profiles">
        Profiles {profiles.length}
      </SegmentedOption>
    </Segmented>
  );
  const body = (
    <div className={asPage ? LIBRARY_PAGE_SCROLL : LIBRARY_PAGE}>
      <SettingsPanel
        className={cn(
          stylex.props(styles.top).className,
          asPage && LIBRARY_PAGE_PANEL,
        )}
        style={asPage ? LIBRARY_PAGE_PANEL_STYLE : undefined}
      >
        {!asPage && (
          <SettingsHeader
            title="Security"
            description="deepsec scans across your repos. Every confirmed finding lands as its own PR."
            className={stylex.props(styles.header).className}
            actions={primary}
          />
        )}

        {/* The tab bar takes the card's own inset, so it sits over the rows it
            switches rather than over the page. As a page it sits in the
            header row instead. */}
        {!asPage && <div {...stylex.props(styles.tabs)}>{views}</div>}

        {error && (
          <InlineAlert
            className={stylex.props(styles.alert).className}
            onDismiss={() => setError(null)}
          >
            {error}
          </InlineAlert>
        )}

        {loading ? (
          <LoadingState>Loading…</LoadingState>
        ) : tab === "profiles" ? (
          <SettingCard>
            {profiles.length === 0 ? (
              <EmptyState placement="row" title="No scan profiles yet">
                A profile tells a scan how to read your code: what to
                prioritize, what is intentionally public, and where the severity
                bar sits.
              </EmptyState>
            ) : (
              profiles.map((p) => (
                <SettingRow
                  key={p.id}
                  className={stylex.props(styles.rowTop).className}
                >
                  <SettingRowText>
                    <SettingRowTitle>{p.name}</SettingRowTitle>
                    <SettingRowDescription
                      className={stylex.props(styles.clamp).className}
                    >
                      {p.prompt}
                    </SettingRowDescription>
                    <div {...stylex.props(styles.meta, styles.mt4)}>
                      by {p.createdBy}
                    </div>
                  </SettingRowText>
                  <SettingRowControl>
                    <Menu.Root>
                      <Menu.Trigger
                        render={
                          <Button
                            variant="quiet"
                            size="sm"
                            icon={<IconDotsHorizontal size={20} />}
                            aria-label={`Manage ${p.name}`}
                          />
                        }
                      />
                      <Menu.Popup align="end" sideOffset={4}>
                        <Menu.Item onClick={() => setEditProfile(p)}>
                          <IconPencil size={20} className={MENU_ICON} />
                          <MenuLabel>Edit profile</MenuLabel>
                        </Menu.Item>
                        <Menu.Item
                          onClick={() => handleDeleteProfile(p)}
                          tone="danger"
                        >
                          <IconTrash size={20} />
                          <MenuLabel>Delete profile</MenuLabel>
                        </Menu.Item>
                      </Menu.Popup>
                    </Menu.Root>
                  </SettingRowControl>
                </SettingRow>
              ))
            )}
          </SettingCard>
        ) : (
          <>
            {recurring.length > 0 && (
              <>
                <SettingsGroupLabel
                  className={stylex.props(styles.flushTop).className}
                >
                  Recurring
                </SettingsGroupLabel>
                <SettingCard>
                  {recurring.map((r) => (
                    <SettingRow key={r.id}>
                      <SettingRowText>
                        <SettingRowTitle>{r.name}</SettingRowTitle>
                        <SettingRowDescription>
                          {r.schedule}
                          {r.lastRunAt
                            ? ` · last run ${relativeTime(r.lastRunAt)}`
                            : ""}
                        </SettingRowDescription>
                      </SettingRowText>
                      <SettingRowControl
                        className={stylex.props(styles.controls).className}
                      >
                        {r.lastRunStatus === "ok" ||
                        r.lastRunStatus === "error" ? (
                          <RunGlyph
                            ok={r.lastRunStatus === "ok"}
                            title={
                              r.lastRunStatus === "ok"
                                ? "Last run ok"
                                : "Last run failed"
                            }
                          />
                        ) : null}
                        <StatusChip
                          label={r.enabled ? "On" : "Off"}
                          dot={r.enabled ? "var(--green)" : "var(--text-faint)"}
                        />
                        <a
                          {...stylex.props(styles.link)}
                          href={`${BASE_PATH}/automations`}
                        >
                          Manage
                        </a>
                      </SettingRowControl>
                    </SettingRow>
                  ))}
                </SettingCard>
                <SettingsGroupLabel>Scans</SettingsGroupLabel>
              </>
            )}

            <SettingCard>
              {scans.length === 0 ? (
                <EmptyState placement="row" title="No scans yet">
                  Start a scan to search for findings across your repositories.
                </EmptyState>
              ) : (
                scans.map((s) => (
                  <SettingRow
                    key={s.id}
                    className={stylex.props(styles.rowTop).className}
                  >
                    <SettingRowText>
                      <div {...stylex.props(styles.titleLine)}>
                        <SettingRowTitle>
                          {s.interactive ? "Interactive scan" : "Scan"} ·{" "}
                          {s.repos.map(repoLabel).join(", ")}
                        </SettingRowTitle>
                        {s.profileName && (
                          <span className={SOURCE_CHIP} title="Scan profile">
                            {s.profileName}
                          </span>
                        )}
                      </div>

                      {s.instructions && (
                        <SettingRowDescription
                          className={stylex.props(styles.clamp).className}
                        >
                          {s.instructions}
                        </SettingRowDescription>
                      )}

                      <div {...stylex.props(styles.runs)}>
                        {s.sessions.map((ref) => (
                          <div
                            key={ref.repo + ref.sessionId}
                            {...stylex.props(styles.run)}
                          >
                            {ref.status === "running" ? (
                              <StatusDot state="running" title="Running" />
                            ) : (
                              <RunGlyph
                                ok={ref.status === "ok"}
                                title={ref.error}
                              />
                            )}
                            <span {...stylex.props(styles.runRepo)}>
                              {repoLabel(ref.repo)}
                            </span>
                            {ref.error && (
                              <span
                                {...stylex.props(styles.runError)}
                                title={ref.error}
                              >
                                {ref.error}
                              </span>
                            )}
                            {ref.sessionId && (
                              <a
                                {...stylex.props(styles.link, styles.linkEnd)}
                                href={`${BASE_PATH}/session/${ref.sessionId}`}
                                onClick={(e) => {
                                  e.preventDefault();
                                  onOpenSession(ref.sessionId);
                                }}
                              >
                                <AgentName sessionId={ref.sessionId} />
                              </a>
                            )}
                          </div>
                        ))}
                      </div>

                      <div {...stylex.props(styles.meta, styles.mt8)}>
                        started {relativeTime(s.createdAt)}
                        {s.finishedAt &&
                          ` · finished ${relativeTime(s.finishedAt)}`}
                        {` · by ${s.createdBy}`}
                      </div>
                    </SettingRowText>
                    <SettingRowControl
                      className={stylex.props(styles.scanControls).className}
                    >
                      <StatusChip {...scanStatus(s.status)} />
                      <Menu.Root>
                        <Menu.Trigger
                          render={
                            <Button
                              variant="quiet"
                              size="sm"
                              icon={<IconDotsHorizontal size={20} />}
                              aria-label="Manage scan"
                            />
                          }
                        />
                        <Menu.Popup align="end" sideOffset={4}>
                          <Menu.Item
                            onClick={() => handleDeleteScan(s)}
                            tone="danger"
                          >
                            <IconTrash size={20} />
                            <MenuLabel>Remove scan</MenuLabel>
                          </Menu.Item>
                        </Menu.Popup>
                      </Menu.Root>
                    </SettingRowControl>
                  </SettingRow>
                ))
              )}
            </SettingCard>
          </>
        )}

        <NewScanModal
          open={showNewScan}
          repos={repos.map((r) => r.id)}
          profiles={profiles}
          onOpenChange={setShowNewScan}
          onStarted={(sessionId) => {
            setShowNewScan(false);
            load();
            if (sessionId) onOpenSession(sessionId);
          }}
        />

        <ProfileModal
          open={!!editProfile}
          initial={editProfile && editProfile !== "new" ? editProfile : null}
          onOpenChange={(next) => {
            if (!next) setEditProfile(null);
          }}
          onSaved={() => {
            setEditProfile(null);
            load();
          }}
        />
      </SettingsPanel>
    </div>
  );
  if (!asPage) return body;
  return (
    <Page title="Security" controls={views} action={primary} scroll={false}>
      {body}
    </Page>
  );
}

// ── New scan dialog ──────────────────────────────────────────

function NewScanModal({
  open,
  repos,
  profiles,
  onOpenChange,
  onStarted,
}: {
  open: boolean;
  repos: string[];
  profiles: ScanProfile[];
  onOpenChange: (open: boolean) => void;
  onStarted: (sessionId?: string) => void;
}) {
  const [scope, setScope] = useState<"single" | "all">("single");
  const [repo, setRepo] = useState("");
  const [profileId, setProfileId] = useState("");
  const [instructions, setInstructions] = useState("");
  const [recurrence, setRecurrence] = useState<"none" | "daily" | "weekly">(
    "none",
  );
  const [interactive, setInteractive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Open with the caret in the first field rather than on the close button,
  // which is where Base UI puts it by default.
  const repoRef = React.useRef<HTMLButtonElement>(null);

  const singleRepo = scope === "single" && !!repo;
  const canRecur = singleRepo && !interactive;
  const canInteractive = singleRepo && recurrence === "none";

  const firstRepo = repos[0] || "";
  // The dialog stays mounted, so each opening starts from a clean draft.
  useEffect(() => {
    if (!open) return;
    setScope("single");
    setRepo(firstRepo);
    setProfileId("");
    setInstructions("");
    setRecurrence("none");
    setInteractive(false);
    setStarting(false);
    setError(null);
  }, [open, firstRepo]);

  async function handleStart() {
    setStarting(true);
    setError(null);
    try {
      const res = await startScanApi({
        repos: scope === "all" ? "all" : [repo],
        profileId: profileId || undefined,
        instructions: instructions.trim() || undefined,
        interactive: canInteractive && interactive,
        recurrence: canRecur ? recurrence : "none",
        createdBy: getCurrentUser(),
      });
      onStarted(res.sessionId);
    } catch (error) {
      setError(errorMessage(error, "Failed to start scan"));
      setStarting(false);
    }
  }

  return (
    <Modal.Root
      open={open}
      onOpenChange={(next) => {
        if (!starting) onOpenChange(next);
      }}
    >
      <Modal.Content width="xl" initialFocus={repoRef}>
        <Modal.Header
          title="New scan"
          description="Start a search for findings across your repositories."
        />

        <div {...stylex.props(styles.form)}>
          {/* self-start: the track hugs its two options. A flex column stretches
              its children, and a stretched segmented control is a full-width
              well with a knob sitting in one corner of it. */}
          <Segmented
            xstyle={styles.top}
            label="Scan scope"
            value={scope}
            onValueChange={(next) => {
              if (next === "all") {
                setScope("all");
                setInteractive(false);
                setRecurrence("none");
                return;
              }
              setScope("single");
            }}
          >
            <SegmentedOption value="single">Single repo</SegmentedOption>
            <SegmentedOption value="all">All repos</SegmentedOption>
          </Segmented>

          {scope === "single" && (
            <Field label="Repository">
              <OptionSelect
                triggerRef={repoRef}
                label="Repository"
                value={repo}
                options={repos.map((r) => ({ value: r, label: repoLabel(r) }))}
                onChange={setRepo}
              />
            </Field>
          )}

          <Field label="Scan profile">
            <OptionSelect
              label="Scan profile"
              value={profileId}
              options={[
                { value: "", label: "None · default threat model" },
                ...profiles.map((p) => ({ value: p.id, label: p.name })),
              ]}
              onChange={setProfileId}
            />
            {profiles.length === 0 && (
              <span {...sx(styles.hint, SELECTABLE)}>
                No profiles yet. A profile tells a scan how to read your code.
              </span>
            )}
          </Field>

          <Field label="Instructions for this scan (optional)">
            <Textarea
              xstyle={styles.textarea}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              rows={3}
              placeholder="Focus or constrain the scan. e.g. “only the upload pipeline and its S3 handling”, “report only, no fix PRs”…"
            />
          </Field>

          <Field label="Repeats">
            <OptionSelect<"none" | "daily" | "weekly">
              label="Repeats"
              value={canRecur ? recurrence : "none"}
              options={[
                { value: "none", label: "Does not repeat" },
                { value: "daily", label: "Daily" },
                { value: "weekly", label: "Weekly" },
              ]}
              onChange={setRecurrence}
              disabled={!canRecur}
            />
            {!singleRepo && (
              <span {...sx(styles.hint, SELECTABLE)}>
                Recurring and interactive scans take one repository at a time.
              </span>
            )}
          </Field>

          <label
            {...stylex.props(
              styles.interactive,
              canInteractive ? styles.interactiveOn : styles.interactiveOff,
            )}
          >
            <Checkbox
              xstyle={styles.checkbox}
              checked={canInteractive && interactive}
              disabled={!canInteractive}
              onCheckedChange={setInteractive}
            />
            <span>
              Interactive mode
              <span {...stylex.props(styles.interactiveHint)}>
                Instead of scanning end to end, {AGENT_NAME} shapes the threat
                model with you in a session first.
              </span>
            </span>
          </label>

          {error && <InlineAlert>{error}</InlineAlert>}
        </div>

        <Modal.Footer>
          <Button
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={starting}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={handleStart}
            disabled={starting || (scope === "single" && !repo)}
          >
            {starting
              ? "Starting…"
              : recurrence !== "none" && canRecur
                ? "Create recurring scan"
                : interactive && canInteractive
                  ? "Start interactive session"
                  : "Start scan"}
          </Button>
        </Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
}

// ── Profile dialog ───────────────────────────────────────────

function ProfileModal({
  open,
  initial,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  initial: ScanProfile | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameRef = React.useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setName(initial?.name || "");
    setPrompt(initial?.prompt || "");
    setSaving(false);
    setError(null);
  }, [open, initial]);

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      if (initial) await updateScanProfileApi(initial.id, { name, prompt });
      else
        await createScanProfileApi({
          name,
          prompt,
          createdBy: getCurrentUser(),
        });
      onSaved();
    } catch (error) {
      setError(errorMessage(error, "Failed to save profile"));
      setSaving(false);
    }
  }

  return (
    <Modal.Root
      open={open}
      onOpenChange={(next) => {
        if (!saving) onOpenChange(next);
      }}
    >
      <Modal.Content width="xl" initialFocus={nameRef}>
        <Modal.Header
          title={initial ? `Edit "${initial.name}"` : "New scan profile"}
          description="A profile tells every scan that uses it how to read your code."
        />

        <div {...stylex.props(styles.form)}>
          <Field label="Name">
            <Input
              ref={nameRef}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Payments-focused, strict"
            />
          </Field>

          <Field label="Threat model">
            <Textarea
              xstyle={styles.textarea}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={8}
              placeholder={
                "What to prioritize (auth, payments, uploads…), what's intentionally public, known accepted risks / false positives to skip, severity bar, PR-per-finding vs report-only…"
              }
            />
          </Field>

          {error && <InlineAlert>{error}</InlineAlert>}
        </div>

        <Modal.Footer>
          <Button
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={handleSave}
            disabled={saving || !name.trim() || !prompt.trim()}
          >
            {saving ? "Saving…" : initial ? "Save changes" : "Create profile"}
          </Button>
        </Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
}
