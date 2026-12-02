import * as stylex from "@stylexjs/stylex";
import { useEffect, useEffectEvent, useState } from "react";
import {
  HEALTH_LABELS,
  HORIZON_LABELS,
  IDEA_STATUS_LABELS,
  ROADMAP_DIRECTION_PROMPT,
  ROADMAP_SCOUT_PROMPT,
  initiativesIn,
  lastSignalAt,
  rankIdeas,
  type IdeaStatus,
  type Initiative,
  type Roadmap as RoadmapData,
  type RoadmapHorizon,
} from "../../shared/roadmap";
import { useIsPhone } from "../hooks/useIsPhone";
import { fetchRoadmap, saveDirection } from "../lib/api/roadmap";
import type { Route } from "../lib/app-route";
import { docTitle } from "../lib/brand";
import { errorMessage } from "../lib/error-message";
import { renderMarkdown } from "../lib/markdown";
import type { PageAskRequest } from "../lib/page-ask";
import {
  HEALTH_TONE,
  asksLabel,
  ideasOf,
  plainText,
  selectionKind,
  sourcesLine,
  type RoadmapTab,
} from "../lib/roadmap-view";
import { roadmapGeometry } from "../lib/roadmap.stylex";
import { shortTime } from "../lib/time";
import type { WSServerMessage } from "../lib/types";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Textarea } from "../ui/input";
import { ListRow } from "../ui/list-row";
import { Page } from "../ui/page";
import { Segmented, SegmentedOption } from "../ui/segmented";
import { EmptyState, InlineAlert, ListSkeleton } from "../ui/state";
import type { Styles } from "../ui/sx";
import { toast } from "../ui/toast";
import {
  color,
  controlHeight,
  corner,
  leading,
  media,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { Tooltip } from "../ui/tooltip";
import {
  IconCheckCircle,
  IconFlag,
  IconLightbulb,
  IconPlus,
  IconSparkle,
} from "./icons";
import { MarkdownBody } from "./MarkdownBody";
import { PinToSidebarButton } from "./PinToSidebarButton";
import { IdeaDetail, InitiativeDetail } from "./roadmap/RoadmapDetail";
import { IdeaDialog, InitiativeDialog } from "./roadmap/RoadmapDialogs";

type Navigate = (route: Route, opts?: { replace?: boolean }) => void;

const BOARD: RoadmapHorizon[] = ["now", "next", "later"];
const IDEA_FILTERS: IdeaStatus[] = ["new", "planned", "dismissed"];

const styles = stylex.create({
  page: {
    position: "relative",
    display: "flex",
    minHeight: 0,
    flex: 1,
    backgroundColor: color.page,
  },
  actions: { display: "flex", alignItems: "center", gap: space.s8 },
  state: { marginInline: "auto", marginTop: space.s48 },
  empty: { marginInline: "auto", maxWidth: roadmapGeometry.emptyWidth },
  emptyActions: {
    marginTop: space.s16,
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: space.s8,
  },
  // The direction: the page's opening statement, on its own fill.
  direction: {
    borderRadius: radius.xl,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    padding: { default: space.s20, [media.phone]: space.s16 },
    marginBottom: space.s24,
  },
  directionHead: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    marginBottom: space.s8,
  },
  label: {
    flex: 1,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.dim,
  },
  directionBody: {
    fontSize: text.body,
    lineHeight: leading.relaxed,
    color: color.fg,
  },
  directionEmpty: { fontSize: text.body, color: color.dim, margin: 0 },
  directionActions: {
    marginTop: space.s12,
    display: "flex",
    flexWrap: "wrap",
    gap: space.s8,
  },
  editor: { width: "100%" },
  board: {
    display: "grid",
    gridTemplateColumns: roadmapGeometry.boardColumns,
    gap: { default: space.s16, [media.phone]: space.s24 },
    alignItems: "start",
  },
  column: { display: "flex", flexDirection: "column", gap: space.s8 },
  columnHead: {
    display: "flex",
    alignItems: "center",
    gap: space.s6,
    minHeight: controlHeight.md,
    // The card's own inset, so the label lines up with the titles under it.
    paddingInlineStart: space.s14,
  },
  columnTitle: {
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  columnCount: {
    flex: 1,
    fontSize: text.itemTitle,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  columnEmpty: {
    paddingInline: space.s14,
    paddingBlock: space.s8,
    fontSize: text.label,
    color: color.faint,
  },
  cards: {
    margin: 0,
    padding: 0,
    listStyle: "none",
    display: "flex",
    flexDirection: "column",
    gap: space.s8,
  },
  card: {
    flexDirection: "column",
    alignItems: "stretch",
    gap: space.s6,
    width: "100%",
    borderRadius: radius.xl,
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: color.panel,
      ":hover": { default: null, [media.hover]: color.selected },
    },
    paddingInline: space.s14,
    paddingBlock: space.s12,
    textAlign: "start",
  },
  cardSelected: { backgroundColor: color.selected },
  cardTitle: {
    overflow: "hidden",
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 2,
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    lineHeight: leading.snug,
    color: color.fg,
  },
  gist: {
    overflow: "hidden",
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 2,
    fontSize: text.label,
    lineHeight: leading.snug,
    color: color.dim,
  },
  meta: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s8,
    rowGap: space.s4,
    fontSize: text.meta,
    color: color.faint,
  },
  done: { marginTop: space.s32 },
  doneRows: {
    margin: 0,
    marginTop: space.s4,
    padding: 0,
    listStyle: "none",
  },
  doneRow: {
    alignItems: "center",
    gap: space.s8,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s14,
    paddingBlock: space.s6,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
  },
  doneTitle: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    color: color.dim,
  },
  doneMark: { display: "flex", flexShrink: 0, color: color.green },
  doneWhen: {
    flexShrink: 0,
    fontSize: text.meta,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  // Ideas
  ideasBar: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s8,
    marginBottom: space.s12,
  },
  spacer: { flex: 1 },
  rows: {
    margin: 0,
    marginInline: `calc(-1 * ${space.s12})`,
    padding: 0,
    listStyle: "none",
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
  },
  row: {
    flexDirection: "column",
    gap: space.s4,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s12,
    paddingBlock: space.s10,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
  },
  rowSelected: { backgroundColor: color.selected },
  rowHead: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    alignItems: "baseline",
    gap: space.s12,
  },
  rowTitle: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  asks: {
    flexShrink: 0,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.accentInk,
    fontVariantNumeric: "tabular-nums",
  },
  quote: {
    width: "100%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    color: color.dim,
  },
});

