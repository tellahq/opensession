import React, { useState } from "react";
import { useOrganizationName } from "../hooks/useOrganizationIcon";
import { APP_LOGO_STATUS } from "../lib/app-header-classes";
import { BASE_PATH } from "../lib/base";
import { SIDEBAR_RAIL_GAP } from "../lib/sidebar-classes";
import { Button } from "../ui/button";
import { Menu, MENU_ICON } from "../ui/menu";
import { Modal } from "../ui/modal";
import { toast } from "../ui/toast";
import { Tooltip } from "../ui/tooltip";
import { IconTile } from "./BrandTile";
import { setupRequest } from "./setup-shared";
import { GithubMemberDialog } from "./SetupTeam";
import { DownloadAppsDialog } from "./DownloadAppsDialog";
import {
  IconArrowDown,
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

/** A small icon button on the Organizations label: the row's box, squared. */
const ORG_ACTION =
  "w-7 shrink-0 justify-center px-0 text-dim data-[highlighted]:text-fg phone:w-11";

/** Active organization identity and account switcher. */
export function OrganizationSwitcher({
  connected,
  onOpenSettings,
  variant = "sidebar",
}: {
  connected: boolean;
  onOpenSettings: (section?: "general" | "members") => void;
  /** `minibar` is the new layout's icon-only trigger at the top of the rail. */
  variant?: "sidebar" | "topbar" | "minibar";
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

  return (
    <>
      <Menu.Root onOpenChange={(open) => open && loadMenu()}>
        {variant === "minibar" ? (
          <Menu.Trigger
            className="focus-ring relative flex size-10 shrink-0 items-center justify-center rounded-control bg-transparent p-0 text-fg transition-[background-color,scale] hover:bg-hover active:scale-press motion-reduce:transform-none"
            aria-label={`Open organization menu, current: ${name}`}
          >
            <span className="relative inline-flex size-[30px] items-center justify-center">
              <OrganizationAppIcon className="size-[30px] rounded-md object-cover" />
              <span
                className={APP_LOGO_STATUS}
                style={{
                  background: connected ? "var(--green)" : "var(--red)",
                }}
                title={status}
              />
            </span>
          </Menu.Trigger>
        ) : variant === "topbar" ? (
          <Menu.Trigger
            className="focus-ring relative flex size-11 shrink-0 items-center justify-center rounded-control bg-transparent p-0 text-fg transition-[background-color,scale] active:scale-press active:bg-hover motion-reduce:transform-none"
            aria-label={`Open organization menu, current: ${name}`}
          >
            <span className="relative inline-flex size-10 items-center justify-center">
              <OrganizationAppIcon className="size-10 rounded-control object-cover" />
              <span
                className={APP_LOGO_STATUS}
                style={{
                  background: connected ? "var(--green)" : "var(--red)",
                }}
                title={status}
              />
            </span>
          </Menu.Trigger>
        ) : (
          <Menu.Trigger
            className={`group flex w-full items-center ${SIDEBAR_RAIL_GAP} rounded-control bg-transparent px-[calc(var(--sidebar-icon-left)-var(--sidebar-nav-x))] py-[var(--sidebar-tool-pad)] text-left text-body font-medium text-fg transition-[background-color,scale] hover:bg-hover active:scale-press phone:py-[13px] desktop:text-item-title motion-reduce:transform-none`}
            aria-label={`Open organization menu, current: ${name}`}
          >
            <span className="relative inline-flex size-[22px] shrink-0 items-center justify-center">
              <OrganizationAppIcon className="size-5 rounded-sm object-cover" />
              <span
                className={APP_LOGO_STATUS}
                style={{
                  background: connected ? "var(--green)" : "var(--red)",
                }}
                title={status}
              />
            </span>
            <span className="min-w-0 truncate">{name}</span>
            <IconChevronsUpDown
              size={20}
              className="-ml-1 shrink-0 text-faint transition-colors group-hover:text-dim"
              aria-hidden="true"
            />
          </Menu.Trigger>
        )}

        <Menu.Popup
          side={variant === "minibar" ? "right" : "bottom"}
          align="start"
          sideOffset={5}
          className="w-[264px] max-w-[calc(100vw-16px)]"
        >
          <div className="flex items-center gap-2.5 px-2 pt-2 pb-2.5">
            <span className="relative inline-flex size-8 shrink-0 items-center justify-center">
              <OrganizationAppIcon className="size-8 rounded-md object-cover" />
              <span
                className={APP_LOGO_STATUS}
                style={{
                  background: connected ? "var(--green)" : "var(--red)",
                }}
                aria-hidden="true"
              />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-item-title text-fg">
                {name}
              </span>
              <span className="block truncate text-supporting text-faint">
                {subtitle}
              </span>
            </span>
          </div>
          {/* The one action this menu exists to offer besides switching, so
              it is a plate rather than a row: a soft button under the name. */}
          <Menu.Item
            className="mx-2 mb-2 w-auto justify-center bg-hover font-medium data-[highlighted]:bg-pressed"
            onClick={() => setInviteOpen(true)}
          >
            <IconUserPlus size={20} className={MENU_ICON} />
            Invite member
          </Menu.Item>
          <Menu.Group>
            {/* Adding and managing act on the list, so they sit on its
                label as two small buttons rather than as rows of their own. */}
            <div className="flex items-center gap-0.5 pr-0.5">
              <Menu.GroupLabel className="min-w-0 flex-1 pb-0">
                Organizations
              </Menu.GroupLabel>
              {bridge?.inlineAdd && bridge.add && (
                <Tooltip label="Add organization">
                  <Menu.Item
                    aria-label="Add organization"
                    className={ORG_ACTION}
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
                    className={ORG_ACTION}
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
                    <span className="flex size-5 shrink-0 items-center justify-center">
                      {active ? (
                        <OrganizationAppIcon className="size-5 rounded-sm object-cover" />
                      ) : (
                        <IconTile name={account.label} size={20} />
                      )}
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      {active ? name : account.label}
                    </span>
                    {account.unread > 0 && (
                      <span className="rounded-full bg-accent px-1.5 text-meta font-semibold tabular-nums text-on-accent">
                        {account.unread}
                      </span>
                    )}
                    {account.shortcut !== null && (
                      <Menu.Shortcut>⌘⇧{account.shortcut}</Menu.Shortcut>
                    )}
                    <Menu.Check on={active} className="text-dim" />
                  </Menu.RadioItem>
                );
              })}
            </Menu.RadioGroup>
          </Menu.Group>
          <Menu.Separator />
          <Menu.Item onClick={() => onOpenSettings("members")}>
            <IconPeople size={20} className={MENU_ICON} />
            <span className="min-w-0 flex-1 truncate">Members</span>
          </Menu.Item>
          <Menu.Item onClick={() => setDownloadOpen(true)}>
            <IconArrowDown size={20} className={MENU_ICON} />
            <span className="min-w-0 flex-1 truncate">Download apps</span>
          </Menu.Item>
          <Menu.Item onClick={() => onOpenSettings()}>
            <IconGear size={20} className={MENU_ICON} />
            <span className="min-w-0 flex-1 truncate">Settings</span>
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
          <div className="truncate rounded-control bg-panel px-3 py-2 text-control-label text-dim">
            {organizationUrl}
          </div>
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
