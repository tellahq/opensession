import { useEffect, useState, type ReactNode } from "react";
import { Button } from "../../ui/button";
import {
  fetchLibrary,
  type LibraryEntry,
  type LibraryEntryType,
} from "../../lib/api/library";
import { BASE_PATH } from "../../lib/base";
import { BRANDS, displayName } from "../../brand-logos";
import { IconTile } from "../BrandTile";
import {
  IconBolt,
  IconChart,
  IconDollarCircle,
  IconCheckCircle,
  type IconComponent,
  IconInbox,
  IconListCircles,
  IconMail,
  IconMessages,
  IconMoon,
  IconNote,
  IconPlug,
  IconPullRequest,
  IconSearch,
  IconStack,
  IconStatusRing,
  IconWrench,
} from "../icons";
import type { MarkTone } from "../../lib/mark-tile";
import { GlyphTile } from "../GlyphTile";
import { SettingsHeader, SettingsHint, SettingsPanel } from "../../ui/settings";
import { Input } from "../../ui/input";
import { Badge } from "../../ui/badge";
import { EmptyState, InlineAlert, Skeleton, SkeletonBar } from "../../ui/state";
import * as stylex from "@stylexjs/stylex";
import { sx } from "../../ui/sx";
import {
  color,
  controlHeight,
  corner,
  radius,
  space,
  stroke,
  text,
  tracking,
  weight,
} from "../../ui/tokens.stylex";
import { settingsMedia } from "../../lib/settings.stylex";

// ── The library: one browsable catalog over the things this instance can be
// extended with. The server derives it (src/server/library.ts) from the
// recipes directory, the automation templates and the integration registry,
// so a new recipe file shows up here without an edit in this file.
//
// It reads as a gallery rather than a settings form: a grid of cards, each
// led by the mark of the thing it installs. A catalog is browsed before it is
// read, and a column of identical text rows gives a person nothing to aim at
// The tile is what makes "the GitHub one" findable without reading.
//
// Installing deliberately does NOT happen here: each type keeps the install
// path it already has (a config seed, a pre-filled create form, credentials in
// Setup), and the card links into it. The one exception is a core tool, whose
// switch is client state today; see the caveat rendered under that group. ──

// Tools, integrations and first-party connections have their own homes (the
// sidebar's menu and Settings → Connections), so the library lists only what
// is added from here.
const TYPE_ORDER: LibraryEntryType[] = ["automation", "package"];

const TYPE_LABELS: Record<LibraryEntryType, string> = {
  tool: "Tools",
  automation: "Automations",
  integration: "Integrations",
  connection: "Connections",
  package: "Packages",
};

const TYPE_BLURB: Record<LibraryEntryType, string> = {
  tool: "Tools appear in your sidebar.",
  automation: "A prompt on a schedule, an event or a webhook.",
  integration: "Outside systems this instance can listen to and act in.",
  connection: "First-party MCP servers maintained with Open Session.",
  // Listed once installed rather than browsed: installing a package mounts an
  // MCP server and adds text an agent reads, so the review that gates it
  // lives in the terminal. `opensession plugins add <owner/repo>`.
  package: "Installed from a git repository with the CLI.",
};

const FILTERS: { key: "all" | LibraryEntryType; label: string }[] = [
  { key: "all", label: "Everything" },
  { key: "tool", label: "Tools" },
  { key: "automation", label: "Automations" },
  { key: "integration", label: "Integrations" },
  { key: "connection", label: "Connections" },
  { key: "package", label: "Packages" },
];

type Glyph = { icon: IconComponent; tone: MarkTone };

/** Per tool, because a tool is a place in the app and its glyph is how the
 *  sidebar already names it. */
const TOOL_GLYPHS = new Map<string, Glyph>([
  ["tasks", { icon: IconListCircles, tone: "sky" }],
  ["plain", { icon: IconMail, tone: "orange" }],
  ["catchup", { icon: IconInbox, tone: "green" }],
  ["supporttinder", { icon: IconMessages, tone: "coral" }],
  ["reports", { icon: IconStack, tone: "indigo" }],
  ["analytics", { icon: IconChart, tone: "sky" }],
  ["chartmogul", { icon: IconDollarCircle, tone: "green" }],
]);

