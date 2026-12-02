import { useContext, useEffect, useState } from "react";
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
  IconHub,
  IconFlag,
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
  IconStack,
  IconStatusRing,
  IconWrench,
} from "../icons";
import type { MarkTone } from "../../lib/mark-tile";
import { GlyphTile } from "../GlyphTile";
import {
  SettingCard,
  SettingCardSkeleton,
  SettingRow,
  SettingRowDescription,
  SettingRowText,
  SettingRowTitle,
  SettingsAsPage,
  SettingsGroupLabel,
  SettingsHeader,
  SettingsHint,
  SettingsPanel,
} from "../../ui/settings";
import { Input } from "../../ui/input";
import { Badge } from "../../ui/badge";
import { EmptyState, InlineAlert } from "../../ui/state";
import * as stylex from "@stylexjs/stylex";
import { geometry, space } from "../../ui/tokens.stylex";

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
  ["mcpanalytics", { icon: IconHub, tone: "indigo" }],
  ["roadmap", { icon: IconFlag, tone: "violet" }],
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
/** One catalog entry: its mark, name and what it does, and how to add it.
 *  A settings row, so the catalog lists the way every other Library list
 *  does (Memory, Repositories): rows divided by inset rules, flat on a
 *  Library page and on a plate in Settings. */
function EntryRow({ entry }: { entry: LibraryEntry }) {
  return (
    <SettingRow xstyle={styles.entry}>
      <EntryIcon entry={entry} size={32} />
      <SettingRowText>
        {/* No "Template" chip: a template's "Use" button already says it
            opens a form to edit rather than installing, and on a phone the
            chip cut the name to a few words. */}
        <SettingRowTitle>{entry.name}</SettingRowTitle>
        <SettingRowDescription>
          {entry.description}
          {entry.requires?.length
            ? ` Needs ${entry.requires.map(displayName).join(" and ")}.`
            : ""}
        </SettingRowDescription>
      </SettingRowText>
      <EntryControl entry={entry} />
    </SettingRow>
  );
}

export function LibraryPanel({
  title = "Library",
}: {
  /** The new layout's Library lists this page as Skills. */
  title?: string;
} = {}) {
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

  const asPage = useContext(SettingsAsPage);
  const search = (
    <Input
      placeholder="Search the library"
      aria-label="Search the library"
      value={query}
      onChange={(e) => setQuery(e.target.value)}
      xstyle={asPage && styles.searchInHeader}
    />
  );
  // As a page the search sits in the header row, as every page's controls
  // do; in Settings it leads the list.
  const header = (
    <SettingsHeader
      title={title}
      count={entries?.length ?? null}
      controls={entries && search}
    />
  );

  if (error)
    return (
      <SettingsPanel>
        {header}
        <InlineAlert>{error}</InlineAlert>
      </SettingsPanel>
    );

  if (!entries)
    return (
      <SettingsPanel>
        {header}
        <SettingCardSkeleton rows={6} icon={32} label="Loading the library" />
      </SettingsPanel>
    );

  return (
    <SettingsPanel>
      {header}
      {!asPage && <div {...stylex.props(styles.search)}>{search}</div>}

      {groups.length === 0 && (
        <EmptyState placement="page" title="Nothing matches that">
          Try another word, or clear the search.
        </EmptyState>
      )}

      {groups.map((group) => (
        <section key={group.type}>
          <SettingsGroupLabel count={group.entries.length}>
            {TYPE_LABELS[group.type]}
          </SettingsGroupLabel>
          <SettingCard>
            {group.entries.map((entry) => (
              <EntryRow key={entry.id} entry={entry} />
            ))}
          </SettingCard>
          <SettingsHint>{TYPE_BLURB[group.type]}</SettingsHint>
        </section>
      ))}
    </SettingsPanel>
  );
}

const styles = stylex.create({
  addButton: {
    flexShrink: 0,
  },
  // The mark and the text, and the control, each centred on the row.
  entry: { flexWrap: "nowrap", columnGap: space.s12 },
  search: {
    marginBottom: space.s8,
    paddingInline: space.s20,
  },
  // In the header row the field takes the free width up to a measure.
  searchInHeader: { maxWidth: geometry.pageSearch },
});
