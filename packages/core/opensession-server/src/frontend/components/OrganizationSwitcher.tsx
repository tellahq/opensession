import React, { useState } from "react";
import { useOrganizationName } from "../hooks/useOrganizationIcon";
import { APP_LOGO_STATUS } from "../lib/app-header-classes";
import { appHeaderStyles } from "../ui/app-header-styles";
import { BASE_PATH } from "../lib/base";
import { SidebarToolRow } from "./sidebar/SidebarRowButton";
import { Button } from "../ui/button";
import { Menu, MENU_ICON } from "../ui/menu";
import { Modal } from "../ui/modal";
import { toast } from "../ui/toast";
import { Tooltip } from "../ui/tooltip";
import { IconTile } from "./BrandTile";
import { setupRequest } from "./setup-shared";
import { GithubMemberDialog } from "./SetupTeam";
import { DownloadAppsDialog } from "./DownloadAppsDialog";
import { isTouchPrimary } from "../lib/platform";
import { shortcutLabel } from "../lib/shortcuts";
import { openShortcutSheet } from "../lib/shortcut-sheet";
import {
  IconArrowDown,
  IconKeyboard,
  IconChevronsUpDown,
  IconCopy,
  IconGear,
  IconPeople,
  IconPlus,
  IconUserPlus,
} from "./icons";
import { OrganizationAppIcon } from "./OrganizationAppIcon";
import {
  AddOrganizationDialog,
  ManageOrganizationsDialog,
  organizationBridge,
  type OrganizationAccount,
  type OrganizationList,
} from "./OrganizationsDialog";
import * as stylex from "@stylexjs/stylex";
import { SELECTABLE } from "../ui/dialog-styles";
import { sx, type Styles } from "../ui/sx";
import {
  color,
  controlHeight,
  corner,
  media,
  motion,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { UsageLimitsMenuGroup } from "./shell/UsageLimits";
import {
  organizationRowMarker,
  organizationSize,
} from "../lib/integrations.stylex";

const styles = stylex.create({
  markBox: {
    position: "relative",
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  /** The picture's own box, which takes the notch the dot sits in. */
  markNotch: {
    display: "inline-flex",
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  markBoxMinibar: {
    width: organizationSize.minibarMark,
    height: organizationSize.minibarMark,
  },
  markBoxTopbar: { width: controlHeight.xl, height: controlHeight.xl },
  markFill: { width: "100%", height: "100%", objectFit: "cover" },
  markFillMinibar: {
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
  },
  markFillTopbar: {
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
  },
  rowMarkBox: {
    position: "relative",
    display: "inline-flex",
    width: organizationSize.rowMark,
    height: organizationSize.rowMark,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  smallMark: {
    width: controlHeight.xs,
    height: controlHeight.xs,
    borderRadius: radius.sm,
    objectFit: "cover",
    ["cornerShape"]: corner.squircle,
  },
  rowName: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: color.fg,
  },
  rowChevron: {
    marginLeft: `calc(-1 * ${space.s4})`,
    flexShrink: 0,
    color: {
      default: color.faint,
      [stylex.when.ancestor(":hover", organizationRowMarker)]: {
        default: null,
        [media.hover]: color.dim,
      },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  popup: { minWidth: organizationSize.menuMinWidth },
  head: {
    display: "flex",
    alignItems: "center",
    gap: space.s10,
    paddingInline: space.s8,
    paddingTop: space.s8,
    paddingBottom: space.s10,
  },
  headMarkBox: {
    position: "relative",
    display: "inline-flex",
    width: controlHeight.md,
    height: controlHeight.md,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  headMark: {
    width: controlHeight.md,
    height: controlHeight.md,
    borderRadius: radius.md,
    objectFit: "cover",
    ["cornerShape"]: corner.squircle,
  },
  headText: { minWidth: 0 },
  headName: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    // One rung above the rows (text.itemTitle) so the name still leads.
    fontSize: text.body,
    color: color.fg,
  },
  headStatus: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
  invite: {
    marginInline: space.s8,
    marginBottom: space.s8,
    width: "auto",
    justifyContent: "center",
    backgroundColor: {
      default: color.hover,
      ":is([data-highlighted])": color.pressed,
    },
    fontWeight: weight.medium,
  },
  groupHead: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    paddingRight: space.s2,
  },
  /** The menu's group label without its bottom pad, so it centres beside
   *  the two buttons. */
  groupLabel: {
    minWidth: 0,
    flex: 1,
    paddingBottom: 0,
  },
  /** A small icon button on the Organizations label: the row's box,
   *  squared. */
  orgAction: {
    width: {
      default: organizationSize.labelAction,
      [media.phone]: controlHeight.touch,
    },
    flexShrink: 0,
    justifyContent: "center",
    paddingInline: 0,
    color: { default: color.dim, ":is([data-highlighted])": color.fg },
  },
  accountMark: {
    display: "flex",
    width: controlHeight.xs,
    height: controlHeight.xs,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  unread: {
    borderRadius: radius.pill,
    backgroundColor: color.accent,
    paddingInline: space.s6,
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.onAccent,
    fontVariantNumeric: "tabular-nums",
  },
  /** The tick in the quieter ink. */
  check: { color: color.dim },
  link: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    borderRadius: radius.control,
    backgroundColor: color.panel,
    paddingInline: space.s12,
    paddingBlock: space.s8,
    fontSize: text.label,
    color: color.dim,
    ["cornerShape"]: corner.squircle,
  },
});

/**
 * The organization's picture with its connection dot. The dot sits in a notch
 * cut out of the picture, so the surface behind it shows as the dot's ring.
 */
function OrganizationMark({
  connected,
  status,
  box,
  icon,
}: {
  connected: boolean;
  /** Hover title for the dot; omit where the dot is decorative. */
  status?: string;
  box: Styles;
  icon: Styles;
}) {
  return (
    <span {...stylex.props(styles.markBox, box)}>
      <span
        {...stylex.props(styles.markNotch, appHeaderStyles.logoStatusCutout)}
      >
        <OrganizationAppIcon xstyle={icon} />
      </span>
      <span
        className={APP_LOGO_STATUS}
        style={{
          backgroundColor: connected ? "var(--green)" : "var(--red)",
        }}
        title={status}
        aria-hidden={status ? undefined : true}
      />
    </span>
  );
}

/** Active organization identity and account switcher. */
export function OrganizationSwitcher({
  connected,
  onOpenSettings,
  variant = "sidebar",
  account,
  places,
}: {
  connected: boolean;
  onOpenSettings: (section?: "general" | "members") => void;
  /** `minibar` is the new layout's icon-only trigger at the foot of the rail. */
  variant?: "sidebar" | "topbar" | "minibar";
  account?: React.ReactNode;
  places?: React.ReactNode;
}) {
  const name = useOrganizationName();
  const bridge = organizationBridge();
  const fallbackId = "current";
  const [accounts, setAccounts] = useState<OrganizationAccount[]>([
    { id: fallbackId, label: name, unread: 0, shortcut: null },
  ]);
  const [activeId, setActiveId] = useState(fallbackId);
  const [memberCount, setMemberCount] = useState<number | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);
  // The ⌘/ sheet is for a keyboard; a touch screen has nothing to list.
  const touch = isTouchPrimary;
  const sheetChord = shortcutLabel("shortcuts-help");
  const [invitedLogin, setInvitedLogin] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const status = connected ? "Connected" : "Reconnecting…";

  function applyList(result: OrganizationList) {
    setAccounts(result.accounts);
    setActiveId(result.activeId);
  }

  function loadAccounts() {
    void bridge
      ?.list?.()
      .then((result) => {
        if (result?.accounts.length) applyList(result);
      })
      .catch(() => {});
  }

  function loadMenu() {
    loadAccounts();
    void setupRequest<{ members: unknown[] }>("/api/setup/team")
      .then((result) => setMemberCount(result.members.length))
      .catch(() => setMemberCount(null));
  }

  const subtitle = `${status}${memberCount === null ? "" : ` · ${memberCount} ${memberCount === 1 ? "member" : "members"}`}`;
  const organizationUrl = `${window.location.origin}${BASE_PATH}/`;

  // A shell with `remove` gets the in-app dialog; older shells still open
  // their own setup page, which only makes sense with something to manage.
  const canManage = bridge?.remove
    ? true
    : !!bridge?.manage && accounts.length > 1;

  function openManage() {
    if (!bridge?.remove) {
      bridge?.manage?.();
      return;
    }
    loadAccounts();
    setManageOpen(true);
  }

  async function copyOrganizationLink() {
    await (async () => {
      await navigator.clipboard.writeText(organizationUrl);
      setCopied(true);
      toast("Organization link copied", { variant: "success" });
    })().catch(async () => {
      toast("Couldn’t copy the organization link", { variant: "error" });
    });
  }

  // The organization's picture with its connection dot, as the minibar's
  // tile (30px) or the phone top bar's (40px).
  const orgMark = (
    <OrganizationMark
      connected={connected}
      status={status}
      box={variant === "minibar" ? styles.markBoxMinibar : styles.markBoxTopbar}
      icon={[
        styles.markFill,
        variant === "minibar" ? styles.markFillMinibar : styles.markFillTopbar,
      ]}
    />
  );

  return (
    <>
      <Menu.Root onOpenChange={(open) => open && loadMenu()}>
        {variant === "minibar" || variant === "topbar" ? (
          <Menu.Trigger
            render={
              <Button
                variant="ghost"
                size={variant === "minibar" ? "xl" : "md"}
                icon={account ?? orgMark}
                aria-label={`Open organization menu, current: ${name}`}
              />
            }
          />
        ) : (
          <Menu.Trigger
            render={
              // The marker lets the chevron firm up with the row's hover.
              <SidebarToolRow
                className={stylex.props(organizationRowMarker).className}
              />
            }
            aria-label={`Open organization menu, current: ${name}`}
          >
            <OrganizationMark
              connected={connected}
              status={status}
              box={styles.rowMarkBox}
              icon={styles.smallMark}
            />
            <span {...stylex.props(styles.rowName)}>{name}</span>
            <IconChevronsUpDown
              size={20}
              {...stylex.props(styles.rowChevron)}
              aria-hidden="true"
            />
          </Menu.Trigger>
        )}

        <Menu.Popup
          side={account ? "top" : variant === "minibar" ? "right" : "bottom"}
          // At the foot of the rail the menu grows upward from the logo.
          align={variant === "minibar" ? "end" : "start"}
          sideOffset={5}
          xstyle={styles.popup}
        >
          <div {...stylex.props(styles.head)}>
            <OrganizationMark
              connected={connected}
              box={styles.headMarkBox}
              icon={styles.headMark}
            />
            <span {...stylex.props(styles.headText)}>
              <span {...stylex.props(styles.headName)}>{name}</span>
              <span {...sx(styles.headStatus, SELECTABLE)}>{subtitle}</span>
            </span>
          </div>
          {/* The one action this menu exists to offer besides switching, so
              it is a plate rather than a row: a soft button under the name. */}
          {places}
          <Menu.Item xstyle={styles.invite} onClick={() => setInviteOpen(true)}>
            <IconUserPlus size={20} className={MENU_ICON} />
            Invite member
          </Menu.Item>
          <Menu.Group>
            {/* Adding and managing act on the list, so they sit on its
                label as two small buttons rather than as rows of their own. */}
            <div {...stylex.props(styles.groupHead)}>
              <Menu.GroupLabel xstyle={styles.groupLabel}>
                Organizations
              </Menu.GroupLabel>
              {bridge?.inlineAdd && bridge.add && (
                <Tooltip label="Add organization">
                  <Menu.Item
                    aria-label="Add organization"
                    xstyle={styles.orgAction}
                    onClick={() => setAddOpen(true)}
                  >
                    <IconPlus size={20} />
                  </Menu.Item>
                </Tooltip>
              )}
              {canManage && (
                <Tooltip label="Manage organizations">
                  <Menu.Item
                    aria-label="Manage organizations"
                    xstyle={styles.orgAction}
                    onClick={openManage}
                  >
                    <IconGear size={20} />
                  </Menu.Item>
                </Tooltip>
              )}
            </div>
            <Menu.RadioGroup value={activeId}>
              {accounts.map((account) => {
                const active = account.id === activeId;
                return (
                  <Menu.RadioItem
                    key={account.id}
                    value={account.id}
                    closeOnClick
                    onClick={() => {
                      if (!active) bridge?.switch?.(account.id);
                    }}
                  >
                    <span {...stylex.props(styles.accountMark)}>
                      {active ? (
                        <OrganizationAppIcon xstyle={styles.smallMark} />
                      ) : (
                        <IconTile name={account.label} size={20} />
                      )}
                    </span>
                    <Menu.Label>{active ? name : account.label}</Menu.Label>
                    {account.unread > 0 && (
                      <span {...stylex.props(styles.unread)}>
                        {account.unread}
                      </span>
                    )}
                    {account.shortcut !== null && (
                      <Menu.Shortcut>⌘⇧{account.shortcut}</Menu.Shortcut>
                    )}
                    <Menu.Check on={active} xstyle={styles.check} />
                  </Menu.RadioItem>
                );
              })}
            </Menu.RadioGroup>
          </Menu.Group>
          <Menu.Separator />
          {/* The minibar has a usage ring of its own; without one (phones),
              the limits sit here, above the organization's rows. */}
          {variant !== "minibar" && (
            <>
              <UsageLimitsMenuGroup />
              <Menu.Separator />
            </>
          )}
          <Menu.Item onClick={() => onOpenSettings("members")}>
            <IconPeople size={20} className={MENU_ICON} />
            <Menu.Label>Members</Menu.Label>
          </Menu.Item>
          <Menu.Item onClick={() => setDownloadOpen(true)}>
            <IconArrowDown size={20} className={MENU_ICON} />
            <Menu.Label>Download apps</Menu.Label>
          </Menu.Item>
          {!touch && (
            <Menu.Item onClick={openShortcutSheet}>
              <IconKeyboard size={20} className={MENU_ICON} />
              <Menu.Label>Keyboard shortcuts</Menu.Label>
              {sheetChord && <Menu.Shortcut>{sheetChord}</Menu.Shortcut>}
            </Menu.Item>
          )}
          <Menu.Item onClick={() => onOpenSettings()}>
            <IconGear size={20} className={MENU_ICON} />
            <Menu.Label>Settings</Menu.Label>
          </Menu.Item>
        </Menu.Popup>
      </Menu.Root>
      <DownloadAppsDialog open={downloadOpen} onOpenChange={setDownloadOpen} />
      <AddOrganizationDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        bridge={bridge}
      />
      <ManageOrganizationsDialog
        open={manageOpen}
        onOpenChange={setManageOpen}
        bridge={bridge}
        list={{ activeId, accounts }}
        onListChange={applyList}
      />
      <GithubMemberDialog
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        inviteUrl={organizationUrl}
        title="Invite member"
        actionLabel="Invite member"
        onSaved={(login) => {
          setInviteOpen(false);
          setInvitedLogin(login);
          setCopied(false);
          setMemberCount((count) => (count === null ? count : count + 1));
        }}
      />
      <Modal.Root
        open={invitedLogin !== null}
        onOpenChange={(open) => {
          if (!open) setInvitedLogin(null);
        }}
      >
        <Modal.Content>
          <Modal.Header
            title="Member added"
            description={`@${invitedLogin || "member"} can now sign in to ${name} with GitHub.`}
          />
          <div {...stylex.props(styles.link)}>{organizationUrl}</div>
          <Modal.Footer>
            <Button variant="ghost" onClick={() => setInvitedLogin(null)}>
              Done
            </Button>
            <Button
              variant="primary"
              icon={<IconCopy size={20} />}
              onClick={() => void copyOrganizationLink()}
            >
              {copied ? "Copied" : "Copy invite link"}
            </Button>
          </Modal.Footer>
        </Modal.Content>
      </Modal.Root>
    </>
  );
}