/** A StyleX class string for a primitive that still takes `className`. */
const cls = (...list: Styles[]) => stylex.props(list).className;

/**
 * Library → Roadmap: where the company is going. The direction heads the
 * plan, initiatives sit on Now, Next and Later, and ideas collect the asks
 * behind them, filed by people and by agents as they work. An initiative or
 * idea opens beside the list (over it on a phone), with a way to start a
 * session on it.
 */
export function Roadmap({
  tab,
  selected,
  navigate,
  onAsk,
  addHandler,
}: {
  tab: RoadmapTab;
  selected?: string;
  navigate: Navigate;
  onAsk: (ask: PageAskRequest) => void;
  addHandler: (handler: (message: WSServerMessage) => void) => () => void;
}) {
  const phone = useIsPhone();
  const [roadmap, setRoadmap] = useState<RoadmapData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ideaFilter, setIdeaFilter] = useState<IdeaStatus>("new");
  const [creating, setCreating] = useState<RoadmapHorizon | null>(null);
  const [newIdea, setNewIdea] = useState(false);

  const load = () =>
    fetchRoadmap()
      .then((next) => {
        setRoadmap(next);
        setError(null);
      })
      .catch((e) => setError(errorMessage(e, "Couldn't load the roadmap")));

  useEffect(() => {
    document.title = docTitle("Roadmap");
  }, []);

  // Every change, from this page, another window or an agent's tools,
  // arrives as one broadcast.
  const reload = useEffectEvent(() => void load());
  useEffect(() => {
    reload();
    return addHandler((message) => {
      if (message.type === "roadmap_changed") reload();
    });
  }, [addHandler]);

  const open = (nextTab: RoadmapTab, id?: string) => {
    const route: Extract<Route, { view: "roadmap" }> = { view: "roadmap" };
    if (nextTab === "ideas") route.tab = "ideas";
    if (id) route.id = id;
    navigate(route, { replace: nextTab === tab && !!selected && !!id });
  };

  const findIdeas = () => onAsk({ prompt: ROADMAP_SCOUT_PROMPT });
  const kind = selectionKind(selected);
  const initiative =
    kind === "initiative"
      ? roadmap?.initiatives.find((i) => i.id === selected)
      : undefined;
  const idea =
    kind === "idea" ? roadmap?.ideas.find((i) => i.id === selected) : undefined;

  return (
    <div {...stylex.props(styles.page)}>
      <Page
        title="Roadmap"
        controls={
          <Segmented
            label="Roadmap view"
            size="sm"
            value={tab}
            onValueChange={(value) =>
              open(value === "ideas" ? "ideas" : "plan")
            }
          >
            <SegmentedOption value="plan">Plan</SegmentedOption>
            <SegmentedOption value="ideas">
              Ideas
              {roadmap
                ? ` ${roadmap.ideas.filter((i) => i.status === "new").length || ""}`
                : ""}
            </SegmentedOption>
          </Segmented>
        }
        action={
          <div {...stylex.props(styles.actions)}>
            <Tooltip label="Start a session that gathers ideas from customers, the team and the product">
              <Button
                variant="soft"
                icon={<IconSparkle size={20} />}
                onClick={findIdeas}
              >
                {phone ? "Find" : "Find ideas"}
              </Button>
            </Tooltip>
            <PinToSidebarButton page="roadmap" name="Roadmap" />
          </div>
        }
      >
        {error && !roadmap ? (
          <InlineAlert appearance="plain" xstyle={styles.state}>
            {error}
          </InlineAlert>
        ) : !roadmap ? (
          <ListSkeleton rows={6} />
        ) : tab === "plan" ? (
          <Plan
            roadmap={roadmap}
            selected={selected}
            onOpen={(id) => open("plan", id)}
            onCreate={setCreating}
            onDraftDirection={() => onAsk({ prompt: ROADMAP_DIRECTION_PROMPT })}
            onSaved={load}
          />
        ) : (
          <Ideas
            roadmap={roadmap}
            filter={ideaFilter}
            onFilter={setIdeaFilter}
            selected={selected}
            onOpen={(id) => open("ideas", id)}
            onNew={() => setNewIdea(true)}
            onFind={findIdeas}
          />
        )}
      </Page>
      {roadmap && initiative && (
        <InitiativeDetail
          key={initiative.id}
          roadmap={roadmap}
          initiative={initiative}
          onClose={() => open(tab)}
          onOpenIdea={(id) => open("ideas", id)}
          onChanged={load}
        />
      )}
      {roadmap && idea && (
        <IdeaDetail
          key={idea.id}
          roadmap={roadmap}
          idea={idea}
          onClose={() => open(tab)}
          onOpenInitiative={(id) => open("plan", id)}
          onChanged={load}
        />
      )}
      <InitiativeDialog
        open={creating !== null}
        horizon={creating ?? "next"}
        onOpenChange={(next) => !next && setCreating(null)}
        onSaved={(saved) => {
          void load();
          open("plan", saved.id);
        }}
      />
      <IdeaDialog
        open={newIdea}
        onOpenChange={setNewIdea}
        onSaved={(saved) => {
          void load();
          open("ideas", saved.id);
        }}
      />
    </div>
  );
}

