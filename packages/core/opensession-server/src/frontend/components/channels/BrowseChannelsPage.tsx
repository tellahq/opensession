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
import { PageLayout } from "../../ui/page";
import { EmptyState, InlineAlert, LoadingState } from "../../ui/state";
import { rankChannels } from "../../../shared/slack-browse";
import { IconCheck, IconHash } from "../icons";
import { CreateChannelDialog } from "./CreateChannelDialog";

type Navigate = (route: Route, opts?: { replace?: boolean }) => void;

const HASH_GLYPH = <IconHash size={22} />;
const ROW_HASH = <IconHash size={20} className="mt-0.5 shrink-0 text-faint" />;
const JOINED_GLYPH = (
  <IconCheck size={14} dense className="shrink-0 text-green" />
);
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
      className="min-w-0 flex-1"
    />
  );

  return (
    <PageLayout
      title="Browse channels"
      filters={filters}
      actions={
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
        <LoadingState className="py-12" />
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
        <div className="-mx-3 flex flex-col pb-10">
          <p className="px-3 pb-2 text-meta text-faint">
            {shown.length === 1 ? "1 channel" : `${shown.length} channels`}
          </p>
          {shown.slice(0, SHOWN).map((channel) => (
            <div
              key={channel.id}
              className="flex items-center gap-2 border-b border-divider-soft pr-3 last:border-b-0"
            >
              <ListRow
                onClick={() => navigate({ view: "channels", id: channel.id })}
                className="min-w-0 flex-1 items-start gap-2 rounded-lg px-3 py-2.5 hover:bg-hover phone:min-h-11"
              >
                {ROW_HASH}
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-item-title font-semibold text-fg">
                    {channel.name}
                  </span>
                  <span className="flex min-w-0 items-center gap-1 text-meta text-dim">
                    {channel.member && (
                      <>
                        {JOINED_GLYPH}
                        <span className="text-green">Joined</span>
                        <span aria-hidden>·</span>
                      </>
                    )}
                    <span className="shrink-0 tabular-nums">
                      {channel.memberCount === 1
                        ? "1 member"
                        : `${channel.memberCount} members`}
                    </span>
                    {channel.purpose && (
                      <>
                        <span aria-hidden>·</span>
                        <span className="truncate">{channel.purpose}</span>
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
            <p className="px-3 pt-3 text-meta text-faint">
              Showing the first {SHOWN}. Search to find the rest.
            </p>
          )}
        </div>
      )}
    </PageLayout>
  );
}
