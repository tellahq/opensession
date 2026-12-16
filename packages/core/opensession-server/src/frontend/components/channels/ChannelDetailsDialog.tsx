import { useEffect, useState } from "react";
import { filterMembers } from "../../../shared/slack-channel-details";
import { useIsPhone } from "../../hooks/useIsPhone";
import {
  fetchChannelDetails,
  fetchChannelPins,
  setChannelText,
  type ChannelDetails,
  type ChannelPins,
  type Conversation,
} from "../../lib/api/slack-channels";
import { errorMessage } from "../../lib/error-message";
import * as stylex from "@stylexjs/stylex";
import { Button } from "../../ui/button";
import { classString } from "../../ui/sx";
import { focusStyles } from "../../ui/focus-styles";
import { channelPage } from "../../lib/channel-page";
import {
  color,
  controlHeight,
  corner,
  media,
  radius,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { channelScale } from "../../lib/channels.stylex";
import {
  CHANNEL_DIALOG_MODAL,
  CHANNEL_DIALOG_SHEET,
} from "../../lib/channel-dialog";
import { Input, Textarea } from "../../ui/input";
import { ListRow } from "../../ui/list-row";
import { ResponsiveDialog } from "../../ui/sheet";
import { EmptyState, InlineAlert, ListSkeleton } from "../../ui/state";
import { UnderlineTabs } from "../../ui/tabs";
import { FileSearchResults } from "./FileSearchResults";
import { toast } from "../../ui/toast";
import { jumpKey, requestJump } from "../../lib/channel-jump";
import { IconLink, IconPin, IconX } from "../icons";
import { ChannelMessageRow } from "./ChannelMessageRow";
import { UserAvatar } from "../UserAvatar";
import { ConversationGlyph } from "./ConversationList";
import { PersonPopover } from "./PersonCard";
import { usePeopleStatus } from "../../hooks/usePeopleStatus";
import { MAX_STATUS_IDS } from "../../../shared/slack-person";
import { Dot } from "../../ui/status";

export type DetailsTab = "about" | "pins" | "members" | "files";

const CLOSE_GLYPH = <IconX size={20} />;
const PIN_GLYPH = <IconPin size={40} />;

/**
 * Slack's channel details: what the channel is for (topic and description,
 * editable) and who is in it. A centered dialog on desktop, a sheet on a
 * phone. A direct or group message (`scope`) has only its pins and files.
 */
export function ChannelDetailsDialog({
  channelId,
  conversation,
  tab,
  onTab,
  onClose,
  canEdit,
  onChanged,
  scope,
}: {
  channelId: string;
  /** A direct or group message: Slack search's `in:` for it, which the
   *  Files tab keeps to. */
  scope?: string;
  conversation: Pick<Conversation, "kind" | "name">;
  /** Open on this tab; null closes the dialog. */
  tab: DetailsTab | null;
  onTab: (tab: DetailsTab) => void;
  onClose: () => void;
  /** The person may write here: a member with a Slack grant. */
  canEdit: boolean;
  /** The topic changed: the header shows it. */
  onChanged: () => void;
}) {
  const phone = useIsPhone();
  const [details, setDetails] = useState<ChannelDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const open = tab !== null;
  const dm = scope !== undefined;
  // A direct or group message has no About, and only a group has Members:
  // they open on their pins.
  const hasMembers = !dm || conversation.kind === "group";
  const shown: DetailsTab | null =
    dm && (tab === "about" || (tab === "members" && !hasMembers))
      ? "pins"
      : tab;
  const [pins, setPins] = useState<ChannelPins | null>(null);
  const [pinsError, setPinsError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setPinsError(null);
    void fetchChannelPins(channelId)
      .then((next) => alive && setPins(next))
      .catch((e) => {
        if (alive) setPinsError(errorMessage(e, "Couldn't load pins"));
      });
    return () => {
      alive = false;
    };
  }, [channelId, open, reloadKey]);
  useEffect(() => {
    if (!open || !hasMembers) return;
    let alive = true;
    setError(null);
    void fetchChannelDetails(channelId)
      .then((next) => alive && setDetails(next))
      .catch((e) => {
        if (alive)
          setError(errorMessage(e, "Couldn't load this channel's details"));
      });
    return () => {
      alive = false;
    };
  }, [channelId, open, hasMembers, reloadKey]);

  async function save(field: "topic" | "purpose", value: string) {
    const ok = await setChannelText(channelId, { field, value })
      .then((res) => res.ok)
      .catch((e) => {
        toast(errorMessage(e, "Couldn't save that"), { variant: "error" });
        return false;
      });
    if (!ok) return false;
    setDetails((current) =>
      current ? { ...current, [field]: value } : current,
    );
    onChanged();
    return true;
  }

  const name = dm ? conversation.name : `#${conversation.name}`;
  return (
    <ResponsiveDialog
      open={open}
      onClose={onClose}
      phone={phone}
      label={`${name} details`}
      modalXstyle={CHANNEL_DIALOG_MODAL}
      sheetXstyle={CHANNEL_DIALOG_SHEET}
    >
      <div {...stylex.props(styles.head)}>
        <ConversationGlyph conversation={conversation} size={22} />
        <h2 {...stylex.props(styles.title)}>{conversation.name}</h2>
        <Button
          variant="quiet"
          size="md"
          icon={CLOSE_GLYPH}
          aria-label="Close"
          onClick={onClose}
        />
      </div>
      <UnderlineTabs.Root
        label={dm ? "Conversation details" : "Channel details"}
        value={shown ?? (dm ? "pins" : "about")}
        onValueChange={(value) =>
          onTab(
            value === "members"
              ? "members"
              : value === "pins"
                ? "pins"
                : value === "files"
                  ? "files"
                  : "about",
          )
        }
      >
        {!dm && <UnderlineTabs.Tab value="about">About</UnderlineTabs.Tab>}
        <UnderlineTabs.Tab value="pins" count={pins?.pins.length || undefined}>
          Pinned
        </UnderlineTabs.Tab>
        {hasMembers && (
          <UnderlineTabs.Tab value="members" count={details?.memberCount}>
            Members
          </UnderlineTabs.Tab>
        )}
        <UnderlineTabs.Tab value="files">Files</UnderlineTabs.Tab>
      </UnderlineTabs.Root>
      {shown === "files" ? (
        // Slack's Files tab: what was shared here, newest first. Search keeps
        // to a direct message by the other person.
        <FileSearchResults
          query={scope ?? `in:<#${channelId}>`}
          sort="timestamp"
          emptyText={
            dm
              ? "Files shared in this conversation show here."
              : "Files shared in this channel show here."
          }
        />
      ) : shown === "pins" ? (
        pinsError ? (
          <InlineAlert
            appearance="plain"
            onRetry={() => setReloadKey((key) => key + 1)}
          >
            {pinsError}
          </InlineAlert>
        ) : !pins ? (
          <ListSkeleton
            variant="bare"
            lines={2}
            rows={3}
            label="Loading pins"
          />
        ) : (
          <PinsList
            channelId={channelId}
            pins={pins}
            dm={dm}
            onOpen={(ts) => {
              requestJump(jumpKey(channelId), ts);
              onClose();
            }}
          />
        )
      ) : error ? (
        <InlineAlert
          appearance="plain"
          onRetry={() => setReloadKey((key) => key + 1)}
        >
          {error}
        </InlineAlert>
      ) : !details ? (
        <ListSkeleton variant="bare" rows={5} label="Loading channel details" />
      ) : tab === "members" ? (
        <MemberList details={details} />
      ) : (
        <div {...stylex.props(styles.about)}>
          <TextBlock
            label="Topic"
            empty="Add a topic"
            value={details.topic}
            canEdit={canEdit}
            onSave={(value) => save("topic", value)}
          />
          <TextBlock
            label="Description"
            empty="Add a description"
            value={details.purpose}
            canEdit={canEdit}
            onSave={(value) => save("purpose", value)}
          />
          {details.created !== undefined && (
            <p {...stylex.props(styles.created)}>
              Created{" "}
              {new Date(details.created * 1000).toLocaleDateString([], {
                month: "long",
                day: "numeric",
                year: "numeric",
              })}
            </p>
          )}
        </div>
      )}
    </ResponsiveDialog>
  );
}

