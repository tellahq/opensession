import * as stylex from "@stylexjs/stylex";
import { channelPage } from "../../lib/channel-page";
import { focusStyles } from "../../ui/focus-styles";
import { classString } from "../../ui/sx";
import {
  color,
  controlHeight,
  media,
  radius,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { channelScale } from "../../lib/channels.stylex";
import { useEffect, useState } from "react";
import { isSearchTab, type Route, type SearchTab } from "../../lib/app-route";
import {
  searchMessages,
  type SearchResult,
  type SearchResultsPage,
} from "../../lib/api/slack-channels";
import {
  groupSearchResults,
  hasSearchToken,
  SEARCH_DATES,
  searchDateOf,
  searchFromOf,
  searchInOf,
  splitSearchQuery,
  searchLabel,
  hasSearchFilters,
  withoutSearchFilters,
  joinSearchQuery,
  withSearchIn,
  withSearchFrom,
  toggleSearchToken,
  withSearchDate,
} from "../../lib/channel-search";
import { Menu } from "../../ui/menu";
import { Combobox } from "../../ui/combobox";
import { fetchSlackUsers } from "../../lib/api/shipped-changes";
import type { SlackMentionUser } from "../../../shared/slack-mentions";
import { jumpKey, requestJump } from "../../lib/channel-jump";
import { errorMessage } from "../../lib/error-message";
import {
  conversationLabel,
  useSlackConversations,
} from "../../lib/slack-conversations";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { ListRow } from "../../ui/list-row";
import { Page } from "../../ui/page";
import { Segmented, SegmentedOption } from "../../ui/segmented";
import { EmptyState, InlineAlert, ListSkeleton } from "../../ui/state";
import { IconCheck, IconClock, IconSearch } from "../icons";
import {
  clearRecentSearches,
  rememberSearch,
  useRecentSearches,
} from "../../lib/channel-recent-searches";
import { ChannelMessageRow } from "./ChannelMessageRow";
import { FileSearchResults } from "./FileSearchResults";
import { PeopleSearchResults } from "./PeopleSearchResults";
import { ChannelSearchResults } from "./ChannelSearchResults";
import { UnderlineTabs } from "../../ui/tabs";
import { ConversationGlyph } from "./ConversationList";

type Navigate = (route: Route, opts?: { replace?: boolean }) => void;
type Sort = "score" | "timestamp";

const SEARCH_GLYPH = <IconSearch size={22} />;

/**
 * Search: Slack's message search as the person, from the field at the top.
 * Matches are grouped by conversation, best first or newest first, and each
 * opens its conversation (or thread) at the message.
 */
const ONLY_SCOPE = /^in:\S+$/;
const CLOCK_GLYPH = <IconClock size={20} />;
const ON_GLYPH = <IconCheck size={20} />;

/** Slack's one-tap filters, each a modifier in the query. */
const TOGGLES: readonly {
  token: string;
  label: string;
  /** Narrows messages only, so the Files tab leaves it out. */
  messagesOnly?: boolean;
}[] = [
  { token: "from:me", label: "From me" },
  { token: "has:link", label: "Has link", messagesOnly: true },
  { token: "is:thread", label: "In threads", messagesOnly: true },
];

export function SearchPage({
  query,
  tab,
  navigate,
}: {
  query?: string;
  /** Files, Channels or People; Messages when absent. */
  tab?: SearchTab;
  navigate: Navigate;
}) {
  // The field holds the words; a person or channel picked from a chip
  // stays on the chip, and joins the words again on search.
  const parts = splitSearchQuery(query ?? "");
  const [draft, setDraft] = useState(parts.text);
  const [sort, setSort] = useState<Sort>("score");
  // Slack's tabs over the same words, kept in the path so Back returns to
  // the tab a result was opened from.
  const kind = tab ?? "messages";
  const setKind = (next: SearchTab | "messages") =>
    query &&
    navigate(
      {
        view: "channels",
        page: "search",
        query,
        searchTab: next === "messages" ? undefined : next,
      },
      { replace: true },
    );
  const [pages, setPages] = useState<SearchResultsPage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const { payload } = useSlackConversations();
  const recent = useRecentSearches();
  // Names for the people a past search kept to, loaded only when one did.
  const [people, setPeople] = useState<SlackMentionUser[]>([]);
  const recentFrom = recent.some((past) => past.includes("from:<@"));
  useEffect(() => {
    if (recentFrom) void fetchSlackUsers().then(setPeople);
  }, [recentFrom]);
  const pastLabel = (past: string) =>
    searchLabel(
      past,
      (id) => {
        const place = payload?.conversations.find((c) => c.id === id);
        if (!place) return undefined;
        return place.kind === "group"
          ? { people: place.name }
          : { channel: place.name };
      },
      (id) => {
        const person = people.find((p) => p.id === id);
        return (
          person?.realName ||
          person?.name ||
          payload?.conversations.find((c) => c.kind === "dm" && c.userId === id)
            ?.name
        );
      },
    );

  useEffect(() => {
    setDraft(splitSearchQuery(query ?? "").text);
  }, [query]);

  useEffect(() => {
    setPages([]);
    setError(null);
    if (!query) return;
    rememberSearch(query);
    if (kind !== "messages") return;
    let alive = true;
    setLoading(true);
    void searchMessages(query, { sort })
      .then((page) => alive && setPages([page]))
      .catch((e) => alive && setError(errorMessage(e, "Couldn't search Slack")))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [query, sort, kind, reloadKey]);

  const last = pages.at(-1);
  const results = pages.flatMap((page) => page.results);

  function loadMore() {
    if (!query || !last || loading) return;
    setLoading(true);
    void searchMessages(query, { sort, page: last.page + 1 })
      .then((page) => setPages((current) => [...current, page]))
      .catch((e) => setError(errorMessage(e, "Couldn't search Slack")))
      .finally(() => setLoading(false));
  }

  function open(result: SearchResult) {
    const { channelId, threadTs, message } = result;
    requestJump(jumpKey(channelId, threadTs), message.ts);
    navigate(
      threadTs
        ? { view: "channels", id: channelId, thread: threadTs }
        : { view: "channels", id: channelId },
    );
  }

  const filters = (
    <form
      role="search"
      {...stylex.props(styles.filters)}
      onSubmit={(event) => {
        event.preventDefault();
        const next = joinSearchQuery(draft, parts.filters);
        if (next)
          navigate(
            { view: "channels", page: "search", query: next, searchTab: tab },
            { replace: !!query },
          );
      }}
    >
      <Input
        type="search"
        aria-label="Search Slack"
        placeholder="Search messages"
        value={draft}
        // Opened from a conversation as just "in:#name": its latest
        // messages show, and the field waits for the words to look for.
        autoFocus={!query || ONLY_SCOPE.test(query)}
        onFocus={(event) => {
          const end = event.currentTarget.value.length;
          event.currentTarget.setSelectionRange(end, end);
        }}
        enterKeyHint="search"
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          // Enter searches even where a keyboard sends no keypress.
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.currentTarget.form?.requestSubmit();
        }}
        xstyle={styles.query}
      />
      {kind !== "people" && kind !== "channels" && (
        <Segmented
          label="Sort"
          value={sort}
          onValueChange={(value) =>
            setSort(value === "timestamp" ? "timestamp" : "score")
          }
        >
          <SegmentedOption value="score">Most relevant</SegmentedOption>
          <SegmentedOption value="timestamp">Newest</SegmentedOption>
        </Segmented>
      )}
    </form>
  );

  return (
    <Page title="Search" controls={filters}>
      {!query && recent.length ? (
        // Slack's recent searches: one click runs it again.
        <section aria-label="Recent searches" {...stylex.props(styles.recent)}>
          <div {...stylex.props(styles.recentHead)}>
            <h2 {...stylex.props(styles.recentTitle)}>Recent searches</h2>
            <Button variant="ghost" size="sm" onClick={clearRecentSearches}>
              Clear
            </Button>
          </div>
          {recent.map((past) => (
            <ListRow
              key={past}
              variant="bare"
              xstyle={[styles.recentRow, focusStyles.ringInset]}
              onClick={() =>
                navigate({ view: "channels", page: "search", query: past })
              }
            >
              {CLOCK_GLYPH}
              <span {...stylex.props(styles.recentText)}>
                {pastLabel(past)}
              </span>
            </ListRow>
          ))}
        </section>
      ) : !query ? (
        <EmptyState placement="page" icon={SEARCH_GLYPH} title="Search Slack">
          Find messages in every conversation you can read. Slack's modifiers
          work too, like in:#design or from:@name.
        </EmptyState>
      ) : null}
      {/* People and channels are found by name: no filters there. */}
      {query && kind !== "people" && kind !== "channels" && (
        <SearchFilters
          query={query}
          files={kind === "files"}
          onChange={(next) =>
            next.trim() &&
            navigate(
              { view: "channels", page: "search", query: next, searchTab: tab },
              { replace: true },
            )
          }
        />
      )}
      {query && (
        <UnderlineTabs.Root
          label="Search results"
          value={kind}
          onValueChange={(value) =>
            setKind(isSearchTab(value) ? value : "messages")
          }
        >
          <UnderlineTabs.Tab value="messages">Messages</UnderlineTabs.Tab>
          <UnderlineTabs.Tab value="files">Files</UnderlineTabs.Tab>
          <UnderlineTabs.Tab value="channels">Channels</UnderlineTabs.Tab>
          <UnderlineTabs.Tab value="people">People</UnderlineTabs.Tab>
        </UnderlineTabs.Root>
      )}
      {!query ? null : kind === "channels" ? (
        <ChannelSearchResults
          words={parts.text}
          onOpen={(id) => navigate({ view: "channels", id })}
        />
      ) : kind === "people" ? (
        <PeopleSearchResults
          words={parts.text}
          onOpen={(id) => navigate({ view: "channels", id })}
        />
      ) : kind === "files" ? (
        <FileSearchResults query={query} sort={sort} />
      ) : loading && !results.length ? (
        <ListSkeleton
          variant="bare"
          placement="page"
          lines={2}
          rows={6}
          label="Searching"
        />
      ) : error && !results.length ? (
        <InlineAlert
          appearance="plain"
          onRetry={() => setReloadKey((key) => key + 1)}
        >
          {error}
        </InlineAlert>
      ) : !results.length ? (
        <EmptyState icon={SEARCH_GLYPH} title="No matches">
          Try other words, or fewer of them.
        </EmptyState>
      ) : (
        <div {...stylex.props(channelPage.groups)}>
          <p {...stylex.props(styles.count)}>
            {last && last.total > results.length
              ? `${results.length} of ${last.total} messages`
              : `${results.length} ${results.length === 1 ? "message" : "messages"}`}
          </p>
          {groupSearchResults(results).map((group) => {
            const first = group.results[0]!;
            const { label, conversation } = conversationLabel(
              payload?.conversations,
              group.channelId,
              { name: first.channelName, isDirect: first.isDirect },
            );
            return (
              <section
                key={group.channelId}
                aria-label={label}
                {...stylex.props(channelPage.group)}
              >
                <ListRow
                  onClick={() =>
                    navigate({ view: "channels", id: group.channelId })
                  }
                  variant="bare"
                  xstyle={[
                    channelPage.groupHead,
                    channelPage.hug,
                    styles.headTitle,
                    focusStyles.ringInset,
                  ]}
                >
                  <ConversationGlyph conversation={conversation} size={20} />
                  <span {...stylex.props(channelPage.truncate)}>{label}</span>
                </ListRow>
                <div {...stylex.props(channelPage.card)}>
                  {group.results.map((result) => (
                    <ChannelMessageRow
                      key={result.message.ts}
                      channelId={result.channelId}
                      message={result.message}
                      head
                      className={classString(channelPage.cardRow)}
                      inThread={!!result.threadTs}
                      onJump={() => open(result)}
                    />
                  ))}
                </div>
              </section>
            );
          })}
          {last && last.page < last.pages && (
            <Button variant="ghost" disabled={loading} onClick={loadMore}>
              {loading ? "Loading…" : "Show more"}
            </Button>
          )}
        </div>
      )}
    </Page>
  );
}

