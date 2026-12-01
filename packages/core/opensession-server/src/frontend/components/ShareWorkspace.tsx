import { useIsPhone } from "../hooks/useIsPhone";
import { personKey } from "../lib/review-queue";
import { dedupeViewers } from "../lib/presence";
import { useWorkspaceRecord } from "../lib/workspace-records";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { CopyCheck } from "../ui/copy";
import { Menu } from "../ui/menu";
import { Popover } from "../ui/popover";
import { ResponsiveDialog, SheetBody, SheetIconButton } from "../ui/sheet";
import { InlineAlert } from "../ui/state";
import { IconLink, IconUserPlus, IconX } from "./icons";
import { UserAvatar } from "./UserAvatar";
import { getCurrentUser } from "./UserPicker";
import { useWorkspaceCollaborators } from "./WorkspaceCollaborators";

type ShareProps = {
  /** The session's workspace, whose people the sheet lists and changes. */
  workspaceId: string | null;
  /** The open session, where a new collaborator's notification points. */
  sessionId: string;
  /** What is being shared, for the heading. */
  title: string;
  /** Presence names minus your own devices (otherViewers). */
  viewers: string[];
  /** Copy a link to this session; `copied` is its confirmation. */
  onCopyLink: () => void;
  copied: boolean;
};

type Person = {
  name: string;
  role: "owner" | "collaborator" | "visitor";
  here: boolean;
  by?: string;
};

/**
 * Who a share sheet lists: the workspace's creator, then the people added to
 * it, then anyone else who has the session open right now. Each person once,
 * you included, so the list reads as the room rather than as "everyone but
 * me" like the header's face pile.
 */
function sharePeople(
  owner: string | null,
  collaborators: Array<{ name: string; by: string }>,
  viewers: string[],
): Person[] {
  const here = new Set(dedupeViewers(viewers).map((v) => personKey(v.name)));
  const me = personKey(getCurrentUser());
  if (me) here.add(me);
  const seen = new Set<string>();
  const people: Person[] = [];
  const add = (person: Omit<Person, "here">) => {
    const key = personKey(person.name);
    if (!key || seen.has(key)) return;
    seen.add(key);
    people.push({ ...person, here: here.has(key) });
  };
  if (owner) add({ name: owner, role: "owner" });
  for (const c of collaborators)
    add({ name: c.name, role: "collaborator", by: c.by });
  for (const { name } of dedupeViewers(viewers)) add({ name, role: "visitor" });
  return people;
}

function personState(person: Person, isMe: boolean): string {
  if (person.role === "owner") return isMe ? "Owner · you" : "Owner";
  if (isMe) return "You";
  if (person.here) return "Here now";
  if (person.role === "collaborator" && person.by)
    return `Added by ${person.by}`;
  return "";
}

/**
 * The body of Share: who is in this workspace, a way to add people, and the
 * session's link at the bottom for when a link is all you want to send.
 * People you add get the workspace in their own sidebar and one
 * notification. Shared by the header's popover and the phone sheet.
 */