function TextBlock({
  label,
  empty,
  value,
  canEdit,
  onSave,
}: {
  label: string;
  empty: string;
  value: string;
  canEdit: boolean;
  onSave: (value: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  async function commit() {
    if (draft === null) return;
    setSaving(true);
    const ok = await onSave(draft.trim());
    setSaving(false);
    if (ok) setDraft(null);
  }
  return (
    <section aria-label={label} {...stylex.props(styles.block)}>
      <div {...stylex.props(styles.head)}>
        <h3 {...stylex.props(styles.blockLabel)}>{label}</h3>
        {canEdit && draft === null && (
          <Button size="sm" variant="ghost" onClick={() => setDraft(value)}>
            Edit
          </Button>
        )}
      </div>
      {draft !== null ? (
        <>
          <Textarea
            aria-label={label}
            value={draft}
            maxLength={250}
            rows={3}
            autoFocus
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                setDraft(null);
              }
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                void commit();
              }
            }}
          />
          <div {...stylex.props(styles.editActions)}>
            <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={saving}
              onClick={() => void commit()}
            >
              Save
            </Button>
          </div>
        </>
      ) : value ? (
        <p {...stylex.props(styles.value)}>{value}</p>
      ) : (
        <p {...stylex.props(styles.value, styles.valueEmpty)}>
          {canEdit ? empty : "None yet"}
        </p>
      )}
    </section>
  );
}