/** The filter row under a search, as Slack's: a date menu and one-tap
 *  toggles. Each writes its modifier into the query, so the field shows
 *  what is being searched. */
function SearchFilters({
  query,
  files,
  onChange,
}: {
  query: string;
  /** On the Files tab: the message-only toggles step aside, unless on. */
  files: boolean;
  onChange: (query: string) => void;
}) {
  const date = searchDateOf(query);
  const dateLabel =
    date === "custom"
      ? "Custom date"
      : (SEARCH_DATES.find(({ id }) => id === date)?.label ?? "Any time");
  return (
    <div role="group" aria-label="Filters" {...stylex.props(styles.chips)}>
      <Menu.Root>
        <Menu.Trigger
          render={
            <Button
              variant="soft"
              size="md"
              icon={date === "any" ? undefined : ON_GLYPH}
              caret
              xstyle={styles.chip}
              data-on={date === "any" ? undefined : ""}
              aria-label={`Date, ${dateLabel}`}
            >
              {date === "any" ? "Date" : dateLabel}
            </Button>
          }
        />
        <Menu.Popup align="start">
          <Menu.RadioGroup
            value={date}
            onValueChange={(next) => {
              const pick = SEARCH_DATES.find(({ id }) => id === next);
              if (pick) onChange(withSearchDate(query, pick.id));
            }}
          >
            {SEARCH_DATES.map(({ id, label }) => (
              <Menu.RadioItem key={id} value={id} closeOnClick>
                <Menu.Label>{label}</Menu.Label>
                <Menu.Check on={date === id} />
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Popup>
      </Menu.Root>
      <InFilter query={query} onChange={onChange} />
      <FromFilter query={query} onChange={onChange} />
      {TOGGLES.map(({ token, label, messagesOnly }) => {
        const on = hasSearchToken(query, token);
        if (files && messagesOnly && !on) return null;
        return (
          <Button
            key={token}
            variant="soft"
            size="md"
            icon={on ? ON_GLYPH : undefined}
            aria-pressed={on}
            xstyle={styles.chip}
            onClick={() => onChange(toggleSearchToken(query, token))}
          >
            {label}
          </Button>
        );
      })}
      {hasSearchFilters(query) && !!withoutSearchFilters(query) && (
        <Button
          variant="ghost"
          size="md"
          xstyle={styles.chip}
          onClick={() => onChange(withoutSearchFilters(query))}
        >
          Clear filters
        </Button>
      )}
    </div>
  );
}

/** A place the In filter keeps to: a channel by its id, or a direct
 *  message by the other person's id, as Slack's search takes them. */
interface SearchPlace {
  id: string;
  name: string;
  dm?: boolean;
  /** A group message, named by its people rather than "#name". */
  group?: boolean;
}

/** Every conversation, as the In list's first row. */
const EVERYWHERE: SearchPlace = { id: "", name: "Anywhere" };

function placeLabel(place: SearchPlace): string {
  return place.id && !place.dm && !place.group ? `#${place.name}` : place.name;
}

/** Slack's In filter: one channel's or one direct message's messages,
 *  picked from your conversations. */
function InFilter({
  query,
  onChange,
}: {
  query: string;
  onChange: (query: string) => void;
}) {
  const { payload } = useSlackConversations();
  const conversations = payload?.conversations ?? [];
  const channels: SearchPlace[] = conversations
    .filter((c) => c.kind === "channel" || c.kind === "private")
    .map((c) => ({ id: c.id, name: c.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const dms = conversations
    .flatMap<SearchPlace>((c) =>
      c.kind === "dm" && c.userId
        ? [{ id: c.userId, name: c.name, dm: true }]
        : c.kind === "group"
          ? [{ id: c.id, name: c.name, group: true }]
          : [],
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  const places = [...channels, ...dms];
  const scope = searchInOf(query);
  const picked = scope
    ? places.find((place) =>
        "person" in scope
          ? place.dm && place.id === scope.person
          : !place.dm &&
            ("id" in scope
              ? place.id === scope.id
              : place.name.toLowerCase() === scope.name),
      )
    : undefined;
  const label = picked
    ? placeLabel(picked)
    : scope && "name" in scope
      ? `#${scope.name}`
      : scope && "person" in scope
        ? "a direct message"
        : "a channel";
  return (
    <Combobox.Root
      items={[EVERYWHERE, ...places]}
      value={picked ?? EVERYWHERE}
      autoHighlight
      itemToStringLabel={(place: SearchPlace) => place.name}
      isItemEqualToValue={(item, current) =>
        item.id === current.id && item.dm === current.dm
      }
      onValueChange={(next) => {
        if (next) onChange(withSearchIn(query, next.id || null));
      }}
    >
      <Combobox.ButtonTrigger
        render={
          <Button
            variant="soft"
            size="md"
            icon={scope ? ON_GLYPH : undefined}
            caret
            data-on={scope ? "" : undefined}
            aria-label={scope ? `In, ${label}` : "In"}
            xstyle={styles.chip}
          />
        }
      >
        {scope ? `In ${label}` : "In"}
      </Combobox.ButtonTrigger>
      <Combobox.Popup
        searchPlaceholder="Find a conversation"
        searchLabel="Find a conversation"
        emptyText="No conversation matches"
      >
        {(place: SearchPlace) => (
          <Combobox.Item
            key={`${place.dm ? "dm" : "c"}:${place.id || "anywhere"}`}
            value={place}
          >
            {placeLabel(place)}
          </Combobox.Item>
        )}
      </Combobox.Popup>
    </Combobox.Root>
  );
}

/** Anyone, as the From list's first row. */
const ANYONE: SlackMentionUser = { id: "", name: "Anyone" };

/** Slack's From filter: one person's messages, picked from a list that
 *  narrows as you type. */
function FromFilter({
  query,
  onChange,
}: {
  query: string;
  onChange: (query: string) => void;
}) {
  const [people, setPeople] = useState<SlackMentionUser[]>([]);
  useEffect(() => {
    void fetchSlackUsers().then(setPeople);
  }, []);
  const fromId = searchFromOf(query);
  const from = fromId ? people.find((p) => p.id === fromId) : undefined;
  const fromLabel = fromId ? (from?.realName ?? from?.name ?? "Someone") : "";
  const items = [ANYONE, ...people];
  return (
    <Combobox.Root
      items={items}
      value={from ?? ANYONE}
      autoHighlight
      itemToStringLabel={(person: SlackMentionUser) =>
        person.realName ? `${person.realName} ${person.name}` : person.name
      }
      isItemEqualToValue={(item, current) => item.id === current.id}
      onValueChange={(next) => {
        if (next) onChange(withSearchFrom(query, next.id || null));
      }}
    >
      <Combobox.ButtonTrigger
        render={
          <Button
            variant="soft"
            size="md"
            icon={fromId ? ON_GLYPH : undefined}
            caret
            data-on={fromId ? "" : undefined}
            aria-label={fromId ? `From, ${fromLabel}` : "From"}
            xstyle={styles.chip}
          />
        }
      >
        {fromId ? `From ${fromLabel}` : "From"}
      </Combobox.ButtonTrigger>
      <Combobox.Popup
        searchPlaceholder="Find a person"
        searchLabel="Find a person"
        emptyText="No one matches"
      >
        {(person: SlackMentionUser) => (
          <Combobox.Item key={person.id || "anyone"} value={person}>
            {person.realName || person.name}
          </Combobox.Item>
        )}
      </Combobox.Popup>
    </Combobox.Root>
  );
}

const styles = stylex.create({
  /** One row that swipes sideways on a phone, as Slack's filters do. */
  chips: {
    display: "flex",
    flexWrap: { default: "wrap", [media.phone]: "nowrap" },
    overflowX: { default: null, [media.phone]: "auto" },
    scrollbarWidth: "none",
    alignItems: "center",
    gap: space.s8,
    marginBottom: space.s16,
  },
  recent: { display: "flex", flexDirection: "column", gap: space.s2 },
  recentHead: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: space.s4,
  },
  recentTitle: {
    margin: 0,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.dim,
  },
  recentRow: {
    display: "flex",
    alignItems: "center",
    gap: space.s10,
    minHeight: {
      default: controlHeight.md,
      [media.phone]: controlHeight.touch,
    },
    paddingInline: space.s8,
    borderRadius: radius.md,
    color: color.dim,
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
  },
  recentText: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: color.fg,
  },
  filters: {
    display: "flex",
    width: "100%",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s10,
  },
  query: {
    minWidth: 0,
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: channelScale.queryBasis,
  },
  chip: { flexShrink: 0 },
  count: {
    margin: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
    color: color.dim,
  },
  headTitle: {
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
});
