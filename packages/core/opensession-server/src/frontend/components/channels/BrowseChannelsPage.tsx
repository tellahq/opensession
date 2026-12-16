import * as stylex from "@stylexjs/stylex";
import { focusStyles } from "../../ui/focus-styles";
import { classString } from "../../ui/sx";
import {
  color,
  controlHeight,
  corner,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { useEffect, useState } from "react";
import type { Route } from "../../lib/app-route";
import {
  fetchBrowseChannels,
  type BrowseChannel,
} from "../../lib/api/slack-channels";
import { changeMembership } from "../../lib/channel-membership";
import { errorMessage } from "../../lib/error-message";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { ListRow } from "../../ui/list-row";
import { Page } from "../../ui/page";
import { EmptyState, InlineAlert, ListSkeleton } from "../../ui/state";
import { rankChannels } from "../../../shared/slack-browse";
import { IconCheck, IconHash } from "../icons";
import { CreateChannelDialog } from "./CreateChannelDialog";

type Navigate = (route: Route, opts?: { replace?: boolean }) => void;

const HASH_GLYPH = <IconHash size={22} />;
/** Enough rows to scan; the filter finds the rest. */
const SHOWN = 200;

/**
 * Browse channels: every public channel in the workspace, biggest first,
 * filtered as you type. A row opens the channel (you can read one you are
 * not in); Join or Leave changes membership in place.
 */
export function BrowseChannelsPage({ navigate }: { navigate: Navigate }) {
  const [channels, setChannels] = useState<BrowseChannel[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    let alive = true;
    setError(null);
    void fetchBrowseChannels()
      .then((body) => alive && setChannels(body.channels))
      .catch((e) => {
        if (alive) setError(errorMessage(e, "Couldn't load the channel list"));
      });
    return () => {
      alive = false;
    };
  }, [reloadKey]);

  async function toggle(channel: BrowseChannel) {
    setBusy(channel.id);
    const join = !channel.member;
    const ok = await changeMembership(channel.id, `#${channel.name}`, join);
    setBusy(null);
    if (!ok) return;
    setChannels(
      (previous) =>
        previous?.map((c) =>
          c.id === channel.id
            ? {
                ...c,
                member: join,
                memberCount: Math.max(0, c.memberCount + (join ? 1 : -1)),
              }
            : c,
        ) ?? null,
    );
  }

  const shown = channels ? rankChannels(channels, filter) : [];
  const filters = (
    <Input
      type="search"
      aria-label="Search channels"
      placeholder="Search channels"
      value={filter}
      autoFocus
      onChange={(event) => setFilter(event.target.value)}
      xstyle={styles.query}
    />
  );

  return (
    <Page
      title="Browse channels"
      controls={filters}
      action={
        <Button variant="primary" onClick={() => setCreating(true)}>
          Create channel
        </Button>
      }
    >
      <CreateChannelDialog
        open={creating}
        taken={channels?.map((c) => c.name) ?? []}
        onClose={() => setCreating(false)}
        onCreated={(id) => navigate({ view: "channels", id })}
      />
      {channels === null && !error ? (
        <ListSkeleton
          variant="bare"
          placement="page"
          lines={2}
          rows={6}
          label="Loading channels"
        />
      ) : error ? (
        <InlineAlert
          appearance="plain"
          onRetry={() => setReloadKey((key) => key + 1)}
        >
          {error}
        </InlineAlert>
      ) : !shown.length ? (
        <EmptyState
          placement={filter ? "block" : "page"}
          icon={HASH_GLYPH}
          title="No channels found"
        >
          {filter
            ? "Try another name."
            : "This workspace has no public channels yet."}
        </EmptyState>
      ) : (
        <div {...stylex.props(styles.list)}>
          <p {...stylex.props(styles.note, styles.count)}>
            {shown.length === 1 ? "1 channel" : `${shown.length} channels`}
          </p>
          {shown.slice(0, SHOWN).map((channel) => (
            <div key={channel.id} {...stylex.props(styles.item)}>
              <ListRow
                onClick={() => navigate({ view: "channels", id: channel.id })}
                variant="bare"
                xstyle={[styles.row, focusStyles.ringInset]}
              >
                {ROW_HASH}
                <span {...stylex.props(styles.text)}>
                  <span {...stylex.props(styles.truncate, styles.name)}>
                    {channel.name}
                  </span>
                  <span {...stylex.props(styles.meta)}>
                    {channel.member && (
                      <>
                        {JOINED_GLYPH}
                        <span {...stylex.props(styles.joined)}>Joined</span>
                        <span aria-hidden>·</span>
                      </>
                    )}
                    <span {...stylex.props(styles.members)}>
                      {channel.memberCount === 1
                        ? "1 member"
                        : `${channel.memberCount} members`}
                    </span>
                    {channel.purpose && (
                      <>
                        <span aria-hidden>·</span>
                        <span {...stylex.props(styles.truncate)}>
                          {channel.purpose}
                        </span>
                      </>
                    )}
                  </span>
                </span>
              </ListRow>
              <Button
                size="sm"
                variant={channel.member ? "ghost" : "primary"}
                disabled={busy === channel.id}
                onClick={() => void toggle(channel)}
                aria-label={`${channel.member ? "Leave" : "Join"} #${channel.name}`}
              >
                {channel.member ? "Leave" : "Join"}
              </Button>
            </div>
          ))}
          {shown.length > SHOWN && (
            <p {...stylex.props(styles.note, styles.more)}>
              Showing the first {SHOWN}. Search to find the rest.
            </p>
          )}
        </div>
      )}
    </Page>
  );
}

const styles = stylex.create({
  rowHash: { marginTop: space.s2, flexShrink: 0, color: color.faint },
  joinedGlyph: { flexShrink: 0, color: color.green },
  query: { minWidth: 0, flex: "1 1 0%" },
  /** The list runs 12px past the page on each side, so the rows' wash
   *  reaches beyond their text. */
  list: {
    marginInline: `calc(-1 * ${space.s12})`,
    display: "flex",
    flexDirection: "column",
    paddingBottom: space.s40,
  },
  /** A `<p>` that keeps its default margins, as it always has. */
  note: {
    paddingInline: space.s12,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  count: { paddingBottom: space.s8 },
  more: { paddingTop: space.s12 },
  /** A channel, and its Join or Leave, over a soft rule. */
  item: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    borderBottomWidth: { default: stroke.hairline, ":last-child": 0 },
    borderBottomStyle: "solid",
    borderBottomColor: color.dividerSoft,
    paddingRight: space.s12,
  },
  row: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    flex: "1 1 0%",
    alignItems: "flex-start",
    gap: space.s8,
    textAlign: "left",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s12,
    paddingBlock: space.s10,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  text: { display: "flex", minWidth: 0, flexDirection: "column" },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  name: {
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  meta: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  joined: { color: color.green },
  members: { flexShrink: 0, fontVariantNumeric: "tabular-nums" },
});

const ROW_HASH = <IconHash size={20} className={classString(styles.rowHash)} />;

const JOINED_GLYPH = (
  <IconCheck size={14} dense className={classString(styles.joinedGlyph)} />
);