function MemberList({ details }: { details: ChannelDetails }) {
  const [filter, setFilter] = useState("");
  const shown = filterMembers(details.members, filter);
  // Presence and status for the first screenful, as Slack's list shows.
  const statuses = usePeopleStatus(
    details.members.slice(0, MAX_STATUS_IDS).map((member) => member.id),
  );
  return (
    <div {...stylex.props(styles.members)}>
      <Input
        type="search"
        aria-label="Find members"
        placeholder="Find members"
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
      />
      <div {...stylex.props(styles.memberList)}>
        {shown.map((member) => {
          const status = statuses.get(member.id);
          return (
            <PersonPopover
              key={member.id}
              userId={member.id}
              name={member.name}
              avatarUrl={member.image}
              trigger={<ListRow align="center" />}
            >
              <span {...stylex.props(styles.memberAvatar)}>
                <UserAvatar
                  name={member.name}
                  image={member.image}
                  size={32}
                  style={{ borderRadius: radius.sm }}
                />
                {status?.presence && (
                  <Dot
                    size="sm"
                    tone={status.presence === "active" ? "green" : "faint"}
                    hollow={status.presence !== "active"}
                    title={status.presence === "active" ? "Active" : "Away"}
                    xstyle={[
                      styles.memberPresence,
                      status.presence !== "active" && styles.memberAway,
                    ]}
                  />
                )}
              </span>
              <span {...stylex.props(styles.memberName)}>{member.name}</span>
              {status?.statusEmoji && (
                <span
                  title={status.statusText}
                  aria-label={status.statusText || "Status"}
                  {...stylex.props(styles.shrink0)}
                >
                  {status.statusEmoji.startsWith("http") ? (
                    <img
                      src={status.statusEmoji}
                      alt=""
                      {...stylex.props(styles.memberStatusImage)}
                    />
                  ) : (
                    status.statusEmoji
                  )}
                </span>
              )}
            </PersonPopover>
          );
        })}
        {!shown.length && (
          <p {...stylex.props(styles.noMatch)}>No one by that name</p>
        )}
      </div>
      {details.truncated && (
        <p {...stylex.props(styles.truncated)}>
          Showing the first {details.members.length}. Open in Slack for the
          rest.
        </p>
      )}
    </div>
  );
}

function PinsList({
  channelId,
  pins,
  dm,
  onOpen,
}: {
  channelId: string;
  pins: ChannelPins;
  /** A direct message, for the empty state's wording. */
  dm: boolean;
  /** Show a pinned message in the conversation. */
  onOpen: (ts: string) => void;
}) {
  return (
    <div {...stylex.props(styles.pins)}>
      {pins.reconnect && (
        <InlineAlert appearance="plain">
          Reconnect Slack in Settings, Connections to see bookmarks and pins.
        </InlineAlert>
      )}
      {pins.bookmarks.length > 0 && (
        <section aria-label="Bookmarks" {...stylex.props(styles.pinGroup)}>
          <h3 {...stylex.props(styles.pinHeading)}>Bookmarks</h3>
          {pins.bookmarks.map((bookmark) => (
            <a
              key={bookmark.id}
              href={bookmark.link}
              target="_blank"
              rel="noreferrer"
              {...stylex.props(styles.bookmark, focusStyles.ringInset)}
            >
              {bookmark.icon ? (
                <img
                  src={bookmark.icon}
                  alt=""
                  {...stylex.props(styles.bookmarkIcon)}
                />
              ) : (
                LINK_GLYPH
              )}
              <span {...stylex.props(styles.bookmarkTitle)}>
                {bookmark.title}
              </span>
            </a>
          ))}
        </section>
      )}
      {pins.pins.length > 0 ? (
        <section
          aria-label="Pinned messages"
          {...stylex.props(styles.pinGroup, styles.pinGroupMessages)}
        >
          <h3 {...stylex.props(styles.pinHeading)}>Pinned messages</h3>
          <div {...stylex.props(channelPage.card)}>
            {pins.pins.map((message) => (
              <ChannelMessageRow
                key={message.ts}
                channelId={channelId}
                message={message}
                head
                className={classString(channelPage.cardRow)}
                onJump={() => onOpen(message.ts)}
              />
            ))}
          </div>
        </section>
      ) : (
        !pins.reconnect &&
        !pins.bookmarks.length && (
          <EmptyState icon={PIN_GLYPH} title="Nothing pinned">
            Pinned messages and bookmarks in this{" "}
            {dm ? "conversation" : "channel"} show here.
          </EmptyState>
        )
      )}
    </div>
  );
}

