import * as stylex from "@stylexjs/stylex";
import { markdownStyles } from "../../lib/markdown-classes";
import { useState } from "react";
import {
  HEALTH_LABELS,
  HORIZON_LABELS,
  IDEA_STATUS_LABELS,
  INITIATIVE_HEALTHS,
  ROADMAP_HORIZONS,
  SIGNAL_SOURCE_LABELS,
  ideaSessionPrompt,
  initiativeSessionPrompt,
  productName,
  type Idea,
  type Initiative,
  type InitiativeHealth,
  type Roadmap,
  type RoadmapHorizon,
} from "../../../shared/roadmap";
import { useIsPhone } from "../../hooks/useIsPhone";
import { useNavigation } from "../../hooks/useNavigation";
import {
  deleteIdeaApi,
  type InitiativeUpdateFields,
  deleteInitiativeApi,
  linkInitiativeApi,
  postInitiativeUpdateApi,
  unlinkInitiativeApi,
  updateIdeaApi,
  updateInitiativeApi,
} from "../../lib/api/roadmap";
import { errorMessage } from "../../lib/error-message";
import { renderMarkdown } from "../../lib/markdown";
import {
  HEALTH_TONE,
  SIGNAL_TONE,
  asksLabel,
  ideasOf,
} from "../../lib/roadmap-view";
import { roadmapGeometry } from "../../lib/roadmap.stylex";
import { shortTime } from "../../lib/time";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { useConfirm } from "../../ui/confirm";
import { Input, Textarea } from "../../ui/input";
import { ListRow } from "../../ui/list-row";
import { OptionSelect } from "../../ui/select";
import type { Styles } from "../../ui/sx";
import { toast } from "../../ui/toast";
import {
  color,
  controlHeight,
  corner,
  geometry,
  layer,
  leading,
  media,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { Tooltip } from "../../ui/tooltip";
import {
  IconArrowRight,
  IconArrowUpRight,
  IconPencil,
  IconTrash,
  IconX,
} from "../icons";
import { MarkdownBody } from "../MarkdownBody";
import { UserAvatar } from "../UserAvatar";
import { IdeaDialog, InitiativeDialog, productOptions } from "./RoadmapDialogs";

const styles = stylex.create({
  panel: { display: "flex", minHeight: 0, flexDirection: "column" },
  beside: {
    width: roadmapGeometry.detailWidth,
    flexShrink: 0,
    borderLeftStyle: "solid",
    borderLeftWidth: stroke.hairline,
    borderLeftColor: color.divider,
    backgroundColor: color.page,
  },
  over: {
    position: "absolute",
    inset: 0,
    zIndex: layer.float,
    backgroundColor: color.page,
  },
  header: {
    display: "flex",
    height: geometry.desktopHeaderHeight,
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
    paddingInline: { default: space.s20, [media.phone]: space.s16 },
  },
  headerTitle: {
    minWidth: 0,
    flex: 1,
    fontSize: text.itemTitle,
    fontWeight: weight.bold,
    color: color.fg,
  },
  body: {
    minHeight: 0,
    flex: 1,
    overflowY: "auto",
    paddingInline: { default: space.s20, [media.phone]: space.s16 },
    paddingTop: space.s4,
    paddingBottom: roadmapGeometry.detailEndPad,
  },
  title: {
    margin: 0,
    fontSize: text.dialogTitle,
    fontWeight: weight.strong,
    lineHeight: leading.snug,
    color: color.fg,
  },
  sub: {
    marginTop: space.s6,
    fontSize: text.label,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  props: {
    marginTop: space.s16,
    display: "grid",
    gridTemplateColumns: `${roadmapGeometry.propertyLabel} minmax(0, 1fr)`,
    alignItems: "center",
    columnGap: space.s12,
    rowGap: space.s8,
  },
  propLabel: { fontSize: text.label, color: color.dim },
  // Shrinks to its content, so a select is as wide as its longest option
  // rather than the whole panel.
  propValue: {
    minWidth: 0,
    justifySelf: "start",
    fontSize: text.label,
    color: color.fg,
  },
  actions: {
    marginTop: space.s16,
    display: "flex",
    flexWrap: "wrap",
    gap: space.s8,
  },
  summary: {
    marginTop: space.s20,
    fontSize: text.body,
    lineHeight: leading.relaxed,
    color: color.fg,
  },
  section: { marginTop: space.s24 },
  sectionHead: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    marginBottom: space.s8,
  },
  sectionTitle: {
    margin: 0,
    flex: 1,
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  composer: { display: "flex", flexDirection: "column", gap: space.s8 },
  composerRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: space.s8,
  },
  field: { width: "100%" },
  fit: { flex: "0 0 auto" },
  sourceLinks: {
    marginTop: space.s4,
    marginInlineStart: `calc(-1 * ${space.s8})`,
    display: "flex",
    flexWrap: "wrap",
    gap: space.s4,
  },
  list: {
    margin: 0,
    padding: 0,
    listStyle: "none",
    display: "flex",
    flexDirection: "column",
  },
  entry: {
    display: "flex",
    gap: space.s10,
    paddingBlock: space.s10,
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderTopColor: color.dividerSoft,
  },
  entryFirst: { borderTopWidth: 0 },
  entryMain: { minWidth: 0, flex: 1 },
  byline: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s8,
    rowGap: space.s4,
    fontSize: text.meta,
    color: color.faint,
  },
  who: { fontSize: text.label, fontWeight: weight.strong, color: color.fg },
  entryText: {
    marginTop: space.s4,
    fontSize: text.label,
    lineHeight: leading.relaxed,
    color: color.fg,
    overflowWrap: "anywhere",
  },
  quote: {
    marginTop: space.s4,
    fontSize: text.label,
    lineHeight: leading.relaxed,
    color: color.fg,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
  },
  rows: {
    margin: 0,
    marginInline: `calc(-1 * ${space.s8})`,
    padding: 0,
    listStyle: "none",
    display: "flex",
    flexDirection: "column",
  },
  row: {
    alignItems: "center",
    gap: space.s8,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s8,
    paddingBlock: space.s6,
    minHeight: {
      default: controlHeight.md,
      [media.phone]: controlHeight.touch,
    },
  },
  rowItem: { display: "flex", alignItems: "center", gap: space.s4 },
  rowText: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    color: color.fg,
  },
  rowMeta: {
    flexShrink: 0,
    fontSize: text.meta,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  empty: { fontSize: text.label, color: color.faint },
  linkForm: { display: "flex", gap: space.s8, marginTop: space.s8 },
  danger: { marginTop: space.s32 },
});

