import { useEffect, useState } from "react";
import { filterMembers } from "../../../shared/slack-channel-details";
import { useIsPhone } from "../../hooks/useIsPhone";
import {
  fetchChannelDetails,
  setChannelText,
  type ChannelDetails,
  type Conversation,
} from "../../lib/api/slack-channels";
import { errorMessage } from "../../lib/error-message";
import * as stylex from "@stylexjs/stylex";
import { Button } from "../../ui/button";
import { classString } from "../../ui/sx";
import {
  color,
  corner,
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
import { InlineAlert, LoadingState } from "../../ui/state";
import { UnderlineTabs } from "../../ui/tabs";
import { toast } from "../../ui/toast";
import { IconX } from "../icons";
import { UserAvatar } from "../UserAvatar";
import { ConversationGlyph } from "./ConversationList";
import { PersonPopover } from "./PersonCard";

export type DetailsTab = "about" | "members";

const CLOSE_GLYPH = <IconX size={20} />;

/**
 * Slack's channel details: what the channel is for (topic and description,
 * editable) and who is in it. A centered dialog on desktop, a sheet on a
 * phone.
 */
export function ChannelDetailsDialog({
  channelId,
  conversation,
  tab,
  onTab,
  onClose,
  canEdit,
  onChanged,
}: {
  channelId: string;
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
  useEffect(() => {
    if (!open) return;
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
  }, [channelId, open, reloadKey]);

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

  const name = `#${conversation.name}`;
  return (
    <ResponsiveDialog
      open={open}
      onClose={onClose}
      phone={phone}
      label={`${name} details`}
      modalClassName={CHANNEL_DIALOG_MODAL}
      sheetClassName={CHANNEL_DIALOG_SHEET}
    >
      <div {...stylex.props(styles.head)}>
        <ConversationGlyph conversation={conversation} size={22} />
        <h2 {...stylex.props(styles.title)}>
          {conversation.name}
        </h2>
        <Button
          variant="quiet"
          size="md"
          icon={CLOSE_GLYPH}
          aria-label="Close"
          onClick={onClose}
        />
      </div>
      <UnderlineTabs.Root
        label="Channel details"
        value={tab ?? "about"}
        onValueChange={(value) =>
          onTab(value === "members" ? "members" : "about")
        }
      >
        <UnderlineTabs.Tab value="about">About</UnderlineTabs.Tab>
        <UnderlineTabs.Tab value="members" count={details?.memberCount}>
          Members
        </UnderlineTabs.Tab>
      </UnderlineTabs.Root>
      {error ? (
        <InlineAlert
          appearance="plain"
          onRetry={() => setReloadKey((key) => key + 1)}
        >
          {error}
        </InlineAlert>
      ) : !details ? (
        <LoadingState />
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
    <section
      aria-label={label}
      {...stylex.props(styles.block)}
    >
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
        <p {...stylex.props(styles.value)}>
          {value}
        </p>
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
        {shown.map((member) => (
          <PersonPopover
            key={member.id}
            userId={member.id}
            name={member.name}
            avatarUrl={member.image}
            trigger={<ListRow align="center" />}
          >
            <UserAvatar
              name={member.name}
              image={member.image}
              size={32}
              className={classString(styles.shrink0)}
              style={{ borderRadius: radius.md }}
            />
            <span {...stylex.props(styles.memberName)}>
              {member.name}
            </span>
          </PersonPopover>
        ))}
        {!shown.length && (
          <p {...stylex.props(styles.noMatch)}>
            No one by that name
          </p>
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

const styles = stylex.create({
  head: { display: "flex", alignItems: "center", gap: space.s8 },
  title: {
    margin: 0,
    minWidth: 0,
    flex: "1 1 0%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.dialogTitle,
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
    borderRadius: radius.xl,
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
  truncated: {
    margin: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
});