/**
 * An automation's glyph, read off what the job is about. Every automation is
 * a prompt on a trigger, so typed strictly they would all draw one bolt, and
 * a column of seventeen identical bolts is a column with nothing to aim at.
 * The word that names the job is the best signal available: a catalog is
 * scanned, and "the error one" is how someone looks for it.
 *
 * Order matters. "Production error sweep" contains both "production" and
 * "error"; the failure it watches is what it is about, so that rule comes
 * first.
 */
const JOB_GLYPHS: { match: RegExp; glyph: Glyph }[] = [
  {
    match: /error|health|monitor|uptime|incident|alarm/,
    glyph: { icon: IconStatusRing, tone: "coral" },
  },
  {
    match: /doc|changelog|spell|release note/,
    glyph: { icon: IconNote, tone: "indigo" },
  },
  { match: /test|flaky/, glyph: { icon: IconCheckCircle, tone: "green" } },
  {
    match: /support|ticket|recap|digest|rollup/,
    glyph: { icon: IconMessages, tone: "orange" },
  },
  {
    match: /dream|reflect|retro|nightly/,
    glyph: { icon: IconMoon, tone: "indigo" },
  },
  {
    match: /depend|cleanup|refactor|code/,
    glyph: { icon: IconWrench, tone: "green" },
  },
  {
    match: /\bpr\b|pull request|review|merge|branch/,
    glyph: { icon: IconPullRequest, tone: "sky" },
  },
];

const TYPE_GLYPHS: Record<LibraryEntryType, Glyph> = {
  tool: { icon: IconStack, tone: "sky" },
  automation: { icon: IconBolt, tone: "orange" },
  integration: { icon: IconPlug, tone: "green" },
  connection: { icon: IconPlug, tone: "sky" },
  package: { icon: IconStack, tone: "indigo" },
};

/** A service named in the entry's own name, for the entries that carry no
 *  `requires`, which is every automation TEMPLATE, most of the catalog. Only
 *  the name is searched: a description mentioning a repo called webapp
 *  is not a webapp automation. */
const BRAND_IN_NAME = new RegExp(`\\b(${Object.keys(BRANDS).join("|")})\\b`);

function brandFor(entry: LibraryEntry): string | undefined {
  if (entry.type === "integration") return entry.slug;
  const required = entry.requires?.find((id) => BRANDS[id]);
  if (required) return required;
  return BRAND_IN_NAME.exec(entry.name.toLowerCase())?.[1];
}

function glyphFor(entry: LibraryEntry): Glyph {
  const perTool = TOOL_GLYPHS.get(entry.slug);
  if (perTool) return perTool;
  if (entry.type === "automation") {
    const name = `${entry.slug} ${entry.name}`.toLowerCase();
    const job = JOB_GLYPHS.find((rule) => rule.match.test(name));
    if (job) return job.glyph;
  }
  return TYPE_GLYPHS[entry.type];
}

function EntryIcon({
  entry,
  size = 34,
}: {
  entry: LibraryEntry;
  size?: number;
}) {
  // An integration IS the service. An automation or tool that works in one is
  // best recognised by it too: "Stale PR monitor" under GitHub's mark says
  // what it touches faster than any wording of its description does.
  const brand = brandFor(entry);
  if (brand) return <IconTile name={brand} size={size} />;

  const glyph = glyphFor(entry);
  const Icon = glyph.icon;
  return <GlyphTile tone={glyph.tone} size={size} glyph={<Icon />} />;
}

function entryHref(entry: LibraryEntry): string {
  return /^https?:\/\//.test(entry.href)
    ? entry.href
    : `${BASE_PATH}${entry.href}`;
}