function SharePanel({
  workspaceId,
  sessionId,
  viewers,
  onCopyLink,
  copied,
  inSheet = false,
}: Omit<ShareProps, "title"> & {
  /** In the sheet, whose sides are 24px rather than the popover's 16px. */
  inSheet?: boolean;
}) {
  const state = useWorkspaceCollaborators(workspaceId, sessionId);
  const workspace = useWorkspaceRecord(workspaceId);
  const me = personKey(getCurrentUser());
  const people = sharePeople(
    workspace?.createdBy || null,
    state?.collaborators ?? [],
    viewers,
  );
  const addable = state?.candidates.filter((name) => !state.isOn(name)) ?? [];
  return (
    <div className="flex flex-col gap-3">
      {state ? (
        <p className="m-0 text-supporting text-dim">
          People you add see it in their sidebar.
        </p>
      ) : (
        <p className="m-0 text-supporting text-dim">
          Anyone on your team with the link can open this session.
        </p>
      )}
      {addable.length > 0 && state && (
        <Menu.Root>
          <Menu.Trigger
            render={
              <Button
                variant="soft"
                size="md"
                icon={<IconUserPlus size={20} />}
                caret
              />
            }
          >
            Add people
          </Menu.Trigger>
          <Menu.Popup align="start" sideOffset={6} className="min-w-menu">
            {addable.map((name) => (
              <Menu.Item key={name} onClick={() => state.toggle(name)}>
                <UserAvatar name={name} size={22} />
                <span className="min-w-0 flex-1 truncate">{name}</span>
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Root>
      )}
      {state && people.length > 0 && (
        <ul className="m-0 flex list-none flex-col p-0" aria-label="People">
          {people.map((person) => {
            const isMe = personKey(person.name) === me;
            const label = personState(person, isMe);
            return (
              <li
                key={person.name}
                className="flex min-h-10 items-center gap-2.5 phone:min-h-11"
              >
                <UserAvatar name={person.name} size={24} />
                <span className="min-w-0 flex-1 truncate text-item-title text-fg">
                  {person.name}
                </span>
                {label && (
                  <span className="shrink-0 text-supporting text-dim">
                    {label}
                  </span>
                )}
                {person.role === "collaborator" && (
                  <Button
                    variant="quiet"
                    size="sm"
                    icon={<IconX size={20} />}
                    aria-label={`Remove ${person.name}`}
                    title={`Remove ${person.name}`}
                    onClick={() => state.toggle(person.name)}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {state?.error && (
        <InlineAlert appearance="plain">{state.error}</InlineAlert>
      )}
      {/* The rule runs the popup's full width; the button outdents by its
          own padding so the glyph lines up with the avatars above. */}
      <div
        className={cn(
          "border-t border-divider pt-2",
          inSheet ? "-mx-6 px-3.5" : "-mx-4 px-1.5",
        )}
      >
        <Button
          variant="ghost"
          size="md"
          icon={<CopyCheck copied={copied} idle={<IconLink size={20} />} />}
          onClick={onCopyLink}
        >
          {copied ? "Copied" : "Copy link"}
        </Button>
      </div>
    </div>
  );
}

/**
 * The session header's Share: a labelled button that opens who is in this
 * workspace and how to add more, with the link at the bottom. It replaced an
 * icon that only copied a link while adding people hid in the ⋯ menu.
 */
export function ShareButton(props: ShareProps) {
  return (
    <Popover.Root>
      <Popover.Trigger
        render={<Button variant="default" size="sm" />}
        title="Share this workspace"
      >
        Share
      </Popover.Trigger>
      <Popover.Popup
        side="bottom"
        align="end"
        sideOffset={8}
        elevation="lg"
        aria-label="Share"
        className="w-[min(340px,calc(100vw-24px))] p-4 pb-2"
      >
        <h2 className="m-0 mb-1 truncate text-item-title font-title text-fg">
          Share “{props.title}”
        </h2>
        <SharePanel {...props} />
      </Popover.Popup>
    </Popover.Root>
  );
}

/**
 * The same sheet from the ⋯ menu: a bottom sheet on a phone, a dialog on a
 * desktop header too narrow to carry the button.
 */
export function ShareDialog({
  open,
  onClose,
  ...props
}: ShareProps & { open: boolean; onClose: () => void }) {
  const isPhone = useIsPhone();
  return (
    <ResponsiveDialog
      open={open}
      onClose={onClose}
      phone={isPhone}
      label="Share"
      modalClassName="w-[min(400px,calc(100vw-24px))]"
    >
      <div className="flex shrink-0 items-center gap-3 px-6 pb-3 pt-0.5 desktop:pt-5">
        <h2 className="m-0 min-w-0 flex-1 truncate text-dialog-title font-title leading-tight text-fg">
          Share “{props.title}”
        </h2>
        <SheetIconButton aria-label="Close" onClick={onClose}>
          <IconX />
        </SheetIconButton>
      </div>
      <SheetBody className="px-6 pb-4">
        <SharePanel {...props} inSheet />
      </SheetBody>
    </ResponsiveDialog>
  );
}