/** A StyleX class string for a primitive that still takes `className`. */
const cls = (...list: Styles[]) => stylex.props(list).className;

const HORIZON_OPTIONS = ROADMAP_HORIZONS.map((value) => ({
  value,
  label: HORIZON_LABELS[value],
}));
const HEALTH_OPTIONS: { value: InitiativeHealth | "none"; label: string }[] = [
  { value: "none", label: "No health" },
  ...INITIATIVE_HEALTHS.map((value) => ({
    value,
    label: HEALTH_LABELS[value],
  })),
];

/** A catch handler that says what failed in a toast. */
function failed(fallback: string) {
  return (cause: Error) =>
    toast(errorMessage(cause, fallback), { variant: "error" });
}

/** The panel an initiative or idea opens in: beside the list on desktop,
 *  over it on a phone, where its close is a back chevron. */
function DetailPanel({
  label,
  onClose,
  actions,
  children,
}: {
  label: string;
  onClose: () => void;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const phone = useIsPhone();
  return (
    <aside
      aria-label={label}
      {...stylex.props(styles.panel, phone ? styles.over : styles.beside)}
    >
      {/* A phone's own top bar carries Back, so the panel adds no close. */}
      <header {...stylex.props(styles.header)}>
        <span {...stylex.props(styles.headerTitle)}>{label}</span>
        {actions}
        {!phone && (
          <Tooltip label={`Close ${label.toLowerCase()}`}>
            <Button
              variant="ghost"
              size="sm"
              icon={<IconX size={20} />}
              aria-label={`Close ${label.toLowerCase()}`}
              onClick={onClose}
            />
          </Tooltip>
        )}
      </header>
      <div {...stylex.props(styles.body)}>{children}</div>
    </aside>
  );
}

export function InitiativeDetail({
  roadmap,
  initiative,
  onClose,
  onOpenIdea,
  onChanged,
}: {
  roadmap: Roadmap;
  initiative: Initiative;
  onClose: () => void;
  onOpenIdea: (id: string) => void;
  onChanged: () => void;
}) {
  const navigation = useNavigation();
  const [confirm, confirmDialog] = useConfirm();
  const [editing, setEditing] = useState(false);
  const [update, setUpdate] = useState("");
  const [updateHealth, setUpdateHealth] = useState<InitiativeHealth | "none">(
    "none",
  );
  const [posting, setPosting] = useState(false);
  const [link, setLink] = useState("");
  const ideas = ideasOf(roadmap, initiative.id);
  const updates = initiative.updates.slice().reverse();

  const patch = (fields: Parameters<typeof updateInitiativeApi>[1]) =>
    void updateInitiativeApi(initiative.id, fields)
      .then(onChanged)
      .catch(failed("Couldn't save the initiative"));

  const post = async () => {
    if (!update.trim() || posting) return;
    setPosting(true);
    const body: InitiativeUpdateFields = { text: update };
    if (updateHealth !== "none") body.health = updateHealth;
    await postInitiativeUpdateApi(initiative.id, body)
      .then(() => {
        setUpdate("");
        setUpdateHealth("none");
        onChanged();
      })
      .catch(failed("Couldn't post the update"));
    setPosting(false);
  };

  const addLink = () => {
    if (!link.trim()) return;
    void linkInitiativeApi(initiative.id, { url: link.trim() })
      .then(() => {
        setLink("");
        onChanged();
      })
      .catch(failed("Couldn't link that"));
  };

  const start = () =>
    navigation.openPrefilledSession({
      mode: "code",
      prompt: initiativeSessionPrompt(
        initiative,
        ideas,
        initiative.product
          ? productName(roadmap, initiative.product)
          : undefined,
      ),
    });

  return (
    <DetailPanel
      label="Initiative"
      onClose={onClose}
      actions={
        <Tooltip label="Edit initiative">
          <Button
            variant="ghost"
            size="sm"
            icon={<IconPencil size={20} />}
            aria-label="Edit initiative"
            onClick={() => setEditing(true)}
          />
        </Tooltip>
      }
    >
      <h2 {...stylex.props(styles.title)}>{initiative.title}</h2>
      <div {...stylex.props(styles.props)}>
        {roadmap.products.length > 0 && (
          <>
            <span {...stylex.props(styles.propLabel)}>Product</span>
            <span {...stylex.props(styles.propValue)}>
              <OptionSelect<string>
                label="Product"
                size="sm"
                value={initiative.product ?? "company"}
                options={productOptions(roadmap.products)}
                onChange={(product) =>
                  patch({ product: product === "company" ? null : product })
                }
              />
            </span>
          </>
        )}
        <span {...stylex.props(styles.propLabel)}>When</span>
        <span {...stylex.props(styles.propValue)}>
          <OptionSelect<RoadmapHorizon>
            label="When"
            size="sm"
            value={initiative.horizon}
            options={HORIZON_OPTIONS}
            onChange={(horizon) => patch({ horizon })}
          />
        </span>
        <span {...stylex.props(styles.propLabel)}>Health</span>
        <span {...stylex.props(styles.propValue)}>
          <OptionSelect<InitiativeHealth | "none">
            label="Health"
            size="sm"
            value={initiative.health ?? "none"}
            options={HEALTH_OPTIONS}
            onChange={(health) =>
              patch({ health: health === "none" ? null : health })
            }
          />
        </span>
        {initiative.target && (
          <>
            <span {...stylex.props(styles.propLabel)}>Target</span>
            <span {...stylex.props(styles.propValue)}>{initiative.target}</span>
          </>
        )}
        {initiative.owner && (
          <>
            <span {...stylex.props(styles.propLabel)}>Owner</span>
            <span {...stylex.props(styles.propValue)}>{initiative.owner}</span>
          </>
        )}
      </div>
      <div {...stylex.props(styles.actions)}>
        <Button
          variant="primary"
          onClick={start}
          trailing={<IconArrowRight size={20} />}
        >
          Start session
        </Button>
      </div>
      {initiative.summary ? (
        <MarkdownBody
          html={renderMarkdown(initiative.summary)}
          // `markdown` is the prose stylesheet's hook (styles/base.css).
          className={cn("markdown", cls(markdownStyles.root, styles.summary))}
        />
      ) : (
        <p {...stylex.props(styles.sub)}>
          No summary yet. Say what it is, why it matters, and how you will know
          it worked.
        </p>
      )}

      <section aria-label="Updates" {...stylex.props(styles.section)}>
        <div {...stylex.props(styles.sectionHead)}>
          <h3 {...stylex.props(styles.sectionTitle)}>Updates</h3>
        </div>
        <div {...stylex.props(styles.composer)}>
          <Textarea
            aria-label="Post an update"
            rows={2}
            value={update}
            placeholder="What moved, what is next, what is blocked"
            onChange={(e) => setUpdate(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void post();
            }}
            xstyle={styles.field}
          />
          <div {...stylex.props(styles.composerRow)}>
            <span {...stylex.props(styles.fit)}>
              <OptionSelect<InitiativeHealth | "none">
                label="Health with this update"
                size="sm"
                value={updateHealth}
                options={HEALTH_OPTIONS.map((option) =>
                  option.value === "none"
                    ? { ...option, label: "Keep health" }
                    : option,
                )}
                onChange={setUpdateHealth}
              />
            </span>
            <Button
              variant="soft"
              size="sm"
              disabled={!update.trim() || posting}
              onClick={() => void post()}
            >
              Post update
            </Button>
          </div>
        </div>
        {updates.length > 0 && (
          <ul {...stylex.props(styles.list)}>
            {updates.map((item, index) => (
              <li
                key={item.id}
                {...stylex.props(
                  styles.entry,
                  index === 0 && styles.entryFirst,
                )}
              >
                <UserAvatar name={item.by || "Someone"} size={24} />
                <div {...stylex.props(styles.entryMain)}>
                  <div {...stylex.props(styles.byline)}>
                    <span {...stylex.props(styles.who)}>
                      {item.by || "Someone"}
                    </span>
                    <span>{shortTime(item.at)}</span>
                    {item.health && (
                      <Badge tone={HEALTH_TONE[item.health]} dot>
                        {HEALTH_LABELS[item.health]}
                      </Badge>
                    )}
                  </div>
                  <MarkdownBody
                    html={renderMarkdown(item.text)}
                    className={cn(
                      "markdown",
                      cls(markdownStyles.root, styles.entryText),
                    )}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Ideas" {...stylex.props(styles.section)}>
        <div {...stylex.props(styles.sectionHead)}>
          <h3 {...stylex.props(styles.sectionTitle)}>Ideas</h3>
        </div>
        {ideas.length ? (
          <ul {...stylex.props(styles.rows)}>
            {ideas.map((idea) => (
              <li key={idea.id}>
                <ListRow
                  onClick={() => onOpenIdea(idea.id)}
                  className={cls(styles.row)}
                >
                  <span {...stylex.props(styles.rowText)}>{idea.title}</span>
                  <span {...stylex.props(styles.rowMeta)}>
                    {asksLabel(idea)}
                  </span>
                </ListRow>
              </li>
            ))}
          </ul>
        ) : (
          <span {...stylex.props(styles.empty)}>
            Plan ideas into this initiative from the Ideas list.
          </span>
        )}
      </section>

      <section aria-label="Work" {...stylex.props(styles.section)}>
        <div {...stylex.props(styles.sectionHead)}>
          <h3 {...stylex.props(styles.sectionTitle)}>Work</h3>
        </div>
        {initiative.links.length ? (
          <ul {...stylex.props(styles.rows)}>
            {initiative.links.map((item) => (
              <li key={item.id} {...stylex.props(styles.rowItem)}>
                {item.kind === "session" ? (
                  <ListRow
                    onClick={() => navigation.openSession(item.ref)}
                    className={cls(styles.row)}
                  >
                    <span {...stylex.props(styles.rowText)}>
                      {item.title || "Session"}
                    </span>
                    <span {...stylex.props(styles.rowMeta)}>Session</span>
                  </ListRow>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    trailing={<IconArrowUpRight size={20} />}
                    render={
                      <a href={item.ref} target="_blank" rel="noreferrer" />
                    }
                  >
                    {item.title ||
                      (item.kind === "pr"
                        ? `Pull request ${item.ref.split("/").pop()}`
                        : item.ref.replace(/^https?:\/\//, ""))}
                  </Button>
                )}
                <Tooltip label="Remove from this initiative">
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<IconX size={20} />}
                    aria-label="Remove from this initiative"
                    onClick={() =>
                      void unlinkInitiativeApi(initiative.id, item.id)
                        .then(onChanged)
                        .catch(failed("Couldn't remove the link"))
                    }
                  />
                </Tooltip>
              </li>
            ))}
          </ul>
        ) : (
          <span {...stylex.props(styles.empty)}>
            Sessions started here link themselves. Paste a pull request or any
            link below.
          </span>
        )}
        <form
          {...stylex.props(styles.linkForm)}
          onSubmit={(e) => {
            e.preventDefault();
            addLink();
          }}
        >
          <Input
            type="url"
            size="sm"
            aria-label="Link a pull request or page"
            placeholder="Link a pull request or page"
            value={link}
            onChange={(e) => setLink(e.target.value)}
          />
          <Button
            type="submit"
            variant="soft"
            size="sm"
            disabled={!link.trim()}
          >
            Link
          </Button>
        </form>
      </section>

      <div {...stylex.props(styles.danger)}>
        <Button
          variant="ghost"
          icon={<IconTrash size={20} />}
          onClick={() =>
            confirm({
              title: "Delete this initiative?",
              description:
                "Its updates and links go with it. Its ideas go back to the Ideas list.",
              confirmLabel: "Delete",
              destructive: true,
              onConfirm: () =>
                void deleteInitiativeApi(initiative.id)
                  .then(() => {
                    onClose();
                    onChanged();
                  })
                  .catch(failed("Couldn't delete the initiative")),
            })
          }
        >
          Delete initiative
        </Button>
      </div>
      {confirmDialog}
      <InitiativeDialog
        open={editing}
        onOpenChange={setEditing}
        horizon={initiative.horizon}
        products={roadmap.products}
        initiative={initiative}
        onSaved={onChanged}
      />
    </DetailPanel>
  );
}

export function IdeaDetail({
  roadmap,
  idea,
  onClose,
  onOpenInitiative,
  onChanged,
}: {
  roadmap: Roadmap;
  idea: Idea;
  onClose: () => void;
  onOpenInitiative: (id: string) => void;
  onChanged: () => void;
}) {
  const navigation = useNavigation();
  const [confirm, confirmDialog] = useConfirm();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const signals = idea.signals.slice().reverse();
  const open = roadmap.initiatives.filter((i) => i.horizon !== "done");
  const planOptions = [
    { value: "", label: "Not planned" },
    ...(idea.initiativeId &&
    !open.some((i) => i.id === idea.initiativeId) &&
    roadmap.initiatives.some((i) => i.id === idea.initiativeId)
      ? roadmap.initiatives.filter((i) => i.id === idea.initiativeId)
      : []
    )
      .concat(open)
      .map((i) => ({ value: i.id, label: i.title })),
  ];

  const patch = (fields: Parameters<typeof updateIdeaApi>[1]) =>
    void updateIdeaApi(idea.id, fields)
      .then(onChanged)
      .catch(failed("Couldn't save the idea"));

  return (
    <DetailPanel
      label="Idea"
      onClose={onClose}
      actions={
        <Tooltip label="Edit idea">
          <Button
            variant="ghost"
            size="sm"
            icon={<IconPencil size={20} />}
            aria-label="Edit idea"
            onClick={() => setEditing(true)}
          />
        </Tooltip>
      }
    >
      <h2 {...stylex.props(styles.title)}>{idea.title}</h2>
      {idea.problem && <p {...stylex.props(styles.sub)}>{idea.problem}</p>}
      <div {...stylex.props(styles.props)}>
        {roadmap.products.length > 0 && (
          <>
            <span {...stylex.props(styles.propLabel)}>Product</span>
            <span {...stylex.props(styles.propValue)}>
              <OptionSelect<string>
                label="Product"
                size="sm"
                value={idea.product ?? "company"}
                options={productOptions(roadmap.products)}
                onChange={(product) =>
                  patch({ product: product === "company" ? null : product })
                }
              />
            </span>
          </>
        )}
        <span {...stylex.props(styles.propLabel)}>Demand</span>
        <span {...stylex.props(styles.propValue)}>{asksLabel(idea)}</span>
        <span {...stylex.props(styles.propLabel)}>Status</span>
        <span {...stylex.props(styles.propValue)}>
          {IDEA_STATUS_LABELS[idea.status]}
        </span>
        <span {...stylex.props(styles.propLabel)}>Initiative</span>
        <span {...stylex.props(styles.propValue)}>
          <OptionSelect<string>
            label="Plan into initiative"
            size="sm"
            value={idea.initiativeId ?? ""}
            options={planOptions}
            onChange={(id) => patch({ initiativeId: id || null })}
          />
        </span>
      </div>
      <div {...stylex.props(styles.actions)}>
        <Button
          variant="primary"
          onClick={() =>
            navigation.openPrefilledSession({
              mode: "code",
              prompt: ideaSessionPrompt(
                idea,
                idea.product ? productName(roadmap, idea.product) : undefined,
              ),
            })
          }
          trailing={<IconArrowRight size={20} />}
        >
          Start session
        </Button>
        {idea.initiativeId && (
          <Button
            variant="soft"
            onClick={() => onOpenInitiative(idea.initiativeId!)}
          >
            Open initiative
          </Button>
        )}
        {idea.status === "dismissed" ? (
          <Button variant="ghost" onClick={() => patch({ status: "new" })}>
            Reopen
          </Button>
        ) : (
          <Button
            variant="ghost"
            onClick={() => patch({ status: "dismissed" })}
          >
            Dismiss
          </Button>
        )}
      </div>

      <section aria-label="Evidence" {...stylex.props(styles.section)}>
        <div {...stylex.props(styles.sectionHead)}>
          <h3 {...stylex.props(styles.sectionTitle)}>Evidence</h3>
          <Button variant="ghost" size="sm" onClick={() => setAdding(true)}>
            Add evidence
          </Button>
        </div>
        {signals.length ? (
          <ul {...stylex.props(styles.list)}>
            {signals.map((signal, index) => (
              <li
                key={signal.id}
                {...stylex.props(
                  styles.entry,
                  index === 0 && styles.entryFirst,
                )}
              >
                <div {...stylex.props(styles.entryMain)}>
                  <div {...stylex.props(styles.byline)}>
                    <Badge tone={SIGNAL_TONE[signal.source]}>
                      {SIGNAL_SOURCE_LABELS[signal.source]}
                    </Badge>
                    {signal.who && (
                      <span {...stylex.props(styles.who)}>{signal.who}</span>
                    )}
                    <span>{shortTime(signal.at)}</span>
                    {signal.by && <span>filed by {signal.by}</span>}
                  </div>
                  <div {...stylex.props(styles.quote)}>{signal.text}</div>
                  {(signal.url || signal.sessionId) && (
                    <div {...stylex.props(styles.sourceLinks)}>
                      {signal.url && (
                        <Button
                          variant="ghost"
                          size="sm"
                          trailing={<IconArrowUpRight size={20} />}
                          render={
                            <a
                              href={signal.url}
                              target="_blank"
                              rel="noreferrer"
                            />
                          }
                        >
                          Open source
                        </Button>
                      )}
                      {signal.sessionId && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            navigation.openSession(signal.sessionId!)
                          }
                        >
                          Open session
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <span {...stylex.props(styles.empty)}>No evidence yet.</span>
        )}
      </section>

      <div {...stylex.props(styles.danger)}>
        <Button
          variant="ghost"
          icon={<IconTrash size={20} />}
          onClick={() =>
            confirm({
              title: "Delete this idea?",
              description: "Its evidence goes with it. Dismiss keeps it.",
              confirmLabel: "Delete",
              destructive: true,
              onConfirm: () =>
                void deleteIdeaApi(idea.id)
                  .then(() => {
                    onClose();
                    onChanged();
                  })
                  .catch(failed("Couldn't delete the idea")),
            })
          }
        >
          Delete idea
        </Button>
      </div>
      {confirmDialog}
      <IdeaDialog
        open={editing}
        onOpenChange={setEditing}
        idea={idea}
        onSaved={onChanged}
      />
      <IdeaDialog
        open={adding}
        onOpenChange={setAdding}
        evidenceFor={idea}
        onSaved={onChanged}
      />
    </DetailPanel>
  );
}