function EntryControl({ entry }: { entry: LibraryEntry }) {
  if (entry.installed)
    return (
      <Badge tone="success">
        {entry.type === "integration" ? "Enabled" : "Installed"}
      </Badge>
    );

  return (
    // A link, because every install path is a place (the automation form,
    // Setup), drawn as the default sm Button.
    <Button
      size="sm"
      xstyle={styles.addButton}
      render={<a href={entryHref(entry)} />}
    >
      {entry.install === "guided"
        ? "Set up"
        : entry.install === "draft"
          ? "Use"
          : "Add"}
    </Button>
  );
}

/**
 * The catalog on its way: a section under way, and the rows it will hold, in
 * the two-up grid they land in.
 *
 * The mark is drawn at the size `EntryIcon` takes, because it is what sets
 * where every title starts — leave it out and the whole column slides right
 * as the entries arrive. The search field above is deliberately not ghosted:
 * a control is not content, and a grey box where a field goes reads as a
 * field you have been shut out of.
 */
function CatalogSkeleton() {
  return (
    <Skeleton label="Loading the library" {...stylex.props(styles.ghost)}>
      <SkeletonBar width="22%" {...stylex.props(styles.ghostHeading)} />
      <div {...stylex.props(styles.catalog)}>
        <div {...stylex.props(styles.catalogGrid)}>
          {CATALOG_GHOST_ROWS.map((row) => (
            <div key={row.name} {...stylex.props(styles.entry)}>
              <SkeletonBar {...stylex.props(styles.ghostTile)} />
              <div {...stylex.props(styles.entryText)}>
                <SkeletonBar width={row.name} />
                <SkeletonBar line="supporting" width={row.description} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </Skeleton>
  );
}

/** Ragged, and a name always shorter than the line under it — see ui/state. */
const CATALOG_GHOST_ROWS = [
  { name: "38%", description: "76%" },
  { name: "26%", description: "58%" },
  { name: "44%", description: "69%" },
  { name: "31%", description: "83%" },
  { name: "35%", description: "62%" },
  { name: "23%", description: "74%" },
];

/**
 * A section's heading, over a rule that runs the width of what it names.
 *
 * This panel does not use `SettingsGroupLabel`. That label is a caption over a
 * filled card, and it is the card's own edge that says where the group starts
 * and ends. These rows carry no fill, so nothing else here divides the page,
 * and a 13px faint caption over 17 unfenced rows is not a division. It takes
 * the in-page heading the PR list and Setup already use.
 */
function SectionHeading({
  children,
  count,
}: {
  children: ReactNode;
  count?: number;
}) {
  return (
    <div {...stylex.props(styles.groupHead)}>
      <h2 {...stylex.props(styles.groupTitle)}>{children}</h2>
      {count != null && (
        <span {...stylex.props(styles.groupCount)}>{count}</span>
      )}
    </div>
  );
}

function EntryCard({ entry }: { entry: LibraryEntry }) {
  return (
    // No fill. A card per entry stacks a plate on a plate on the page, and at
    // two dozen entries the page reads as boxes rather than as things you can
    // add. The mark carries the row, and the gutter between the columns is
    // what separates one from the next.
    <div {...stylex.props(styles.entry)}>
      <EntryIcon entry={entry} size={36} />
      <div {...stylex.props(styles.entryText)}>
        {/* No "Template" chip: a template's "Use" button already says it
            opens a form to edit rather than installing, and on a phone the
            chip cut the name to a few words. */}
        <div {...sx(styles.entryName, "settings-title")}>{entry.name}</div>
        <div {...stylex.props(styles.entryDescription)}>
          {entry.description}
          {entry.requires?.length
            ? ` Needs ${entry.requires.map(displayName).join(" and ")}.`
            : ""}
        </div>
      </div>
      <EntryControl entry={entry} />
    </div>
  );
}

export function LibraryPanel() {
  const [entries, setEntries] = useState<LibraryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let alive = true;
    fetchLibrary()
      .then((list) => alive && setEntries(list))
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, []);

  const groups = (() => {
    const needle = query.trim().toLowerCase();
    const matched = (entries || []).filter(
      (entry) =>
        !needle ||
        entry.name.toLowerCase().includes(needle) ||
        entry.description.toLowerCase().includes(needle) ||
        entry.category.toLowerCase().includes(needle),
    );
    return TYPE_ORDER.map((type) => ({
      type,
      entries: matched.filter((entry) => entry.type === type),
    })).filter((group) => group.entries.length > 0);
  })();

  const header = <SettingsHeader title="Library" />;

  if (error)
    return (
      <SettingsPanel {...stylex.props(styles.widePanel)}>
        {header}
        <InlineAlert>{error}</InlineAlert>
      </SettingsPanel>
    );

  if (!entries)
    return (
      <SettingsPanel {...stylex.props(styles.widePanel)}>
        {header}
        <CatalogSkeleton />
      </SettingsPanel>
    );

  return (
    <SettingsPanel {...stylex.props(styles.widePanel)}>
      {header}
      <div {...stylex.props(styles.search)}>
        <Input
          placeholder="Search the library"
          aria-label="Search the library"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {groups.length === 0 && (
        <EmptyState
          placement="page"
          icon={<IconSearch size={22} />}
          title="No matches"
        >
          Nothing in the library matches that.
        </EmptyState>
      )}

      {groups.map((group) => (
        <section key={group.type} {...stylex.props(styles.group)}>
          <SectionHeading count={group.entries.length}>
            {TYPE_LABELS[group.type]}
          </SectionHeading>
          {/* Two up where the column is wide enough for a row to hold a
					    readable description, one up otherwise. The measure is the
					    CONTAINER's, not the window's: this panel sits beside the
					    settings nav. */}
          <div {...stylex.props(styles.catalog)}>
            <div {...stylex.props(styles.catalogGrid)}>
              {group.entries.map((entry) => (
                <EntryCard key={entry.id} entry={entry} />
              ))}
            </div>
          </div>
          <SettingsHint {...stylex.props(styles.hint)}>
            {TYPE_BLURB[group.type]}
          </SettingsHint>
        </section>
      ))}
    </SettingsPanel>
  );
}

const styles = stylex.create({
  group: { marginTop: space.s40, paddingInline: space.s20 },
  addButton: {
    flexShrink: 0,
  },
  ghost: {
    marginTop: space.s40,
    paddingInline: space.s20,
  },
  ghostHeading: {
    marginBottom: space.s16,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderColor: color.divider,
    paddingBottom: space.s12,
    // Over SkeletonBar's own value (settingsMedia.over).
    height: { default: null, [settingsMedia.over]: space.s16 },
  },
  catalog: {
    containerType: "inline-size",
  },
  catalogGrid: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(1, minmax(0, 1fr))",
      [settingsMedia.libraryWide]: "repeat(2, minmax(0, 1fr))",
    },
    columnGap: space.s48,
  },
  entry: {
    display: "flex",
    alignItems: "center",
    gap: space.s14,
    paddingBlock: space.s14,
  },
  ghostTile: {
    width: controlHeight.lg,
    flexShrink: 0,
    ["cornerShape"]: corner.squircle,
    // Over SkeletonBar's own value (settingsMedia.over).
    height: { default: null, [settingsMedia.over]: controlHeight.lg },
    borderRadius: { default: null, [settingsMedia.over]: radius.control },
  },
  entryText: {
    minWidth: 0,
    flex: 1,
  },
  groupHead: {
    marginBottom: space.s4,
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: space.s12,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderColor: color.divider,
    paddingBottom: space.s12,
  },
  groupTitle: {
    margin: 0,
    fontSize: text.sectionTitle,
    fontWeight: weight.title,
    letterSpacing: tracking.tight,
    color: color.fg,
  },
  groupCount: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  entryName: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    color: color.fg,
  },
  entryDescription: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  widePanel: {
    // Over SettingsPanel's own value (settingsMedia.over).
    maxWidth: { default: null, [settingsMedia.over]: "none" },
  },
  search: {
    paddingInline: space.s20,
  },
  hint: {
    // Over SettingsHint's own values (settingsMedia.over).
    marginTop: { default: null, [settingsMedia.over]: space.s16 },
    paddingInline: { default: null, [settingsMedia.over]: 0 },
  },
});
