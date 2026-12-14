import { useRef } from "react";
import * as stylex from "@stylexjs/stylex";
import { useIsPhone } from "../hooks/useIsPhone";
import { personKey } from "../lib/review-queue";
import { dedupeViewers } from "../lib/presence";
import { useWorkspaceRecord } from "../lib/workspace-records";
import { Button } from "../ui/button";
import { useCalmLayout } from "../lib/calm-layout";
import { CopyCheck } from "../ui/copy";
import { Menu } from "../ui/menu";
import { Popover } from "../ui/popover";
import {
  SplitButton,
  SplitButtonEnd,
  SplitButtonMain,
} from "../ui/split-button";
import { Tooltip } from "../ui/tooltip";
import { isApple } from "../lib/platform";
import { ResponsiveDialog, SheetBody, SheetIconButton } from "../ui/sheet";
import { InlineAlert } from "../ui/state";
import {
  color,
  controlHeight,
  geometry,
  leading,
  media,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import { shareScale } from "../lib/share.stylex";
import { IconLink, IconUserPlus, IconX } from "./icons";
import { UserAvatar } from "./UserAvatar";
import { getCurrentUser } from "./UserPicker";
import { useWorkspaceCollaborators } from "./WorkspaceCollaborators";

const styles = stylex.create({
  panel: { display: "flex", flexDirection: "column", gap: space.s12 },
  note: {
    margin: 0,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  menuPopup: { minWidth: geometry.popupMinWidth },
  menuName: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  people: {
    margin: 0,
    padding: 0,
    display: "flex",
    flexDirection: "column",
    listStyleType: "none",
  },
  person: {
    display: "flex",
    minHeight: {
      default: controlHeight.xl,
      [media.phone]: controlHeight.touch,
    },
    alignItems: "center",
    gap: space.s10,
  },
  personName: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.itemTitle,
    color: color.fg,
  },
  personState: {
    flexShrink: 0,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  /** The rule runs the popup's full width; the button outdents by its own
   *  padding so the glyph lines up with the avatars above. */
  linkRow: {
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderTopColor: color.divider,
    paddingTop: space.s8,
  },
  linkRowPopover: {
    marginInline: `calc(-1 * ${space.s16})`,
    paddingInline: space.s6,
  },
  /** The sheet's sides are 24px rather than the popover's 16px. */
  linkRowSheet: {
    marginInline: `calc(-1 * ${space.s24})`,
    paddingInline: space.s14,
  },
  popover: {
    width: shareScale.popoverWidth,
    padding: space.s16,
    paddingBottom: space.s8,
  },
  popoverTitle: {
    margin: 0,
    marginBottom: space.s4,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.itemTitle,
    fontWeight: weight.title,
    color: color.fg,
  },
  dialog: { width: shareScale.dialogWidth },
  dialogHeader: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s12,
    paddingInline: space.s24,
    paddingTop: { default: space.s2, [media.desktop]: space.s20 },
    paddingBottom: space.s12,
  },
  dialogTitle: {
    margin: 0,
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.dialogTitle,
    lineHeight: leading.tight,
    fontWeight: weight.title,
    color: color.fg,
  },
  dialogBody: { paddingInline: space.s24, paddingBottom: space.s16 },
});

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
    <div {...stylex.props(styles.panel)}>
      {state ? (
        <p {...stylex.props(styles.note)}>
          People you add see it in their sidebar.
        </p>
      ) : (
        <p {...stylex.props(styles.note)}>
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
          <Menu.Popup align="start" sideOffset={6} xstyle={styles.menuPopup}>
            {addable.map((name) => (
              <Menu.Item key={name} onClick={() => state.toggle(name)}>
                <UserAvatar name={name} size={22} />
                <span {...stylex.props(styles.menuName)}>{name}</span>
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Root>
      )}
      {state && people.length > 0 && (
        <ul {...stylex.props(styles.people)} aria-label="People">
          {people.map((person) => {
            const isMe = personKey(person.name) === me;
            const label = personState(person, isMe);
            return (
              <li key={person.name} {...stylex.props(styles.person)}>
                <UserAvatar name={person.name} size={24} />
                <span {...stylex.props(styles.personName)}>{person.name}</span>
                {label && (
                  <span {...stylex.props(styles.personState)}>{label}</span>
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
      <div
        {...stylex.props(
          styles.linkRow,
          inSheet ? styles.linkRowSheet : styles.linkRowPopover,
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
 * workspace and how to add more, with the link at the bottom. Its link end
 * copies the link in one click, as the header's old link icon did, and so
 * does a ⌘-click (Ctrl-click) on Share itself.
 */
export function ShareButton(props: ShareProps) {
  const calm = useCalmLayout();
  // The popup hangs from the whole pill, so its edge lines up with the link
  // end rather than with the Share half.
  const pill = useRef<HTMLDivElement>(null);
  const share = (
    <Popover.Root>
      <Popover.Trigger
        render={
          calm ? (
            <Button variant="ghost" size="sm" />
          ) : (
            <SplitButtonMain variant="default" size="sm" />
          )
        }
        title={`Share this workspace (${isApple ? "⌘" : "Ctrl"}-click to copy the link)`}
        onClick={(event) => {
          if (!(isApple ? event.metaKey : event.ctrlKey)) return;
          event.preventBaseUIHandler();
          props.onCopyLink();
        }}
      >
        Share
      </Popover.Trigger>
      <Popover.Popup
        side="bottom"
        align="end"
        sideOffset={8}
        anchor={calm ? undefined : pill}
        elevation="lg"
        aria-label="Share"
        xstyle={styles.popover}
      >
        <h2 {...stylex.props(styles.popoverTitle)}>Share “{props.title}”</h2>
        <SharePanel {...props} />
      </Popover.Popup>
    </Popover.Root>
  );
  // The panel itself carries Copy link, as does the modifier-click shortcut.
  if (calm) return share;
  return (
    <SplitButton ref={pill} aria-label="Share">
      {share}
      <Tooltip label={props.copied ? "Copied" : "Copy link"}>
        <SplitButtonEnd
          variant="default"
          size="sm"
          icon={
            <CopyCheck copied={props.copied} idle={<IconLink size={20} />} />
          }
          aria-label="Copy link"
          onClick={props.onCopyLink}
        />
      </Tooltip>
    </SplitButton>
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
      modalXstyle={styles.dialog}
    >
      <div {...stylex.props(styles.dialogHeader)}>
        <h2 {...stylex.props(styles.dialogTitle)}>Share “{props.title}”</h2>
        <SheetIconButton aria-label="Close" onClick={onClose}>
          <IconX />
        </SheetIconButton>
      </div>
      <SheetBody xstyle={styles.dialogBody}>
        <SharePanel {...props} inSheet />
      </SheetBody>
    </ResponsiveDialog>
  );
}
