import * as stylex from "@stylexjs/stylex";
import { markdownStyles } from "../lib/markdown-classes";
import type { ReactNode } from "react";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  HEALTH_LABELS,
  HORIZON_LABELS,
  IDEA_STATUS_LABELS,
  initiativesIn,
  lastSignalAt,
  productName,
  rankIdeas,
  roadmapDirectionPrompt,
  roadmapScoutPrompt,
  type IdeaStatus,
  type Initiative,
  type ProductScope,
  type Roadmap as RoadmapData,
  type RoadmapDirection,
  type RoadmapHorizon,
  type RoadmapProduct,
} from "../../shared/roadmap";
import { useIsPhone } from "../hooks/useIsPhone";
import { fetchRoadmap, saveDirection } from "../lib/api/roadmap";
import type { Route } from "../lib/app-route";
import { docTitle } from "../lib/brand";
import { errorMessage } from "../lib/error-message";
import { renderMarkdown } from "../lib/markdown";
import type { PageAskRequest } from "../lib/page-ask";
import {
  asksLabel,
  plainText,
  readRoadmapHeaderMemo,
  readRoadmapScope,
  saveRoadmapHeaderMemo,
  saveRoadmapScope,
  scopeLabel,
  scopeProduct,
  scopedRoadmap,
  selectionKind,
  sourcesLine,
  type RoadmapTab,
} from "../lib/roadmap-view";
import { prListStyles } from "../lib/pr-list-classes";
import { prListScale } from "../lib/prs.stylex";
import { roadmapGeometry } from "../lib/roadmap.stylex";
import { shortTime } from "../lib/time";
import type { WSServerMessage } from "../lib/types";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Textarea } from "../ui/input";
import { ListRow } from "../ui/list-row";
import { Menu } from "../ui/menu";
import { Page } from "../ui/page";
import { Segmented, SegmentedOption } from "../ui/segmented";
import { focusStyles } from "../ui/focus-styles";
import { EmptyState, InlineAlert, ListSkeleton } from "../ui/state";
import type { Styles } from "../ui/sx";
import { toast } from "../ui/toast";
import {
  color,
  controlHeight,
  leading,
  media,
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
import { UserAvatar } from "./UserAvatar";
import { IdeaDetail, InitiativeDetail } from "./roadmap/RoadmapDetail";
import {
  IdeaDialog,
  InitiativeDialog,
  ProductDialog,
} from "./roadmap/RoadmapDialogs";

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
  grow: { flex: 1 },
  state: { marginInline: "auto", marginTop: space.s48 },
  // Every block of the plan is a section of the page in the Pull requests
  // list's idiom (lib/pr-list-classes.ts): a heading at the section size,
  // then rows on the page divided by inset hairlines. No plates.
  sections: {
    marginInline: prListScale.listOutdent,
    display: "flex",
    flexDirection: "column",
    gap: { default: space.s40, [media.phone]: space.s32 },
  },
  sectionHead: { alignItems: "center", minHeight: controlHeight.md },
  sectionCount: {
    fontSize: text.sectionTitle,
    fontWeight: weight.regular,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  sectionMeta: {
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
  sectionEnd: { marginInlineStart: "auto", display: "flex", gap: space.s4 },
  // The direction reads as the page's opening prose: no fill, clamped to its
  // first lines until opened.
  directionBody: {
    paddingInline: space.s12,
    fontSize: text.body,
    lineHeight: leading.relaxed,
    color: color.fg,
  },
  directionClamp: {
    maxHeight: roadmapGeometry.directionClamp,
    overflow: "hidden",
    maskImage: `linear-gradient(to bottom, ${color.mask} 0%, ${color.mask} 55%, transparent 100%)`,
  },
  directionMore: { marginInlineStart: space.s2, marginTop: space.s4 },
  directionEmpty: {
    margin: 0,
    paddingInline: space.s12,
    fontSize: text.body,
    color: color.dim,
  },
  directionActions: {
    marginTop: space.s12,
    paddingInline: space.s12,
    display: "flex",
    flexWrap: "wrap",
    gap: space.s8,
  },
  editor: { width: "100%" },
  empty: { marginInline: "auto", maxWidth: roadmapGeometry.emptyWidth },
  emptyActions: {
    marginTop: space.s16,
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: space.s8,
  },
  sectionEmpty: {
    paddingInline: space.s12,
    paddingBlock: space.s6,
    fontSize: text.label,
    color: color.faint,
  },
  // A row: the PR list's row with the roadmap's own columns (glyph, face,
  // title over its gist, what it is at).
  row: {
    gridTemplateColumns: roadmapGeometry.rowColumns,
    alignItems: "start",
    rowGap: space.s2,
  },
  rowSelected: {
    backgroundColor: color.selected,
    "::after": { opacity: 0 },
  },
  glyph: {
    display: "flex",
    alignItems: "center",
    height: roadmapGeometry.rowLine,
    color: color.faint,
  },
  face: {
    display: "flex",
    alignItems: "center",
    height: roadmapGeometry.rowLine,
  },
  onTrack: { color: color.green },
  atRisk: { color: color.yellow },
  offTrack: { color: color.red },
  done: { color: color.green },
  title: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.itemTitle,
    lineHeight: roadmapGeometry.rowLine,
    fontWeight: weight.medium,
    color: color.fg,
  },
  titleDone: { fontWeight: weight.regular, color: color.dim },
  // The gist runs under the title and the trailing words, on the row's
  // second line.
  gist: {
    gridColumn: "3 / -1",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    lineHeight: leading.snug,
    color: color.faint,
  },
  trail: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: space.s12,
    height: roadmapGeometry.rowLine,
    fontSize: text.label,
    color: color.faint,
    whiteSpace: "nowrap",
    fontVariantNumeric: "tabular-nums",
  },
  // The phone keeps only the one word that says how it is going.
  trailExtra: { display: { default: null, [media.phone]: "none" } },
  product: { fontWeight: weight.strong, color: color.dim },
  asks: { fontWeight: weight.strong, color: color.accentInk },
  // Ideas
  ideasBar: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s12,
    marginBottom: space.s8,
  },
  spacer: { flex: 1 },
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
  const [scope, setScopeState] = useState<ProductScope>(readRoadmapScope);
  const [productDialog, setProductDialog] = useState<
    RoadmapProduct | "new" | null
  >(null);
  const setScope = (next: ProductScope) => {
    setScopeState(next);
    saveRoadmapScope(next);
  };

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

  // A product picked here that has since been deleted reads as All.
  const active: ProductScope =
    roadmap &&
    scope !== "all" &&
    scope !== "company" &&
    !roadmap.products.some((p) => p.id === scope)
      ? "all"
      : scope;
  const view = roadmap ? scopedRoadmap(roadmap, active) : null;
  const product = roadmap ? scopeProduct(roadmap, active) : undefined;
  // Under All, each card says which product it is for.
  const productOf =
    roadmap && active === "all" && roadmap.products.length
      ? (id?: string) => productName(roadmap, id)
      : undefined;
  const findIdeas = () => onAsk({ prompt: roadmapScoutPrompt(product) });
  const kind = selectionKind(selected);
  const initiative =
    kind === "initiative"
      ? roadmap?.initiatives.find((i) => i.id === selected)
      : undefined;
  const idea =
    kind === "idea" ? roadmap?.ideas.find((i) => i.id === selected) : undefined;
  // An open initiative or idea narrows the header: its actions go short.
  const compact = phone || !!initiative || !!idea;
  const newIdeas = view
    ? view.ideas.filter((i) => i.status === "new").length
    : null;
  // The header's words from the last visit stand in while the roadmap loads
  // (lib/roadmap-view.ts RoadmapHeaderMemo), so nothing in it moves when the
  // data lands.
  const [headerMemo] = useState(() => readRoadmapHeaderMemo(scope));
  const shownScopeLabel = roadmap ? scopeLabel(roadmap, active) : null;
  useEffect(() => {
    if (shownScopeLabel === null || newIdeas === null) return;
    saveRoadmapHeaderMemo(active, {
      scopeLabel: shownScopeLabel,
      newIdeas,
    });
  }, [active, shownScopeLabel, newIdeas]);
  const ideasCount = newIdeas ?? headerMemo.newIdeas;

  return (
    <div {...stylex.props(styles.page)}>
      <Page
        title="Roadmap"
        controls={
          <div {...stylex.props(styles.actions)}>
            {roadmap ? (
              <ProductMenu
                roadmap={roadmap}
                scope={active}
                onScope={setScope}
                onNew={() => setProductDialog("new")}
                onEdit={setProductDialog}
              />
            ) : (
              <Button variant="ghost" size="sm" caret disabled>
                {headerMemo.scopeLabel}
              </Button>
            )}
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
                {ideasCount ? ` ${ideasCount}` : ""}
              </SegmentedOption>
            </Segmented>
          </div>
        }
        action={
          <div {...stylex.props(styles.actions)}>
            <Tooltip label="Start a session that gathers ideas from customers, the team and the product">
              <Button
                variant="soft"
                icon={<IconSparkle size={20} />}
                onClick={findIdeas}
              >
                {compact ? "Find" : "Find ideas"}
              </Button>
            </Tooltip>
            <PinToSidebarButton
              page="roadmap"
              name="Roadmap"
              compact={compact}
            />
          </div>
        }
      >
        {error && !roadmap ? (
          <InlineAlert appearance="plain" xstyle={styles.state}>
            {error}
          </InlineAlert>
        ) : !roadmap || !view ? (
          <ListSkeleton rows={6} />
        ) : tab === "plan" ? (
          <Plan
            roadmap={view}
            direction={product ? product.direction : roadmap.direction}
            directionLabel={
              product
                ? `${product.name} direction`
                : roadmap.products.length
                  ? "Company direction"
                  : "Direction"
            }
            directionProduct={product}
            productOf={productOf}
            selected={selected}
            onOpen={(id) => open("plan", id)}
            onCreate={setCreating}
            onDraftDirection={() =>
              onAsk({ prompt: roadmapDirectionPrompt(product) })
            }
            onSaved={load}
          />
        ) : (
          <Ideas
            roadmap={view}
            productOf={productOf}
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
        products={roadmap?.products ?? []}
        defaultProduct={product?.id}
        onOpenChange={(next) => !next && setCreating(null)}
        onSaved={(saved) => {
          void load();
          open("plan", saved.id);
        }}
      />
      <IdeaDialog
        open={newIdea}
        onOpenChange={setNewIdea}
        products={roadmap?.products ?? []}
        defaultProduct={product?.id}
        onSaved={(saved) => {
          void load();
          open("ideas", saved.id);
        }}
      />
      <ProductDialog
        open={productDialog !== null}
        product={
          productDialog === "new" ? undefined : (productDialog ?? undefined)
        }
        onOpenChange={(next) => !next && setProductDialog(null)}
        onSaved={(saved) => {
          void load();
          setScope(saved.id);
        }}
        onDeleted={() => {
          void load();
          setScope("all");
        }}
      />
    </div>
  );
}

/** Which part of the roadmap the page shows: every product, the company
 *  level, or one product, with a way to add or edit a product. */
function ProductMenu({
  roadmap,
  scope,
  onScope,
  onNew,
  onEdit,
}: {
  roadmap: RoadmapData;
  scope: ProductScope;
  onScope: (scope: ProductScope) => void;
  onNew: () => void;
  onEdit: (product: RoadmapProduct) => void;
}) {
  const label = scopeLabel(roadmap, scope);
  const current = scopeProduct(roadmap, scope);
  const choices: { value: ProductScope; label: string }[] = [
    { value: "all", label: "All products" },
    { value: "company", label: "Company" },
    ...roadmap.products.map((p) => ({ value: p.id, label: p.name })),
  ];
  return (
    <Menu.Root>
      <Menu.Trigger
        render={
          <Button
            variant="ghost"
            size="sm"
            caret
            aria-label={`Product, ${label}`}
          >
            {label}
          </Button>
        }
      />
      <Menu.Popup align="start">
        <Menu.RadioGroup
          value={scope}
          onValueChange={(next) => {
            const pick = choices.find((c) => c.value === next);
            if (pick) onScope(pick.value);
          }}
        >
          {choices.map((choice) => (
            <Menu.RadioItem
              key={choice.value}
              value={choice.value}
              closeOnClick
            >
              <span {...stylex.props(styles.grow)}>{choice.label}</span>
              <Menu.Check on={scope === choice.value} />
            </Menu.RadioItem>
          ))}
        </Menu.RadioGroup>
        <Menu.Separator />
        {current && (
          <Menu.Item onClick={() => onEdit(current)}>
            Edit {current.name}…
          </Menu.Item>
        )}
        <Menu.Item onClick={onNew}>New product…</Menu.Item>
      </Menu.Popup>
    </Menu.Root>
  );
}

function Plan({
  roadmap,
  direction,
  directionLabel,
  directionProduct,
  productOf,
  selected,
  onOpen,
  onCreate,
  onDraftDirection,
  onSaved,
}: {
  roadmap: RoadmapData;
  direction: RoadmapDirection;
  directionLabel: string;
  /** Set when the direction shown is this product's. */
  directionProduct?: RoadmapProduct;
  /** Names an item's product, when the page shows every product. */
  productOf?: (id?: string) => string;
  selected?: string;
  onOpen: (id: string) => void;
  onCreate: (horizon: RoadmapHorizon) => void;
  onDraftDirection: () => void;
  onSaved: () => void;
}) {
  const done = initiativesIn(roadmap, "done").slice().reverse();
  return (
    <div {...stylex.props(styles.sections)}>
      <Direction
        // A different direction starts out of edit mode.
        key={directionProduct?.id ?? "company"}
        label={directionLabel}
        product={directionProduct}
        text={direction.text}
        updatedBy={direction.updatedBy}
        updatedAt={direction.updatedAt}
        onDraft={onDraftDirection}
        onSaved={onSaved}
      />
      {BOARD.map((horizon) => (
        <Horizon
          key={horizon}
          horizon={horizon}
          roadmap={roadmap}
          productOf={productOf}
          selected={selected}
          onOpen={onOpen}
          onCreate={() => onCreate(horizon)}
        />
      ))}
      {done.length > 0 && (
        <section aria-label="Done">
          <SectionHead title="Done" count={done.length} />
          <div>
            {done.map((item) => (
              <ListRow
                key={item.id}
                variant="bare"
                onClick={() => onOpen(item.id)}
                aria-current={item.id === selected ? "true" : undefined}
                xstyle={rowStyle(item.id === selected)}
              >
                <span {...stylex.props(styles.glyph, styles.done)}>
                  <IconCheckCircle size={20} />
                </span>
                <Owner name={item.owner} />
                <span {...stylex.props(styles.title, styles.titleDone)}>
                  {item.title}
                </span>
                <span {...stylex.props(styles.trail)}>
                  {item.completedAt ? shortTime(item.completedAt) : null}
                </span>
              </ListRow>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/** The PR list's row (lib/pr-list-classes.ts) on the roadmap's columns. */
function rowStyle(selected: boolean): Styles {
  return [
    prListStyles.row,
    focusStyles.ring,
    styles.row,
    selected && styles.rowSelected,
  ];
}

/** A section's heading: the Pull requests page's state heading, a faint
 *  count or note after it, and the section's own actions at the far end. */
function SectionHead({
  title,
  count,
  note,
  children,
}: {
  title: string;
  count?: number;
  note?: string;
  children?: ReactNode;
}) {
  return (
    <h2 {...stylex.props(prListStyles.sectionLabel, styles.sectionHead)}>
      {title}
      {count ? (
        <span {...stylex.props(styles.sectionCount)}>{count}</span>
      ) : null}
      {note && <span {...stylex.props(styles.sectionMeta)}>{note}</span>}
      {children && <span {...stylex.props(styles.sectionEnd)}>{children}</span>}
    </h2>
  );
}

/** Who owns a row, as the PR list shows an author; a blank keeps the
 *  column. */
function Owner({ name }: { name?: string }) {
  return (
    <span {...stylex.props(styles.face)}>
      {name ? <UserAvatar name={name} size={20} title={name} /> : null}
    </span>
  );
}

function Direction({
  label,
  product,
  text: value,
  updatedBy,
  updatedAt,
  onDraft,
  onSaved,
}: {
  label: string;
  product?: RoadmapProduct;
  text: string;
  updatedBy?: string;
  updatedAt?: string;
  onDraft: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState(false);
  // Whether the clamp hides anything, measured while it is clamped.
  const [long, setLong] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el || expanded) return;
    const measure = () => setLong(el.scrollHeight > el.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [value, expanded, draft]);
  const save = async () => {
    if (draft === null) return;
    setSaving(true);
    await saveDirection(draft, product?.id)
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
    <section aria-label={label}>
      <SectionHead
        title={label}
        note={
          value && updatedBy && updatedAt && draft === null
            ? `${updatedBy} · ${shortTime(updatedAt)}`
            : undefined
        }
      >
        {value && draft === null && (
          <Button variant="ghost" size="sm" onClick={() => setDraft(value)}>
            Edit
          </Button>
        )}
      </SectionHead>
      {draft !== null ? (
        <>
          <div {...stylex.props(styles.directionBody)}>
            <Textarea
              aria-label={label}
              autoFocus
              rows={10}
              value={draft}
              placeholder={
                product
                  ? `Where ${product.name} is going, who it serves, and what it will and won't focus on.`
                  : "Where the company is going, who it serves, and what it will and won't focus on."
              }
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void save();
                if (e.key === "Escape") setDraft(null);
              }}
              xstyle={styles.editor}
            />
          </div>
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
        <>
          <div
            ref={bodyRef}
            {...stylex.props(
              styles.directionBody,
              !expanded && styles.directionClamp,
            )}
          >
            <MarkdownBody
              html={renderMarkdown(value)}
              // `markdown` is the prose stylesheet's hook (styles/base.css).
              className={cn("markdown", cls(markdownStyles.root))}
            />
          </div>
          {(long || expanded) && (
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
              xstyle={styles.directionMore}
            >
              {expanded ? "Show less" : "Show more"}
            </Button>
          )}
        </>
      ) : (
        <>
          <p {...stylex.props(styles.directionEmpty)}>
            {product
              ? `Write where ${product.name} is going. Sessions in its repositories read it beside the company direction.`
              : "Write where the company is going. Every session reads it, so agents can weigh their work against it."}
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

function Horizon({
  horizon,
  roadmap,
  productOf,
  selected,
  onOpen,
  onCreate,
}: {
  horizon: RoadmapHorizon;
  roadmap: RoadmapData;
  productOf?: (id?: string) => string;
  selected?: string;
  onOpen: (id: string) => void;
  onCreate: () => void;
}) {
  const items = initiativesIn(roadmap, horizon);
  const label = HORIZON_LABELS[horizon];
  return (
    <section aria-label={label}>
      <SectionHead title={label} count={items.length}>
        <Tooltip label={`New initiative in ${label}`}>
          <Button
            variant="ghost"
            size="sm"
            icon={<IconPlus size={20} />}
            aria-label={`New initiative in ${label}`}
            onClick={onCreate}
          />
        </Tooltip>
      </SectionHead>
      {items.length ? (
        <div>
          {items.map((item) => (
            <InitiativeRow
              key={item.id}
              initiative={item}
              product={productOf?.(item.product)}
              selected={item.id === selected}
              onOpen={() => onOpen(item.id)}
            />
          ))}
        </div>
      ) : (
        <div {...stylex.props(styles.sectionEmpty)}>Nothing here yet</div>
      )}
    </section>
  );
}

const HEALTH_INK = {
  "on-track": styles.onTrack,
  "at-risk": styles.atRisk,
  "off-track": styles.offTrack,
} as const;

function InitiativeRow({
  initiative,
  product,
  selected,
  onOpen,
}: {
  initiative: Initiative;
  /** The product's name, under All. */
  product?: string;
  selected: boolean;
  onOpen: () => void;
}) {
  const gist = plainText(initiative.summary);
  const health = initiative.health;
  return (
    <ListRow
      variant="bare"
      onClick={onOpen}
      aria-current={selected ? "true" : undefined}
      xstyle={rowStyle(selected)}
    >
      <span {...stylex.props(styles.glyph, health && HEALTH_INK[health])}>
        <IconFlag size={20} />
      </span>
      <Owner name={initiative.owner} />
      <span {...stylex.props(styles.title)}>{initiative.title}</span>
      <span {...stylex.props(styles.trail)}>
        {product && (
          <span {...stylex.props(styles.product, styles.trailExtra)}>
            {product}
          </span>
        )}
        {initiative.target && (
          <span {...stylex.props(styles.trailExtra)}>{initiative.target}</span>
        )}
        {health && (
          <span {...stylex.props(HEALTH_INK[health])}>
            {HEALTH_LABELS[health]}
          </span>
        )}
      </span>
      {gist && <span {...stylex.props(styles.gist)}>{gist}</span>}
    </ListRow>
  );
}

function Ideas({
  roadmap,
  productOf,
  filter,
  onFilter,
  selected,
  onOpen,
  onNew,
  onFind,
}: {
  roadmap: RoadmapData;
  /** Names an idea's product, when the page shows every product. */
  productOf?: (id?: string) => string;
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
    <div {...stylex.props(styles.sections)}>
      <section aria-label="Ideas">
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
          <div>
            {shown.map((idea) => {
              const last = idea.signals[idea.signals.length - 1];
              const when = lastSignalAt(idea) ?? idea.updatedAt;
              const plannedIn = idea.initiativeId
                ? titles.get(idea.initiativeId)
                : undefined;
              const product = productOf?.(idea.product);
              const line = [
                plannedIn ? `In ${plannedIn}` : null,
                last
                  ? `${last.who ? `${last.who}: ` : ""}“${last.text}”`
                  : idea.problem,
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <ListRow
                  key={idea.id}
                  variant="bare"
                  onClick={() => onOpen(idea.id)}
                  aria-label={`${idea.title}, ${asksLabel(idea)}`}
                  aria-current={idea.id === selected ? "true" : undefined}
                  xstyle={rowStyle(idea.id === selected)}
                >
                  <span {...stylex.props(styles.glyph)}>
                    <IconLightbulb size={20} />
                  </span>
                  <Owner name={last?.who} />
                  <span {...stylex.props(styles.title)}>{idea.title}</span>
                  <span {...stylex.props(styles.trail)}>
                    {product && (
                      <span
                        {...stylex.props(styles.product, styles.trailExtra)}
                      >
                        {product}
                      </span>
                    )}
                    <span {...stylex.props(styles.trailExtra)}>
                      {[sourcesLine(idea), shortTime(when)]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    <span {...stylex.props(styles.asks)}>
                      {asksLabel(idea)}
                    </span>
                  </span>
                  {line && <span {...stylex.props(styles.gist)}>{line}</span>}
                </ListRow>
              );
            })}
          </div>
        ) : (
          <EmptyState
            xstyle={styles.empty}
            icon={<IconFlag size={22} />}
            title={`No ${IDEA_STATUS_LABELS[filter].toLowerCase()} ideas`}
          />
        )}
      </section>
    </div>
  );
}
