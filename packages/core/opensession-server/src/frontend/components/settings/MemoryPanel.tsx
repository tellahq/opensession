import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { BASE_PATH } from "../../lib/base";
import { relativeTime, type MemoryScopeDto } from "../../lib/api";
import { errorMessage } from "../../lib/error-message";
import type { MarkTone } from "../../lib/mark-tile";
import { GlyphTile } from "../GlyphTile";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";
import { useConfirm } from "../../ui/confirm";
import { Field, Input, Select, Textarea } from "../../ui/input";
import { Modal } from "../../ui/modal";
import { OptionSelect } from "../../ui/select";
import {
  SettingCard,
  SettingCardSkeleton,
  SettingGroup,
  SettingLinkRow,
  SettingRowDescription,
  SettingRowTitle,
  SettingsAsPage,
  SettingsBackSlot,
  SettingsHeader,
  SettingsPanel,
} from "../../ui/settings";
import { EmptyState, InlineAlert } from "../../ui/state";
import { toast } from "../../ui/toast";
import { Tooltip } from "../../ui/tooltip";
import {
  IconBranches,
  IconArchive,
  IconCheck,
  IconChevronLeft,
  IconGlobe,
  IconHash,
  IconPencil,
  IconPin,
  IconPeople,
  IconPlus,
  IconRestore,
  IconSearch,
  IconTrash,
  IconX,
} from "../icons";
import { getCurrentUser } from "../UserPicker";
import { MemoryRepoPage, MemoryReposCard } from "./MemoryRepoPage";
import {
  addStructuredMemory,
  fetchMemoryPage,
  fetchMemoryScopes,
  memoryCreatedAt,
  memoryNeedsReview,
  memorySourceLabel,
  memoryState,
  memorySummary,
  mergeMemoryRecords,
  mutateMemoryRecord,
  permanentlyDeleteMemory,
  readMemoryRecord,
  updateMemoryRecord,
  type MemoryRecordDto,
  type MemoryRecordKind,
  type MemoryScopeSummaryDto,
  type MemoryScopeV2Dto,
  type MemoryState,
  type MemoryV2Stats,
} from "../../lib/memory-v2";
import * as stylex from "@stylexjs/stylex";
import { a11y } from "../../ui/visually-hidden";
import {
  color,
  controlHeight,
  font,
  geometry,
  layer,
  leading,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import {
  clearSelectionMarker,
  settingsMedia,
  settingsSize,
} from "../../lib/settings.stylex";

// Settings maintenance for structured repo, user, workspace, and Slack channel
// memory. The server keeps provenance and controls what is pinned or retrieved.

type MemoryKind = MemoryScopeDto["scope"]["kind"];

type MemoryCategory = {
  kind: MemoryKind;
  title: string;
  pageTitle: string;
  description: string;
  targetLabel: string;
  icon: typeof IconGlobe;
  tone: MarkTone;
};

const MEMORY_CATEGORIES: MemoryCategory[] = [
  {
    kind: "team",
    title: "Organization",
    pageTitle: "Organization memories",
    description: "Shared with everyone, and in public Slack channels.",
    targetLabel: "Organization",
    icon: IconGlobe,
    tone: "indigo",
  },
  {
    kind: "repo",
    title: "Repositories",
    pageTitle: "Repository memories",
    description: "Used when a session works in that repository.",
    targetLabel: "Repository",
    icon: IconBranches,
    tone: "sky",
  },
  {
    kind: "user",
    title: "People",
    pageTitle: "Personal memories",
    description: "Each person's own, including their Slack DMs.",
    targetLabel: "Person",
    icon: IconPeople,
    tone: "green",
  },
  {
    kind: "channel",
    title: "Slack channels",
    pageTitle: "Slack channel memories",
    description: "Used within a specific Slack channel.",
    targetLabel: "Slack channel",
    icon: IconHash,
    tone: "orange",
  },
];

function CategoryIcon({ category }: { category: MemoryCategory }) {
  const Icon = category.icon;
  return <GlyphTile tone={category.tone} size={40} glyph={<Icon />} />;
}

function memoryCount(scopes: MemoryScopeSummaryDto[]): number {
  return scopes.reduce((total, scoped) => total + scoped.count, 0);
}

function CategoryCard({
  category,
  scopes,
  onOpen,
}: {
  category: MemoryCategory;
  scopes: MemoryScopeSummaryDto[];
  onOpen: () => void;
}) {
  const count = memoryCount(scopes);
  return (
    <div>
      <SettingLinkRow
        leading={<CategoryIcon category={category} />}
        trailing={
          <span {...stylex.props(styles.scopeLabel)}>
            {count} {count === 1 ? "memory" : "memories"}
          </span>
        }
        onClick={onOpen}
      >
        <SettingRowTitle>{category.title}</SettingRowTitle>
        <SettingRowDescription>{category.description}</SettingRowDescription>
      </SettingLinkRow>
    </div>
  );
}

type MemoryTableRow = {
  scoped: MemoryScopeV2Dto;
  entry: MemoryRecordDto;
};

const PAGE_SIZE = 20;

const MEMORY_KIND_OPTIONS = [
  { value: "preference", label: "Preference" },
  { value: "constraint", label: "Constraint" },
  { value: "decision", label: "Decision" },
  { value: "gotcha", label: "Gotcha" },
  { value: "reference", label: "Reference" },
  { value: "status", label: "Status" },
] satisfies Array<{ value: MemoryRecordKind; label: string }>;

function memoryRecordKind(value: string): MemoryRecordKind {
  return memoryKindOption(value)?.value ?? "decision";
}

function memoryKindOption(value: string) {
  return MEMORY_KIND_OPTIONS.find((option) => option.value === value);
}

function memoryKindLabel(kind: MemoryRecordKind): string {
  return memoryKindOption(kind)?.label ?? kind;
}

function entryKind(entry: MemoryRecordDto): MemoryRecordKind | "legacy" {
  return entry.kind || "legacy";
}

function statusTone(state: ReturnType<typeof memoryState>) {
  if (state === "active") return "success" as const;
  if (state === "expired") return "warning" as const;
  return "neutral" as const;
}

const STATE_LABELS: Record<MemoryState, string> = {
  active: "Active",
  archived: "Archived",
  expired: "Expired",
  superseded: "Superseded",
};

function MemoryRow({
  row,
  showScope,
  selected,
  onSelected,
  onChanged,
}: {
  row: MemoryTableRow;
  showScope: boolean;
  selected: boolean;
  onSelected: (selected: boolean) => void;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(memorySummary(row.entry));
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [details, setDetails] = useState(row.entry.details);
  const [canExpand, setCanExpand] = useState(false);
  const [confirm, confirmDialog] = useConfirm();
  const textRef = useRef<HTMLDivElement>(null);
  const editRef = useRef<HTMLTextAreaElement>(null);
  const summary = memorySummary(row.entry);
  const state = memoryState(row.entry);
  const kind = entryKind(row.entry);
  const review = memoryNeedsReview(row.entry);

  useLayoutEffect(() => {
    if (!editing) return;
    const textarea = editRef.current;
    if (!textarea) return;

    const resize = () => {
      textarea.style.height = "auto";
      const borderHeight = textarea.offsetHeight - textarea.clientHeight;
      textarea.style.height = `${textarea.scrollHeight + borderHeight}px`;
    };
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [draft, editing]);

  useLayoutEffect(() => {
    if (expanded || editing) return;
    const text = textRef.current;
    if (!text) return;
    const frame = requestAnimationFrame(() => {
      setCanExpand(text.scrollHeight > text.clientHeight + 1);
    });
    return () => cancelAnimationFrame(frame);
  }, [editing, expanded, summary]);

  async function save() {
    const text = draft.trim();
    if (!text || text === summary) {
      setEditing(false);
      return;
    }
    setBusy(true);
    try {
      await updateMemoryRecord(row.scoped.scope.key, row.entry.id, {
        summary: text,
      });
      setEditing(false);
      onChanged();
    } catch (error) {
      toast(errorMessage(error, "Failed to update memory"), {
        variant: "error",
      });
    }
    setBusy(false);
  }

  async function permanentlyDelete() {
    setBusy(true);
    try {
      await permanentlyDeleteMemory(row.scoped.scope.key, row.entry.id);
      toast("Memory forgotten", { variant: "success" });
      onChanged();
    } catch (error) {
      toast(errorMessage(error, "Failed to delete memory"), {
        variant: "error",
      });
      setBusy(false);
    }
  }

  async function expand() {
    setExpanded(true);
    if (details !== undefined || !row.entry.hasDetails) return;
    try {
      const response = await readMemoryRecord(
        row.scoped.scope.key,
        row.entry.id,
      );
      setDetails(response.entry.details || "");
    } catch (error) {
      toast(errorMessage(error, "Failed to load memory details"), {
        variant: "error",
      });
    }
  }

  async function act(
    action: "pin" | "unpin" | "confirm" | "archive" | "restore",
  ) {
    setBusy(true);
    try {
      await mutateMemoryRecord(row.scoped.scope.key, row.entry.id, action);
      toast(
        action === "pin"
          ? "Memory pinned"
          : action === "unpin"
            ? "Memory unpinned"
            : action === "confirm"
              ? "Memory confirmed"
              : action === "archive"
                ? "Memory archived"
                : "Memory restored",
        { variant: "success" },
      );
      onChanged();
    } catch (error) {
      toast(errorMessage(error, `Failed to ${action} memory`), {
        variant: "error",
      });
    }
    setBusy(false);
  }

  return (
    <>
      <tr {...stylex.props(styles.row)}>
        <td {...stylex.props(styles.selectCell)}>
          <label {...stylex.props(styles.selectHit)}>
            <span {...stylex.props(a11y.visuallyHidden)}>Select {summary}</span>
            <Checkbox
              checked={selected}
              onCheckedChange={(checked) => onSelected(checked === true)}
            />
          </label>
        </td>
        {showScope && (
          <td {...stylex.props(styles.scopeCell)}>{row.scoped.scope.label}</td>
        )}
        <td {...stylex.props(styles.memoryCell)}>
          {editing ? (
            <div>
              <Textarea
                ref={editRef}
                rows={3}
                maxLength={400}
                xstyle={styles.editor}
                value={draft}
                autoFocus
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && (event.metaKey || event.ctrlKey))
                    void save();
                  if (event.key === "Escape") setEditing(false);
                }}
              />
              <div {...stylex.props(styles.editorFoot)}>
                <span {...stylex.props(styles.counter)}>
                  {draft.length}/400
                </span>
                <div {...stylex.props(styles.editorActions)}>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={busy || !draft.trim()}
                    onClick={() => void save()}
                  >
                    Save
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => {
                      setDraft(summary);
                      setEditing(false);
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div {...stylex.props(styles.body)}>
              <div {...stylex.props(styles.badges)}>
                <Badge>
                  {kind === "legacy" ? "Unclassified" : memoryKindLabel(kind)}
                </Badge>
                <Badge
                  tone={row.entry.tier === "pinned" ? "accent" : "neutral"}
                >
                  {row.entry.tier === "pinned" ? "Pinned" : "Retrievable"}
                </Badge>
                <Badge tone={statusTone(state)}>{STATE_LABELS[state]}</Badge>
                {review ? (
                  <Badge tone="warning">Needs review</Badge>
                ) : row.entry.lastConfirmedAt ? (
                  <Badge tone="success">Confirmed</Badge>
                ) : null}
              </div>
              <div
                {...stylex.props(expanded ? styles.body : styles.bodyClamped)}
              >
                <div
                  ref={textRef}
                  {...stylex.props(
                    styles.summary,
                    !expanded && styles.summaryClamped,
                  )}
                >
                  {summary}
                </div>
                {expanded && details && (
                  <div {...stylex.props(styles.details)}>{details}</div>
                )}
                {!expanded && canExpand && (
                  <span aria-hidden="true" {...stylex.props(styles.fade)} />
                )}
              </div>
              <div {...stylex.props(styles.rowFoot)}>
                <div {...stylex.props(styles.rowFootLead)}>
                  {!expanded && (canExpand || row.entry.hasDetails) && (
                    <span {...stylex.props(styles.inline)}>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-expanded="false"
                        xstyle={styles.expandButton}
                        onClick={() => void expand()}
                      >
                        Read all
                      </Button>
                    </span>
                  )}
                  {expanded && (canExpand || row.entry.hasDetails) && (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-expanded="true"
                      xstyle={styles.expandButton}
                      onClick={() => setExpanded(false)}
                    >
                      Show less
                    </Button>
                  )}
                </div>
                <div {...stylex.props(styles.rowActions)}>
                  {review && (
                    <Tooltip label="Confirm memory">
                      <Button
                        size="sm"
                        variant="quiet"
                        aria-label="Confirm memory"
                        icon={<IconCheck size={20} />}
                        disabled={busy}
                        onClick={() => void act("confirm")}
                      />
                    </Tooltip>
                  )}
                  {state === "active" && (
                    <Tooltip
                      label={
                        row.entry.tier === "pinned"
                          ? "Unpin memory"
                          : "Pin memory"
                      }
                    >
                      <Button
                        size="sm"
                        variant="quiet"
                        aria-label={
                          row.entry.tier === "pinned"
                            ? "Unpin memory"
                            : "Pin memory"
                        }
                        icon={<IconPin size={20} />}
                        disabled={busy}
                        onClick={() =>
                          void act(
                            row.entry.tier === "pinned" ? "unpin" : "pin",
                          )
                        }
                      />
                    </Tooltip>
                  )}
                  <Tooltip label="Edit memory">
                    <Button
                      size="sm"
                      variant="quiet"
                      aria-label="Edit memory"
                      icon={<IconPencil size={20} />}
                      disabled={busy}
                      onClick={() => {
                        setDraft(summary);
                        setEditing(true);
                      }}
                    />
                  </Tooltip>
                  <Tooltip
                    label={
                      state === "archived" ? "Restore memory" : "Archive memory"
                    }
                  >
                    <Button
                      size="sm"
                      variant="quiet"
                      aria-label={
                        state === "archived"
                          ? "Restore memory"
                          : "Archive memory"
                      }
                      icon={
                        state === "archived" ? (
                          <IconRestore size={20} />
                        ) : (
                          <IconArchive size={20} />
                        )
                      }
                      disabled={busy}
                      onClick={() =>
                        void act(state === "archived" ? "restore" : "archive")
                      }
                    />
                  </Tooltip>
                  {state === "archived" && (
                    <Tooltip label="Delete memory permanently">
                      <Button
                        size="sm"
                        variant="quiet"
                        aria-label="Delete memory permanently"
                        icon={<IconTrash size={20} />}
                        disabled={busy}
                        onClick={() =>
                          confirm({
                            title: "Delete this memory permanently?",
                            description:
                              "This cannot be restored. Archive memories you may need later.",
                            confirmLabel: "Delete",
                            destructive: true,
                            onConfirm: () => void permanentlyDelete(),
                          })
                        }
                      />
                    </Tooltip>
                  )}
                </div>
              </div>
            </div>
          )}
        </td>
        <td {...stylex.props(styles.savedCell)}>
          <div {...stylex.props(styles.savedBy)}>
            {memorySourceLabel(row.entry)}
          </div>
          <div {...stylex.props(styles.savedLine)}>
            {relativeTime(memoryCreatedAt(row.entry))}
          </div>
          {row.entry.path && (
            <div {...stylex.props(styles.savedPath)} title={row.entry.path}>
              {row.entry.path}
            </div>
          )}
          {row.entry.expiresAt && (
            <div {...stylex.props(styles.savedLine)}>
              Expires {new Date(row.entry.expiresAt).toLocaleDateString()}
            </div>
          )}
        </td>
      </tr>
      {confirmDialog}
    </>
  );
}

function MemoryTable({
  rows,
  selectedIds,
  onSelectedIdsChange,
  onChanged,
}: {
  rows: MemoryTableRow[];
  selectedIds: Set<string>;
  onSelectedIdsChange: (ids: Set<string>) => void;
  onChanged: () => void;
}) {
  const showScope = new Set(rows.map((row) => row.scoped.scope.key)).size > 1;

  if (!rows.length) {
    return (
      <EmptyState placement="card">
        No memories in this category yet.
      </EmptyState>
    );
  }

  return (
    <SettingCard xstyle={styles.tableCard}>
      <div {...stylex.props(styles.tableScroll)}>
        <table {...stylex.props(styles.table)}>
          <thead {...stylex.props(styles.tableHead)}>
            <tr>
              <th {...stylex.props(styles.selectHead)}>
                <span {...stylex.props(a11y.visuallyHidden)}>Select</span>
              </th>
              {showScope && <th {...stylex.props(styles.metaHead)}>Scope</th>}
              <th {...stylex.props(styles.memoryHead)}>Memory</th>
              <th {...stylex.props(styles.metaHead)}>Saved</th>
            </tr>
          </thead>
          <tbody {...stylex.props(styles.tableBody)}>
            {rows.map((row) => (
              <MemoryRow
                key={`${row.scoped.scope.key}:${row.entry.id}`}
                row={row}
                showScope={showScope}
                selected={selectedIds.has(row.entry.id)}
                onSelected={(selected) => {
                  const next = new Set(selectedIds);
                  if (selected) next.add(row.entry.id);
                  else next.delete(row.entry.id);
                  onSelectedIdsChange(next);
                }}
                onChanged={onChanged}
              />
            ))}
          </tbody>
        </table>
      </div>
    </SettingCard>
  );
}

function AddMemoryDialog({
  category,
  scopes,
  selectedScopeKey,
  open,
  onOpenChange,
  onChanged,
}: {
  category: MemoryCategory;
  scopes: MemoryScopeSummaryDto[];
  selectedScopeKey: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
}) {
  const [scopeKey, setScopeKey] = useState(scopes[0]?.scope.key || "");
  const [draft, setDraft] = useState("");
  const [kind, setKind] = useState<MemoryRecordKind>("decision");
  const [expiresAt, setExpiresAt] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setScopeKey(
        scopes.some((scope) => scope.scope.key === selectedScopeKey)
          ? selectedScopeKey
          : scopes[0]?.scope.key || "",
      );
      setDraft("");
      setKind("decision");
      setExpiresAt("");
    }
  }, [open, scopes, selectedScopeKey]);

  async function add() {
    const text = draft.trim();
    if (!scopeKey || !text) return;
    setBusy(true);
    try {
      await addStructuredMemory({
        scopeKey,
        summary: text,
        kind,
        expiresAt:
          kind === "status" ? new Date(expiresAt).toISOString() : undefined,
        by: getCurrentUser() || "settings",
      });
      toast("Memory saved", { variant: "success" });
      onOpenChange(false);
      onChanged();
    } catch (error) {
      toast(errorMessage(error, "Failed to add memory"), { variant: "error" });
    }
    setBusy(false);
  }

  return (
    <Modal.Root open={open} onOpenChange={onOpenChange}>
      <Modal.Content>
        <Modal.Header
          title="Add memory"
          description="One self-contained fact."
        />
        {scopes.length > 1 && (
          <Field label={category.targetLabel}>
            <Select
              value={scopeKey}
              onChange={(event) => setScopeKey(event.target.value)}
            >
              {scopes.map((scoped) => (
                <option key={scoped.scope.key} value={scoped.scope.key}>
                  {scoped.scope.label}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Memory">
          <Textarea
            rows={4}
            maxLength={400}
            value={draft}
            autoFocus
            placeholder="A durable, self-contained fact…"

            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey))
                void add();
            }}
          />
        </Field>
        <div {...stylex.props(styles.stats)}>
          <Field label="Kind">
            <Select
              value={kind}
              onChange={(event) =>
                setKind(memoryRecordKind(event.target.value))
              }
            >
              {MEMORY_KIND_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          {kind === "status" && (
            <Field label="Expires">
              <Input
                type="datetime-local"
                value={expiresAt}
                onChange={(event) => setExpiresAt(event.target.value)}
              />
            </Field>
          )}
        </div>
        <div {...stylex.props(styles.statNote)}>{draft.length}/400</div>
        <Modal.Footer>
          <Modal.Close
            render={
              <Button variant="ghost" disabled={busy}>
                Cancel
              </Button>
            }
          />
          <Button
            variant="primary"
            disabled={
              busy ||
              !scopeKey ||
              !draft.trim() ||
              (kind === "status" && !expiresAt)
            }
            onClick={() => void add()}
          >
            {busy ? "Saving…" : "Save memory"}
          </Button>
        </Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
}

function MergeMemoryDialog({
  scopeKey,
  ids,
  open,
  onOpenChange,
  onChanged,
}: {
  scopeKey: string;
  ids: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
}) {
  const [summary, setSummary] = useState("");
  const [kind, setKind] = useState<MemoryRecordKind>("decision");
  const [expiresAt, setExpiresAt] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSummary("");
    setKind("decision");
    setExpiresAt("");
  }, [open]);

  async function merge() {
    setBusy(true);
    try {
      await mergeMemoryRecords({
        scopeKey,
        ids,
        summary: summary.trim(),
        kind,
        expiresAt:
          kind === "status" ? new Date(expiresAt).toISOString() : undefined,
      });
      toast("Memories merged", { variant: "success" });
      onOpenChange(false);
      onChanged();
    } catch (error) {
      toast(errorMessage(error, "Failed to merge memories"), {
        variant: "error",
      });
    }
    setBusy(false);
  }

  return (
    <Modal.Root open={open} onOpenChange={onOpenChange}>
      <Modal.Content>
        <Modal.Header
          title={`Merge ${ids.length} memories`}
          description="Replace the selected records with one concise fact. The originals stay recoverable."
        />
        <Field label="Summary">
          <Textarea
            rows={4}
            maxLength={400}
            value={summary}
            autoFocus
            onChange={(event) => setSummary(event.target.value)}
          />
        </Field>
        <div {...stylex.props(styles.stats)}>
          <Field label="Kind">
            <Select
              value={kind}
              onChange={(event) =>
                setKind(memoryRecordKind(event.target.value))
              }
            >
              {MEMORY_KIND_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          {kind === "status" && (
            <Field label="Expires">
              <Input
                type="datetime-local"
                value={expiresAt}
                onChange={(event) => setExpiresAt(event.target.value)}
              />
            </Field>
          )}
        </div>
        <div {...stylex.props(styles.statNote)}>{summary.length}/400</div>
        <Modal.Footer>
          <Modal.Close
            render={
              <Button variant="ghost" disabled={busy}>
                Cancel
              </Button>
            }
          />
          <Button
            variant="primary"
            disabled={
              busy || !summary.trim() || (kind === "status" && !expiresAt)
            }
            onClick={() => void merge()}
          >
            {busy ? "Merging…" : "Merge"}
          </Button>
        </Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
}

function CategoryPage({
  category,
  scopes,
  onBack,
  onScopesChanged,
}: {
  category: MemoryCategory;
  scopes: MemoryScopeSummaryDto[];
  onBack: () => void;
  onScopesChanged: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const [scopeKey, setScopeKey] = useState(scopes[0]?.scope.key || "");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<MemoryRecordKind | "">("");
  const [state, setState] = useState<MemoryState | "">("");
  const [review, setReview] = useState<"" | "needs_review" | "confirmed">("");
  const [items, setItems] = useState<MemoryRecordDto[] | null>(null);
  const [cursor, setCursor] = useState<string | undefined>();
  const [cursorHistory, setCursorHistory] = useState<Array<string | undefined>>(
    [],
  );
  const [nextCursor, setNextCursor] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [reloadId, setReloadId] = useState(0);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [merging, setMerging] = useState(false);
  const count = memoryCount(scopes);
  const canAdd = scopes.length > 0;
  const selectedScope =
    scopes.find((scope) => scope.scope.key === scopeKey) || scopes[0];

  useEffect(() => {
    if (!scopeKey) return;
    let cancelled = false;
    const timer = window.setTimeout(
      () => {
        fetchMemoryPage({
          scopeKey,
          q: query,
          kind: kind || undefined,
          state: state || undefined,
          review: review || undefined,
          cursor,
          limit: PAGE_SIZE,
        })
          .then((page) => {
            if (cancelled) return;
            setItems(page.items);
            setNextCursor(page.nextCursor);
            setError(null);
          })
          .catch((fetchError) => {
            if (!cancelled) setError(fetchError.message);
          });
      },
      query ? 180 : 0,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [scopeKey, query, kind, state, review, cursor, reloadId]);

  function resetPage() {
    setCursor(undefined);
    setCursorHistory([]);
    setItems(null);
    setSelectedIds(new Set());
  }

  function changed() {
    setSelectedIds(new Set());
    setReloadId((value) => value + 1);
    onScopesChanged();
  }

  const rows: MemoryTableRow[] = selectedScope
    ? (items || []).map((entry) => ({
        scoped: { scope: selectedScope.scope, entries: items || [] },
        entry,
      }))
    : [];

  // Merge and Add memory: in the Back bar in Settings, at the end of the
  // header row as a Library page.
  const asPage = useContext(SettingsAsPage);
  // The Settings window's corner bar is the way back there; the phone
  // sheet's own back would leave Memory, so the sheet keeps this one.
  const windowBack = useContext(SettingsBackSlot) !== null;
  const barActions = (
    <div {...stylex.props(styles.barActions)}>
      {selectedIds.size >= 2 && (
        <>
          <Button
            variant="ghost"
            className={stylex.props(clearSelectionMarker).className}
            aria-label={`Clear ${selectedIds.size} selected memories`}
            title="Clear selection"
            onClick={() => setSelectedIds(new Set())}
          >
            <span {...stylex.props(styles.clearDesktop)}>
              <span {...stylex.props(styles.clearCount)}>
                {selectedIds.size} selected
              </span>
              <IconX size={20} {...stylex.props(styles.clearGlyph)} />
            </span>
            <span {...stylex.props(styles.clearPhone)}>
              {selectedIds.size} selected
              <IconX size={20} />
            </span>
          </Button>
          <Button variant="soft" onClick={() => setMerging(true)}>
            Merge
          </Button>
        </>
      )}
      <Button
        className={
          selectedIds.size >= 2
            ? stylex.props(styles.hideOnPhone).className
            : undefined
        }
        icon={<IconPlus size={20} />}
        disabled={!canAdd}
        onClick={() => setAdding(true)}
      >
        Add memory
      </Button>
      {selectedIds.size >= 2 && (
        <Button
          className={stylex.props(styles.phoneOnly).className}
          icon={<IconPlus size={20} />}
          aria-label="Add memory"
          title="Add memory"
          disabled={!canAdd}
          onClick={() => setAdding(true)}
        />
      )}
    </div>
  );

  return (
    <SettingsPanel>
      {/* The sheet hides its header's title on a phone; as a page the
          header row is the large title already. */}
      {!asPage && (
        <h2 {...stylex.props(styles.phoneTitle)}>{category.pageTitle}</h2>
      )}
      <SettingsHeader
        title={category.pageTitle}
        description={`${category.description} ${count} ${count === 1 ? "memory" : "memories"}.`}
        pageBack={{
          label: "Memory",
          onClick: onBack,
          current: category.pageTitle,
        }}
        actions={asPage ? barActions : undefined}
        {...stylex.props(styles.header)}
      />
      {!asPage && (
        <div
          {...stylex.props(
            styles.stickyBar,
            windowBack && styles.stickyUnderBack,
          )}
        >
          {!windowBack && (
            <Button
              variant="ghost"
              icon={<IconChevronLeft size={20} />}
              onClick={onBack}
            >
              Back
            </Button>
          )}
          {barActions}
        </div>
      )}
      {canAdd && (
        <SettingCard xstyle={styles.filterCard}>
          <SettingGroup xstyle={styles.filterGroup}>
            <div {...stylex.props(styles.filterRow)}>
              <label {...stylex.props(styles.searchField)}>
                <span {...stylex.props(a11y.visuallyHidden)}>
                  Search memories
                </span>
                <IconSearch size={20} {...stylex.props(styles.searchGlyph)} />
                <Input
                  xstyle={styles.searchInput}
                  type="search"
                  value={query}
                  placeholder="Search memories"
                  onChange={(event) => {
                    setQuery(event.target.value);
                    resetPage();
                  }}
                />
              </label>
              <span {...stylex.props(styles.resultCount)}>
                {selectedScope?.count || 0} total ·{" "}
                {selectedScope?.pinnedCount || 0} pinned ·{" "}
                {selectedScope?.reviewCount || 0} to review
              </span>
            </div>
            <div {...stylex.props(styles.filterSelects)}>
              <OptionSelect
                label={category.targetLabel}
                value={scopeKey}
                options={scopes.map(({ scope }) => ({
                  value: scope.key,
                  label: scope.label,
                }))}
                onChange={(value) => {
                  setScopeKey(value);
                  resetPage();
                }}
              />
              <OptionSelect<MemoryRecordKind | "">
                label="Memory kind"
                value={kind}
                options={[
                  { value: "", label: "All kinds" },
                  ...MEMORY_KIND_OPTIONS,
                ]}
                onChange={(value) => {
                  setKind(value);
                  resetPage();
                }}
              />
              <OptionSelect<MemoryState | "">
                label="Memory state"
                value={state}
                options={[
                  { value: "", label: "Active" },
                  { value: "archived", label: "Archived" },
                  { value: "expired", label: "Expired" },
                  { value: "superseded", label: "Superseded" },
                ]}
                onChange={(value) => {
                  setState(value);
                  resetPage();
                }}
              />
              <OptionSelect<typeof review>
                label="Review state"
                value={review}
                options={[
                  { value: "", label: "All review states" },
                  { value: "needs_review", label: "Needs review" },
                  { value: "confirmed", label: "Confirmed" },
                ]}
                onChange={(value) => {
                  setReview(value);
                  resetPage();
                }}
              />
            </div>
          </SettingGroup>
        </SettingCard>
      )}
      {!canAdd ? (
        <EmptyState placement="card">
          Nothing here yet. It shows up once a memory is saved.
        </EmptyState>
      ) : error ? (
        <InlineAlert onDismiss={() => setError(null)}>{error}</InlineAlert>
      ) : items === null ? (
        <SettingCardSkeleton rows={3} label="Loading memories" />
      ) : (
        <>
          <MemoryTable
            rows={rows}
            selectedIds={selectedIds}
            onSelectedIdsChange={setSelectedIds}
            onChanged={changed}
          />
          {(cursorHistory.length > 0 || nextCursor) && (
            <div {...stylex.props(styles.pager)}>
              <Button
                size="sm"
                variant="ghost"
                disabled={!cursorHistory.length}
                onClick={() => {
                  const history = cursorHistory.slice(0, -1);
                  setCursor(cursorHistory.at(-1));
                  setCursorHistory(history);
                  setItems(null);
                }}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={!nextCursor}
                onClick={() => {
                  setCursorHistory((history) => [...history, cursor]);
                  setCursor(nextCursor);
                  setItems(null);
                }}
              >
                Next
              </Button>
            </div>
          )}
        </>
      )}
      <AddMemoryDialog
        category={category}
        scopes={scopes}
        selectedScopeKey={scopeKey}
        open={adding}
        onOpenChange={setAdding}
        onChanged={changed}
      />
      <MergeMemoryDialog
        scopeKey={scopeKey}
        ids={[...selectedIds]}
        open={merging}
        onOpenChange={setMerging}
        onChanged={changed}
      />
    </SettingsPanel>
  );
}

export function MemoryPanel() {
  const [scopes, setScopes] = useState<MemoryScopeSummaryDto[] | null>(null);
  const [stats, setStats] = useState<MemoryV2Stats | null>(null);
  const [selectedKind, setSelectedKind] = useState<MemoryKind | null>(null);
  const [selectedRepo, setSelectedRepo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function reload() {
    fetchMemoryScopes()
      .then(async (response) => {
        // Configured Slack channels are valid memory scopes even before their
        // first entry creates a store file. Merge them into the UI model so the
        // existing POST /api/memory route can create that first entry without
        // any memory-storage or backend contract change.
        const channels = await fetch(`${BASE_PATH}/api/slack/channels`)
          .then((result) => (result.ok ? result.json() : null))
          .then(
            (body: { channels?: Array<{ id: string; name: string }> } | null) =>
              body?.channels || [],
          )
          .catch(() => []);
        const next = [...response.scopes];
        for (const channel of channels) {
          const key = `channel-${channel.id}`;
          if (!next.some((scoped) => scoped.scope.key === key)) {
            next.push({
              scope: { key, kind: "channel", label: channel.name },
              count: 0,
              pinnedCount: 0,
              reviewCount: 0,
              ambientChars: 0,
            });
          }
        }
        setScopes(next);
        setStats(response.stats || null);
        setError(null);
      })
      .catch((fetchError) => setError(fetchError.message));
  }

  useEffect(reload, []);

  if (!scopes) {
    return (
      <SettingsPanel>
        <SettingsHeader title="Memory" />
        {error ? (
          <InlineAlert>{error}</InlineAlert>
        ) : (
          <div {...stylex.props(styles.reviewList)}>
            {MEMORY_CATEGORIES.map((category) => (
              <SettingCardSkeleton
                key={category.kind}
                rows={1}
                icon={40}
                label={`Loading ${category.pageTitle}`}
              />
            ))}
          </div>
        )}
      </SettingsPanel>
    );
  }

  if (selectedRepo) {
    return (
      <MemoryRepoPage
        repo={selectedRepo}
        onBack={() => setSelectedRepo(null)}
      />
    );
  }

  const selectedCategory = MEMORY_CATEGORIES.find(
    (category) => category.kind === selectedKind,
  );
  if (selectedCategory) {
    return (
      <CategoryPage
        category={selectedCategory}
        scopes={scopes.filter(
          (scoped) => scoped.scope.kind === selectedCategory.kind,
        )}
        onBack={() => setSelectedKind(null)}
        onScopesChanged={reload}
      />
    );
  }

  return (
    <SettingsPanel>
      <SettingsHeader title="Memory" />
      {error && (
        <InlineAlert onDismiss={() => setError(null)}>{error}</InlineAlert>
      )}
      {stats && (
        <SettingCard xstyle={styles.usageCard}>
          <div {...stylex.props(styles.usageRow)}>
            <div>
              <div {...stylex.props(styles.usageTitle)}>Prompt budget</div>
              <div {...stylex.props(styles.usageCopy)}>
                {stats.mode === "legacy"
                  ? "Legacy rollback is active. Current facts are injected without v2 retrieval budgets."
                  : stats.mode === "repo"
                    ? "Kept in git. Each session reads the MEMORY.md files that apply."
                    : "Only pinned, trusted summaries are ambient. Other memories are retrieved when relevant."}
              </div>
            </div>
            <div {...stylex.props(styles.usageNumbers)}>
              <div {...stylex.props(styles.usageValue)}>
                {(stats.ambientUsedBytes || 0).toLocaleString()} /{" "}
                {(stats.ambientBudgetBytes || 0).toLocaleString()} bytes
              </div>
              <div {...stylex.props(styles.usageMeta)}>
                {stats.reviewCount || 0} memories need review
              </div>
            </div>
          </div>
          <div
            {...stylex.props(styles.meter)}
            role="progressbar"
            aria-label="Ambient memory budget"
            aria-valuemin={0}
            aria-valuemax={stats.ambientBudgetBytes || 1}
            aria-valuenow={Math.min(
              stats.ambientUsedBytes || 0,
              stats.ambientBudgetBytes || 1,
            )}
          >
            <div
              {...stylex.props(styles.meterFill)}
              style={{
                width: `${Math.min(100, ((stats.ambientUsedBytes || 0) / Math.max(1, stats.ambientBudgetBytes || 1)) * 100)}%`,
              }}
            />
          </div>
        </SettingCard>
      )}
      {stats?.mode === "repo" && <MemoryReposCard onOpen={setSelectedRepo} />}
      <SettingCard>
        {MEMORY_CATEGORIES.map((category) => (
          <CategoryCard
            key={category.kind}
            category={category}
            scopes={scopes.filter(
              (scoped) => scoped.scope.kind === category.kind,
            )}
            onOpen={() => setSelectedKind(category.kind)}
          />
        ))}
      </SettingCard>
    </SettingsPanel>
  );
}

const styles = stylex.create({
  summary: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.fg,
  },
  summaryClamped: {
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 5,
    overflow: "hidden",
  },
  scopeLabel: {
    flexShrink: 0,
    fontSize: text.label,
    color: color.dim,
  },
  row: {
    borderTopStyle: {
      default: "solid",
      ":first-child": "solid",
    },
    borderTopWidth: {
      default: stroke.hairline,
      ":first-child": 0,
    },
    borderColor: color.line,
    verticalAlign: "top",
    display: {
      default: null,
      [media.phone]: "grid",
    },
    gridTemplateColumns: {
      default: null,
      [media.phone]: "minmax(0,1fr) auto",
    },
    columnGap: {
      default: null,
      [media.phone]: space.s12,
    },
    paddingInline: {
      default: null,
      [media.phone]: space.s16,
    },
    paddingBlock: {
      default: null,
      [media.phone]: space.s12,
    },
  },
  selectCell: {
    width: {
      default: controlHeight.touch,
      [media.phone]: "auto",
    },
    paddingInline: { default: space.s4, [media.phone]: 0 },
    paddingBlock: { default: space.s4, [media.phone]: 0 },
    gridColumnStart: {
      default: null,
      [media.phone]: 2,
    },
    gridRowStart: {
      default: null,
      [media.phone]: 1,
    },
  },
  selectHit: {
    display: "flex",
    width: {
      default: controlHeight.xl,
      [media.phone]: controlHeight.touch,
    },
    height: {
      default: controlHeight.xl,
      [media.phone]: controlHeight.touch,
    },
    cursor: "pointer",
    alignItems: "center",
    justifyContent: "center",
  },
  scopeCell: {
    width: {
      default: settingsSize.memoryMetaColumn,
      [media.phone]: "auto",
    },
    paddingInline: { default: space.s16, [media.phone]: 0 },
    paddingBlock: { default: space.s12, [media.phone]: 0 },
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.dim,
    gridColumnStart: {
      default: null,
      [media.phone]: 1,
    },
    gridRowStart: {
      default: null,
      [media.phone]: 1,
    },
  },
  memoryCell: {
    paddingInline: { default: space.s16, [media.phone]: 0 },
    paddingBlock: { default: space.s12, [media.phone]: 0 },
    gridColumn: {
      default: null,
      [media.phone]: "span 2 / span 2",
    },
    gridRowStart: {
      default: null,
      [media.phone]: 2,
    },
    marginTop: {
      default: null,
      [media.phone]: space.s8,
    },
  },
  editor: {
    minHeight: settingsSize.memoryEditor,
    resize: "none",
    overflow: "hidden",
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
  },
  editorFoot: {
    marginTop: space.s8,
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s8,
  },
  counter: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  editorActions: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
  },
  body: {
    position: "relative",
  },
  badges: {
    marginBottom: space.s8,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s6,
  },
  bodyClamped: {
    position: "relative",
    overflow: "hidden",
  },
  details: {
    marginTop: space.s8,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    overflowWrap: "break-word",
    whiteSpace: "pre-wrap",
    color: color.dim,
  },
  fade: {
    pointerEvents: "none",
    position: "absolute",
    insetInline: 0,
    bottom: 0,
    height: controlHeight.xl,
    backgroundImage:
      "linear-gradient(to bottom,transparent,var(--settings-plate))",
  },
  rowFoot: {
    display: "flex",
    minHeight: controlHeight.lg,
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s8,
    marginTop: {
      default: null,
      [media.phone]: space.s4,
    },
    flexWrap: {
      default: null,
      [media.phone]: "wrap",
    },
  },
  rowFootLead: {
    display: "flex",
    height: controlHeight.lg,
    minWidth: 0,
    alignItems: "center",
  },
  inline: {
    display: "flex",
  },
  expandButton: {
    marginInlineStart: `-${space.s8}`,
  },
  rowActions: {
    marginLeft: "auto",
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "flex-end",
    gap: space.s2,
  },
  savedCell: {
    width: {
      default: settingsSize.memoryMetaColumn,
      [media.phone]: "auto",
    },
    paddingInline: { default: space.s16, [media.phone]: 0 },
    paddingBlock: { default: space.s12, [media.phone]: 0 },
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
    gridColumnStart: {
      default: null,
      [media.phone]: 1,
    },
    gridRowStart: {
      default: null,
      [media.phone]: 3,
    },
    marginTop: {
      default: null,
      [media.phone]: space.s8,
    },
  },
  savedBy: {
    fontWeight: weight.medium,
    color: color.dim,
  },
  savedLine: {
    marginTop: space.s2,
  },
  savedPath: {
    marginTop: space.s2,
    fontFamily: font.mono,
    wordBreak: "break-all",
  },
  tableCard: {
    borderColor: color.line,
  },
  tableScroll: {
    overflowX: "auto",
  },
  table: {
    width: "100%",
    tableLayout: "fixed",
    borderCollapse: "collapse",
    display: {
      default: null,
      [media.phone]: "block",
    },
  },
  tableHead: {
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderColor: color.line,
    textAlign: "left",
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.faint,
    position: {
      default: null,
      [media.phone]: "absolute",
    },
    width: {
      default: null,
      [media.phone]: geometry.hairline,
    },
    height: {
      default: null,
      [media.phone]: geometry.hairline,
    },
    padding: {
      default: null,
      [media.phone]: 0,
    },
    margin: {
      default: null,
      [media.phone]: `-${geometry.hairline}`,
    },
    overflow: {
      default: null,
      [media.phone]: "hidden",
    },
    clipPath: {
      default: null,
      [media.phone]: "inset(50%)",
    },
    whiteSpace: {
      default: null,
      [media.phone]: "nowrap",
    },
    borderWidth: {
      default: null,
      [media.phone]: 0,
    },
  },
  selectHead: {
    width: controlHeight.touch,
    paddingInline: space.s12,
    paddingBlock: space.s10,
  },
  metaHead: {
    width: settingsSize.memoryMetaColumn,
    paddingInline: space.s16,
    paddingBlock: space.s10,
  },
  memoryHead: {
    paddingInline: space.s16,
    paddingBlock: space.s10,
  },
  tableBody: {
    display: {
      default: null,
      [media.phone]: "block",
    },
  },
  stats: {
    marginTop: space.s12,
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(2, minmax(0, 1fr))",
      [media.phone]: "repeat(1, minmax(0, 1fr))",
    },
    gap: space.s12,
  },
  statNote: {
    marginTop: space.s4,
    textAlign: "right",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  phoneTitle: {
    lineHeight: leading.title,
    position: "relative",
    zIndex: layer.float,
    margin: 0,
    display: {
      default: "none",
      [media.phone]: "block",
    },
    paddingInline: space.s20,
    fontSize: text.title,
    fontWeight: weight.strong,
    color: color.fg,
  },
  header: {
    position: "relative",
    zIndex: layer.float,
    marginTop: {
      default: null,
      [media.phone]: space.s6,
    },
  },
  stickyBar: {
    position: "sticky",
    top: 0,
    zIndex: layer.sticky,
    marginBottom: space.s12,
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s12,
    backgroundColor: color.page,
    paddingInline: space.s20,
    paddingBlock: space.s8,
    // Covers the page above the bar while it sticks…
    "::before": {
      content: "''",
      pointerEvents: "none",
      position: "absolute",
      insetInline: 0,
      bottom: "100%",
      height: { default: controlHeight.touch, [media.phone]: space.s16 },
      backgroundColor: color.page,
    },
    // …and fades the rows out under it.
    "::after": {
      content: "''",
      pointerEvents: "none",
      position: "absolute",
      insetInline: 0,
      top: "100%",
      height: space.s24,
      backgroundImage: `linear-gradient(to bottom, ${color.page}, transparent)`,
    },
  },
  // In the Settings window the corner back bar holds the top; the actions
  // stick under it, at the right where Back no longer leads them.
  stickyUnderBack: {
    top: `calc(${space.s48} + ${space.s16})`,
    justifyContent: "flex-end",
  },
  barActions: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
  },
  clearDesktop: {
    display: {
      default: "grid",
      [media.phone]: "none",
    },
    placeItems: "center",
  },
  clearCount: {
    gridColumnStart: 1,
    gridRowStart: 1,
    transitionProperty: "opacity",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
    opacity: {
      default: null,
      [stylex.when.ancestor(":hover", clearSelectionMarker)]: {
        default: null,
        [media.hover]: 0,
      },
      [stylex.when.ancestor(":focus-visible", clearSelectionMarker)]: 0,
    },
  },
  clearGlyph: {
    gridColumnStart: 1,
    gridRowStart: 1,
    // ui-audit-keep: the chip's glyph swaps for an X; the chip itself is the control.
    opacity: {
      default: 0,
      [stylex.when.ancestor(":hover", clearSelectionMarker)]: {
        default: null,
        [media.hover]: 1,
      },
      [stylex.when.ancestor(":focus-visible", clearSelectionMarker)]: 1,
    },
    transitionProperty: "opacity",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  clearPhone: {
    display: {
      default: "none",
      [media.phone]: "flex",
    },
    alignItems: "center",
    gap: space.s6,
  },
  hideOnPhone: {
    display: {
      default: null,
      [media.phone]: "none",
    },
  },
  phoneOnly: {
    // A media rule beats the Button's own display; a phone keeps it.
    display: { default: null, [media.desktop]: "none" },
  },
  filterCard: {
    marginBottom: space.s12,
    padding: space.s16,
    borderColor: color.line,
  },
  filterGroup: {
    gap: space.s8,
  },
  filterRow: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(4, minmax(0, 1fr))",
      [media.phone]: "repeat(1, minmax(0, 1fr))",
    },
    alignItems: "center",
    gap: space.s8,
  },
  searchField: {
    position: "relative",
    gridColumn: {
      default: "span 2 / span 2",
      [media.phone]: "span 1 / span 1",
    },
    display: "block",
    minWidth: 0,
  },
  searchGlyph: {
    pointerEvents: "none",
    position: "absolute",
    top: "50%",
    left: space.s10,
    translate: "0 calc(50% * -1)",
    color: color.faint,
  },
  searchInput: {
    paddingLeft: space.s40,
  },
  resultCount: {
    gridColumn: {
      default: "span 2 / span 2",
      [media.phone]: "span 1 / span 1",
    },
    textAlign: {
      default: "right",
      [media.phone]: "left",
    },
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  filterSelects: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(4, minmax(0, 1fr))",
      [media.phone]: "repeat(1, minmax(0, 1fr))",
    },
    gap: space.s8,
  },
  pager: {
    marginTop: space.s12,
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: space.s8,
  },
  reviewList: {
    display: "grid",
    gap: space.s12,
  },
  usageCard: {
    marginBottom: space.s12,
    paddingInline: space.s20,
    paddingBlock: space.s16,
  },
  usageRow: {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: space.s16,
    flexDirection: {
      default: null,
      [media.phone]: "column",
    },
  },
  usageTitle: {
    lineHeight: leading.title,
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  usageCopy: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    marginTop: space.s4,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  usageNumbers: {
    flexShrink: 0,
    textAlign: {
      default: "right",
      [media.phone]: "left",
    },
  },
  usageValue: {
    lineHeight: leading.title,
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
    fontVariantNumeric: "tabular-nums",
  },
  usageMeta: {
    marginTop: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  meter: {
    marginTop: space.s12,
    height: space.s6,
    overflow: "hidden",
    borderRadius: radius.pill,
    ["cornerShape"]: "round",
    backgroundColor: color.hover,
  },
  meterFill: {
    height: "100%",
    borderRadius: radius.pill,
    ["cornerShape"]: "round",
    backgroundColor: color.accent,
    transitionProperty: "width",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
});