function Plan({
  roadmap,
  selected,
  onOpen,
  onCreate,
  onDraftDirection,
  onSaved,
}: {
  roadmap: RoadmapData;
  selected?: string;
  onOpen: (id: string) => void;
  onCreate: (horizon: RoadmapHorizon) => void;
  onDraftDirection: () => void;
  onSaved: () => void;
}) {
  const done = initiativesIn(roadmap, "done").slice().reverse();
  return (
    <>
      <Direction
        text={roadmap.direction.text}
        updatedBy={roadmap.direction.updatedBy}
        updatedAt={roadmap.direction.updatedAt}
        onDraft={onDraftDirection}
        onSaved={onSaved}
      />
      <div {...stylex.props(styles.board)}>
        {BOARD.map((horizon) => (
          <Column
            key={horizon}
            horizon={horizon}
            roadmap={roadmap}
            selected={selected}
            onOpen={onOpen}
            onCreate={() => onCreate(horizon)}
          />
        ))}
      </div>
      {done.length > 0 && (
        <section aria-label="Done" {...stylex.props(styles.done)}>
          <div {...stylex.props(styles.columnHead)}>
            <span {...stylex.props(styles.columnTitle)}>Done</span>
            <span {...stylex.props(styles.columnCount)}>{done.length}</span>
          </div>
          <ul {...stylex.props(styles.doneRows)}>
            {done.map((item) => (
              <li key={item.id}>
                <ListRow
                  onClick={() => onOpen(item.id)}
                  aria-current={item.id === selected ? "true" : undefined}
                  className={cls(
                    styles.doneRow,
                    item.id === selected && styles.rowSelected,
                  )}
                >
                  <span {...stylex.props(styles.doneMark)}>
                    <IconCheckCircle size={20} />
                  </span>
                  <span {...stylex.props(styles.doneTitle)}>{item.title}</span>
                  {item.completedAt && (
                    <span {...stylex.props(styles.doneWhen)}>
                      {shortTime(item.completedAt)}
                    </span>
                  )}
                </ListRow>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Direction({
  text: value,
  updatedBy,
  updatedAt,
  onDraft,
  onSaved,
}: {
  text: string;
  updatedBy?: string;
  updatedAt?: string;
  onDraft: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (draft === null) return;
    setSaving(true);
    await saveDirection(draft)
      .then(() => {
        setDraft(null);
        onSaved();
      })
      .catch((e) =>
        toast(errorMessage(e, "Couldn't save the direction"), {
          variant: "error",
        }),
      );
    setSaving(false);
  };

  return (
    <section aria-label="Direction" {...stylex.props(styles.direction)}>
      <div {...stylex.props(styles.directionHead)}>
        <span {...stylex.props(styles.label)}>
          Direction
          {value && updatedBy && updatedAt && draft === null
            ? ` · ${updatedBy}, ${shortTime(updatedAt)}`
            : ""}
        </span>
        {value && draft === null && (
          <Button variant="ghost" size="sm" onClick={() => setDraft(value)}>
            Edit
          </Button>
        )}
      </div>
      {draft !== null ? (
        <>
          <Textarea
            aria-label="Direction"
            autoFocus
            rows={6}
            value={draft}
            placeholder="Where the company is going, who it serves, and what it will and won't focus on."
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void save();
              if (e.key === "Escape") setDraft(null);
            }}
            xstyle={styles.editor}
          />
          <div {...stylex.props(styles.directionActions)}>
            <Button
              variant="primary"
              size="sm"
              disabled={saving}
              onClick={() => void save()}
            >
              Save
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
        </>
      ) : value ? (
        <MarkdownBody
          html={renderMarkdown(value)}
          // `markdown` is the prose stylesheet's hook (styles/base.css).
          className={cn("markdown", cls(styles.directionBody))}
        />
      ) : (
        <>
          <p {...stylex.props(styles.directionEmpty)}>
            Write where the company is going. Every session reads it, so agents
            can weigh their work against it.
          </p>
          <div {...stylex.props(styles.directionActions)}>
            <Button variant="primary" onClick={() => setDraft("")}>
              Write direction
            </Button>
            <Button
              variant="soft"
              icon={<IconSparkle size={20} />}
              onClick={onDraft}
            >
              Draft with an agent
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

function Column({
  horizon,
  roadmap,
  selected,
  onOpen,
  onCreate,
}: {
  horizon: RoadmapHorizon;
  roadmap: RoadmapData;
  selected?: string;
  onOpen: (id: string) => void;
  onCreate: () => void;
}) {
  const items = initiativesIn(roadmap, horizon);
  const label = HORIZON_LABELS[horizon];
  return (
    <section aria-label={label} {...stylex.props(styles.column)}>
      <div {...stylex.props(styles.columnHead)}>
        <span {...stylex.props(styles.columnTitle)}>{label}</span>
        <span {...stylex.props(styles.columnCount)}>{items.length || ""}</span>
        <Tooltip label={`New initiative in ${label}`}>
          <Button
            variant="ghost"
            size="sm"
            icon={<IconPlus size={20} />}
            aria-label={`New initiative in ${label}`}
            onClick={onCreate}
          />
        </Tooltip>
      </div>
      {items.length ? (
        <ul {...stylex.props(styles.cards)}>
          {items.map((item) => (
            <li key={item.id}>
              <InitiativeCard
                initiative={item}
                ideas={ideasOf(roadmap, item.id).length}
                selected={item.id === selected}
                onOpen={() => onOpen(item.id)}
              />
            </li>
          ))}
        </ul>
      ) : (
        <div {...stylex.props(styles.columnEmpty)}>Nothing here yet</div>
      )}
    </section>
  );
}

function InitiativeCard({
  initiative,
  ideas,
  selected,
  onOpen,
}: {
  initiative: Initiative;
  ideas: number;
  selected: boolean;
  onOpen: () => void;
}) {
  const gist = plainText(initiative.summary);
  const sessions = initiative.links.length;
  return (
    <ListRow
      variant="bare"
      onClick={onOpen}
      aria-current={selected ? "true" : undefined}
      className={cls(styles.card, selected && styles.cardSelected)}
    >
      <span {...stylex.props(styles.cardTitle)}>{initiative.title}</span>
      {gist && <span {...stylex.props(styles.gist)}>{gist}</span>}
      {(!!initiative.health ||
        !!initiative.target ||
        ideas > 0 ||
        sessions > 0) && (
        <span {...stylex.props(styles.meta)}>
          {initiative.health && (
            <Badge tone={HEALTH_TONE[initiative.health]} dot>
              {HEALTH_LABELS[initiative.health]}
            </Badge>
          )}
          {initiative.target && <span>{initiative.target}</span>}
          {ideas > 0 && (
            <span>
              {ideas} idea{ideas === 1 ? "" : "s"}
            </span>
          )}
          {sessions > 0 && <span>{sessions} linked</span>}
        </span>
      )}
    </ListRow>
  );
}

function Ideas({
  roadmap,
  filter,
  onFilter,
  selected,
  onOpen,
  onNew,
  onFind,
}: {
  roadmap: RoadmapData;
  filter: IdeaStatus;
  onFilter: (status: IdeaStatus) => void;
  selected?: string;
  onOpen: (id: string) => void;
  onNew: () => void;
  onFind: () => void;
}) {
  if (!roadmap.ideas.length)
    return (
      <EmptyState
        placement="page"
        xstyle={styles.empty}
        icon={<IconLightbulb size={22} />}
        title="No ideas yet"
        action={
          <span {...stylex.props(styles.emptyActions)}>
            <Button variant="primary" onClick={onFind}>
              Find ideas
            </Button>
            <Button variant="soft" onClick={onNew}>
              Add an idea
            </Button>
          </span>
        }
      >
        Agents file customer wishes and product ideas here as they work, with
        the evidence behind them. Find ideas runs a pass over support, Slack and
        the product now.
      </EmptyState>
    );
  const titles = new Map(roadmap.initiatives.map((i) => [i.id, i.title]));
  const shown = rankIdeas(roadmap.ideas.filter((i) => i.status === filter));
  const count = (status: IdeaStatus) =>
    roadmap.ideas.filter((i) => i.status === status).length;
  return (
    <>
      <div {...stylex.props(styles.ideasBar)}>
        <Segmented
          label="Show ideas"
          size="sm"
          value={filter}
          onValueChange={(value) =>
            onFilter(IDEA_FILTERS.find((status) => status === value) ?? "new")
          }
        >
          {IDEA_FILTERS.map((status) => (
            <SegmentedOption key={status} value={status}>
              {IDEA_STATUS_LABELS[status]} {count(status) || ""}
            </SegmentedOption>
          ))}
        </Segmented>
        <span {...stylex.props(styles.spacer)} />
        <Button variant="ghost" icon={<IconPlus size={20} />} onClick={onNew}>
          Add idea
        </Button>
      </div>
      {shown.length ? (
        <ul {...stylex.props(styles.rows)}>
          {shown.map((idea) => {
            const last = idea.signals[idea.signals.length - 1];
            const when = lastSignalAt(idea) ?? idea.updatedAt;
            const plannedIn = idea.initiativeId
              ? titles.get(idea.initiativeId)
              : undefined;
            return (
              <li key={idea.id}>
                <ListRow
                  onClick={() => onOpen(idea.id)}
                  aria-label={`${idea.title}, ${asksLabel(idea)}`}
                  aria-current={idea.id === selected ? "true" : undefined}
                  className={cls(
                    styles.row,
                    idea.id === selected && styles.rowSelected,
                  )}
                >
                  <span {...stylex.props(styles.rowHead)}>
                    <span {...stylex.props(styles.rowTitle)}>{idea.title}</span>
                    <span {...stylex.props(styles.asks)}>
                      {asksLabel(idea)}
                    </span>
                  </span>
                  {(last || idea.problem) && (
                    <span {...stylex.props(styles.quote)}>
                      {last
                        ? `${last.who ? `${last.who}: ` : ""}“${last.text}”`
                        : idea.problem}
                    </span>
                  )}
                  <span {...stylex.props(styles.meta)}>
                    {[
                      sourcesLine(idea),
                      plannedIn ? `In ${plannedIn}` : null,
                      shortTime(when),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </ListRow>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState
          xstyle={styles.empty}
          icon={<IconFlag size={22} />}
          title={`No ${IDEA_STATUS_LABELS[filter].toLowerCase()} ideas`}
        />
      )}
    </>
  );
}