const styles = stylex.create({
  head: { display: "flex", alignItems: "center", gap: space.s8 },
  title: {
    margin: 0,
    minWidth: 0,
    flex: "1 1 0%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.title,
    fontWeight: weight.bold,
    color: color.fg,
  },
  about: { display: "flex", flexDirection: "column", gap: space.s8 },
  created: {
    margin: 0,
    paddingInline: space.s16,
    paddingTop: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  block: {
    display: "flex",
    flexDirection: "column",
    gap: space.s4,
    borderRadius: radius.card,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    paddingInline: space.s16,
    paddingBlock: space.s12,
  },
  blockLabel: {
    margin: 0,
    flex: "1 1 0%",
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
  editActions: {
    display: "flex",
    justifyContent: "flex-end",
    gap: space.s8,
    paddingTop: space.s4,
  },
  value: {
    margin: 0,
    fontSize: text.body,
    overflowWrap: "break-word",
    whiteSpace: "pre-wrap",
    color: color.fg,
  },
  valueEmpty: { color: color.faint },
  members: {
    display: "flex",
    minHeight: 0,
    flexDirection: "column",
    gap: space.s8,
  },
  memberList: {
    marginInline: `calc(-1 * ${space.s8})`,
    display: "flex",
    maxHeight: channelScale.dialogListMaxHeight,
    flexDirection: "column",
    overflowY: "auto",
  },
  shrink0: { flexShrink: 0 },
  memberAvatar: { position: "relative", display: "flex", flexShrink: 0 },
  /** Whether they are around, cut out of the dialog's panel. */
  memberPresence: {
    position: "absolute",
    right: channelScale.presenceBleed,
    bottom: channelScale.presenceBleed,
    boxShadow: {
      default: channelScale.presenceRingRaised,
      [media.phone]: channelScale.presenceRingPage,
    },
  },
  memberAway: {
    backgroundColor: { default: color.raised, [media.phone]: color.page },
  },
  memberStatusImage: { width: space.s16, height: space.s16 },
  memberName: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.body,
    color: color.fg,
  },
  noMatch: {
    margin: 0,
    paddingInline: space.s8,
    paddingBlock: space.s16,
    fontSize: text.body,
    color: color.faint,
  },
  /** Bookmarks, then the pinned messages, scrolling inside the dialog. The
   *  4px each side keeps a row's focus ring clear of the scroller's clip. */
  pins: {
    marginInline: `calc(-1 * ${space.s4})`,
    display: "flex",
    maxHeight: channelScale.pinsMaxHeight,
    minHeight: 0,
    flexDirection: "column",
    gap: space.s12,
    overflowY: "auto",
    paddingInline: space.s4,
  },
  pinGroup: { display: "flex", flexDirection: "column", gap: space.s2 },
  pinGroupMessages: { gap: space.s4 },
  pinHeading: {
    margin: 0,
    paddingInline: space.s4,
    paddingBottom: space.s4,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
  bookmark: {
    display: "flex",
    minHeight: {
      default: controlHeight.lg,
      [media.phone]: controlHeight.touch,
    },
    alignItems: "center",
    gap: space.s8,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s4,
    fontSize: text.body,
    color: color.fg,
    textDecoration: "none",
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
  },
  bookmarkIcon: {
    width: space.s20,
    height: space.s20,
    flexShrink: 0,
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
  },
  bookmarkTitle: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  linkGlyph: { flexShrink: 0, color: color.dim },
  truncated: {
    margin: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
});

const LINK_GLYPH = (
  <IconLink size={20} className={classString(styles.linkGlyph)} />
);
