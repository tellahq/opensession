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
import { Button } from "../../ui/button";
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

const CLOSE_GLYPH = <IconX size={22} />;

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
      modalClassName="flex w-120 max-w-full flex-col gap-4 p-5"
      sheetClassName="flex flex-col gap-4 px-5 pb-5"
    >
      <div className="flex items-center gap-2">
        <ConversationGlyph conversation={conversation} size={22} />
        <h2 className="m-0 min-w-0 flex-1 truncate text-dialog-title font-bold text-fg">
          {conversation.name}
        </h2>
        <Button
          variant="ghost"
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
        <LoadingState className="py-10" />
      ) : tab === "members" ? (
        <MemberList details={details} />
      ) : (
        <div className="flex flex-col gap-2">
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
            <p className="m-0 px-4 pt-1 text-meta text-faint">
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
      className="flex flex-col gap-1 rounded-xl bg-panel px-4 py-3"
    >
      <div className="flex items-center gap-2">
        <h3 className="m-0 flex-1 text-label font-semibold text-fg">{label}</h3>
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
          <div className="flex justify-end gap-2 pt-1">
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
        <p className="m-0 text-body break-words whitespace-pre-wrap text-fg">
          {value}
        </p>
      ) : (
        <p className="m-0 text-body text-faint">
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
    <div className="flex min-h-0 flex-col gap-2">
      <Input
        type="search"
        aria-label="Find members"
        placeholder="Find members"
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
      />
      <div className="-mx-2 flex max-h-90 flex-col overflow-y-auto">
        {shown.map((member) => (
          <PersonPopover
            key={member.id}
            userId={member.id}
            name={member.name}
            avatarUrl={member.image}
            trigger={
              <ListRow className="items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-hover phone:min-h-11" />
            }
          >
            <UserAvatar
              name={member.name}
              image={member.image}
              size={32}
              className="shrink-0 rounded-md"
            />
            <span className="min-w-0 truncate text-body text-fg">
              {member.name}
            </span>
          </PersonPopover>
        ))}
        {!shown.length && (
          <p className="m-0 px-2 py-4 text-body text-faint">
            No one by that name
          </p>
        )}
      </div>
      {details.truncated && (
        <p className="m-0 text-meta text-faint">
          Showing the first {details.members.length}. Open in Slack for the
          rest.
        </p>
      )}
    </div>
  );
}
