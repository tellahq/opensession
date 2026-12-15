import {
  cloneElement,
  forwardRef,
  isValidElement,
  useSyncExternalStore,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";
import { useNavigation } from "../../hooks/useNavigation";
import { useChannelNotifications } from "../../hooks/useChannelNotifications";
import { useChannelMutes } from "../../lib/channel-mute";
import type { Route } from "../../lib/app-route";
import {
  parseMinibarItems,
  setMinibarItemShown,
  useMinibarItems,
} from "../../lib/minibar-pref";
import type { Place } from "../../lib/new-layout-place";
import {
  onSidebarToolsChanged,
  readHiddenSidebarTools,
} from "../../lib/sidebar-tools";
import { PLAIN_ID, setSupportSurface } from "../../lib/support-surface";
import type { MinibarItemId } from "../../lib/minibar-items";
import {
  connectionStatusLabel,
  useConnectionStatus,
} from "../../lib/connection-status";
import { Button } from "../../ui/button";
import { Spinner } from "../../ui/spinner";
import { cn } from "../../ui/cn";
import * as stylex from "@stylexjs/stylex";
import { appBodyMarker } from "../../ui/markers.stylex";
import {
  color,
  controlHeight,
  geometry,
  media,
  motion,
  sidebarScale,
  space,
  stroke,
} from "../../ui/tokens.stylex";
import { bubbleHostMarker, minibarScale } from "../../lib/shell.stylex";
import { updateToastScale } from "../../lib/sidebar.stylex";
import {
  ContextMenu,
  Menu,
  MENU_ICON,
  MenuLabel,
  MenuSubmenuArrow,
} from "../../ui/menu";
import { Dot } from "../../ui/status";
import { a11y } from "../../ui/visually-hidden";
import { Tooltip } from "../../ui/tooltip";
import { IconDotsHorizontal, IconMessages, IconSliders } from "../icons";
import { MINIBAR_ITEMS, type MinibarItem } from "./minibar-model";
import { BubbleGlyph, type BubbleGlyphId } from "./BubbleGlyph";
import { useMinibarIconsPref } from "../../lib/minibar-icons-pref";
import { useMaterialPref } from "../../lib/glass-pref";
import { useHiddenChannels } from "../../lib/channel-sections";
import {
  hasUnreadConversation,
  useSlackConversations,
} from "../../lib/slack-conversations";
import { OrganizationSwitcher } from "../OrganizationSwitcher";
import { UsageLimitsTile } from "./UsageLimits";
import { UserAvatar } from "../UserAvatar";
import { useCurrentUser } from "../UserPicker";
import { IconChevronLeft, IconConnectApps } from "../icons";
import { sidebarStyles } from "../../lib/sidebar-classes";
import { calmRows } from "../sidebar/calm-rows";
import { SidebarToolRow } from "../sidebar/SidebarRowButton";
import { SidebarToolRowBody } from "../sidebar/SidebarToolsNav";
import { lightsUp, muteOf } from "../../lib/channel-mute-model";
import { staysHidden } from "../../lib/channel-section-model";

/** Inside the desktop shell, whose traffic lights reach past the rail. */
const SHELL = ":is(html.wco *)";
/** A shell that cannot move its traffic lights keeps the 48px window row. */
const SHELL_FIXED_ROW = ":is(html.wco:not(.titlebar-follows-row) *)";

/** The status glyph slides up into place, as the update control does. */
const statusIn = stylex.keyframes({
  from: { opacity: 0, transform: updateToastScale.from },
  to: { opacity: 1, transform: updateToastScale.to },
});

const styles = stylex.create({
  glyph: { position: "relative", display: "inline-flex" },
  // Something new in the place: a dot on the glyph's top right corner.
  unreadDot: {
    pointerEvents: "none",
    position: "absolute",
    top: minibarScale.dotBleed,
    right: minibarScale.dotBleed,
  },
  /**
   * The rail. In the desktop shell the places start under the traffic
   * lights, and the first one is centred on the sidebar's place title: 40px
   * under the 44px row a shell that moves its lights uses, 44px under the
   * 48px row an older shell keeps (its title sits 4px lower). A hairline
   * divides it from the sidebar, stopping short of the window's bottom edge
   * by the workspace panel's own 4px gap, so the two end on one line; in the shell it starts under the lights' row. With
   * the sidebar closed there is nothing to divide: the panel sits right
   * beside the rail.
   */
  rail: {
    position: "relative",
    display: "flex",
    width: minibarScale.width,
    flexShrink: 0,
    flexDirection: "column",
    alignItems: "center",
    gap: space.s4,
    paddingTop: {
      default: space.s8,
      [SHELL]: space.s40,
      [SHELL_FIXED_ROW]: minibarScale.shellTopFixedRow,
    },
    paddingBottom: space.s8,
    "::after": {
      content: '""',
      pointerEvents: "none",
      position: "absolute",
      top: { default: 0, [SHELL]: geometry.desktopHeaderHeight },
      bottom: space.s4,
      right: 0,
      width: stroke.hairline,
      backgroundColor: color.divider,
      display: {
        default: null,
        [stylex.when.ancestor(":is([data-sidebar-collapsed])", appBodyMarker)]:
          "none",
      },
    },
  },
  places: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: space.s4,
  },
  // Bubbles have no plate to set them apart, only the air around them.
  placesBubbly: { gap: space.s8 },
  primary: {
    display: "flex",
    flexDirection: "column",
    maxHeight: "40%",
    overflowY: "auto",
    scrollbarWidth: "none",
    gap: { default: space.s0, [media.desktop]: space.s2 },
    flexShrink: 0,
    paddingLeft: sidebarScale.navXVar,
    paddingRight: sidebarScale.navXDesktop,
    paddingBottom: space.s8,
  },
  returnRow: { display: "flex", alignItems: "center" },
  empty: { paddingBottom: space.s0 },
  footer: {
    display: "flex",
    alignItems: "center",
    gap: space.s4,
    flexShrink: 0,
    paddingLeft: space.s8,
    paddingTop: space.s4,
    paddingBottom: space.s8,
  },
  spacer: { minHeight: 0, flex: 1 },
  // A menu row's glyph column is 20px; the minibar draws its glyphs at 24.
  menuIconSlot: { display: "inline-flex", flexShrink: 0 },
  menuGlyph: { width: space.s20, height: space.s20 },
  check: { color: color.dim },
  status: {
    display: "grid",
    width: controlHeight.xl,
    height: controlHeight.xl,
    flexShrink: 0,
    placeItems: "center",
    color: color.accentInk,
    animationName: {
      default: statusIn,
      [media.reducedMotion]: "none",
    },
    animationDuration: motion.long,
    animationTimingFunction: motion.ease,
  },
});

/** A glyph drawn at a menu row's size rather than the rail's. */
function menuGlyph(icon: ReactNode): ReactNode {
  if (!isValidElement<{ className?: string }>(icon)) return icon;
  return cloneElement(icon, {
    className: cn(
      icon.props.className,
      stylex.props(styles.menuGlyph).className,
    ),
  });
}

function PlaceGlyph({
  icon,
  unread,
  badged = false,
}: {
  icon: ReactNode;
  unread: boolean;
  /** The glyph draws its own badge (a bubble's), so no dot here. */
  badged?: boolean;
}) {
  return (
    <span {...stylex.props(styles.glyph)}>
      {icon}
      {unread && !badged && <Dot tone="red" xstyle={styles.unreadDot} />}
    </span>
  );
}

/**
 * The rail itself, which the minibar's right-click menu renders its trigger
 * as. `data-minibar`: the workspace shell reads it to drop its edge shadow
 * (WORKSPACE_SHELL, lib/app-shell-classes.ts).
 */
const MinibarRail = forwardRef<HTMLElement, ComponentPropsWithoutRef<"nav">>(
  function MinibarRail(props, ref) {
    return (
      <nav
        ref={ref}
        aria-label="Places"
        data-minibar
        {...props}
        // `wco-chrome`: the desktop shell drags the window by the rail.
        className={cn("wco-chrome", stylex.props(styles.rail).className)}
      />
    );
  },
);

function PlaceButton({
  label,
  active,
  unread = false,
  onClick,
  onWarm,
  icon,
  badged,
}: {
  label: string;
  active: boolean;
  /** Something new waits there. */
  unread?: boolean;
  onClick: () => void;
  /** A hover: start loading what the click opens. */
  onWarm?: () => void;
  icon: ReactNode;
  badged?: boolean;
}) {
  return (
    <Tooltip label={label} side="right">
      <Button
        // A bubble is its own plate: its tile drops the wash and Glass's
        // raised plate behind it.
        variant={badged ? "tile-bubble" : "tile"}
        size="xl"
        icon={<PlaceGlyph icon={icon} unread={unread} badged={badged} />}
        aria-label={unread ? `${label}, new activity` : label}
        // Lights the tile: Button's lit state covers the place you are in.
        aria-current={active ? "page" : undefined}
        // A bubble reads its tile's hover, press and open state.
        xstyle={badged ? bubbleHostMarker : undefined}
        // Called bare: a navigation action handed the click event would read
        // it as its own optional argument.
        onClick={() => onClick()}
        onPointerEnter={onWarm}
      />
    </Tooltip>
  );
}

// The places the Bubbly minibar icons setting draws as bubbles, and the
// pinned pages that have bubble artwork. Other pinned pages keep their
// stroked glyphs.
const BUBBLE_PLACES: ReadonlySet<string> = new Set<BubbleGlyphId>([
  "sessions",
  "channels",
  "team",
  "support",
  "library",
  "meetings",
]);

function isBubblePlace(id: string): id is BubbleGlyphId {
  return BUBBLE_PLACES.has(id);
}

type PlaceActions = Pick<
  ComponentPropsWithoutRef<typeof Minibar>,
  "onOpenPlace" | "onOpenSessions" | "place" | "route"
>;

function useOpenShortcut(onOpenPlace: PlaceActions["onOpenPlace"]) {
  const navigation = useNavigation();
  return (item: MinibarItem) => {
    const open = () => item.open(navigation);
    if (item.place && item.place !== "sessions") onOpenPlace(item.place, open);
    else open();
  };
}

function SidebarChoices() {
  const shown = parseMinibarItems(useMinibarItems(true));
  return (
    <MinibarItemToggles
      shown={shown}
      onToggle={(id, on) => setMinibarItemShown(id, on, true)}
    />
  );
}

function ShortcutMenu({
  onOpenPlace,
  current,
}: Pick<PlaceActions, "onOpenPlace"> & { current?: Place }) {
  const open = useOpenShortcut(onOpenPlace);
  return (
    <>
      {MINIBAR_ITEMS.filter(
        (item) => !current || (item.place && item.place !== current),
      ).map((item) => (
        <Menu.Item key={item.id} onClick={() => open(item)}>
          <span className={MENU_ICON_SLOT}>{menuGlyph(item.icon)}</span>
          <MenuLabel>{item.label}</MenuLabel>
        </Menu.Item>
      ))}
    </>
  );
}

export function CalmPlaces({
  place,
  route,
  onOpenSessions,
  onOpenPlace,
}: PlaceActions) {
  const navigation = useNavigation();
  useChannelNotifications(
    route.view === "channels" ? route.id : undefined,
    (id, thread) => navigation.openChannels(id, thread),
  );
  const hidden = useHiddenChannels();
  const mutes = useChannelMutes();
  const unread = useSlackConversations().payload?.conversations.filter(
    (c) => c.unread && !staysHidden(c, hidden) && lightsUp(muteOf(mutes, c.id)),
  ).length;
  const open = useOpenShortcut(onOpenPlace);
  const shown = parseMinibarItems(useMinibarItems(true));
  const home = place === "sessions";
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger
        render={
          <nav
            aria-label="Places"
            {...stylex.props(
              sidebarStyles.density,
              calmRows.density,
              sidebarStyles.placeRows,
              sidebarStyles.navX,
              styles.primary,
              home && !shown.size && styles.empty,
            )}
          />
        }
      >
        {home ? (
          MINIBAR_ITEMS.filter((item) => shown.has(item.id)).map((item) => {
            const active = item.onPage?.(route) ?? false;
            return (
              <SidebarToolRow
                key={item.id}
                active={active}
                aria-current={active ? "page" : undefined}
                onPointerEnter={item.warm}
                onClick={() => open(item)}
              >
                <SidebarToolRowBody
                  icon={item.icon}
                  label={item.label}
                  active={active}
                  count={item.id === "channels" ? unread : undefined}
                  countLabel={`${unread} unread conversations`}
                />
              </SidebarToolRow>
            );
          })
        ) : (
          <div {...stylex.props(styles.returnRow)}>
            <SidebarToolRow
              onClick={() => onOpenSessions()}
              aria-label="Back to Sessions"
            >
              <SidebarToolRowBody
                icon={<IconChevronLeft size={22} />}
                label="Sessions"
                active={false}
                count={navigation.unreadChats.length}
              />
            </SidebarToolRow>
            <Menu.Root>
              <Menu.Trigger
                render={
                  <Button
                    variant="ghost"
                    icon={<IconDotsHorizontal size={20} />}
                    aria-label="Switch place"
                  />
                }
              />
              <Menu.Popup align="end">
                <ShortcutMenu current={place} onOpenPlace={onOpenPlace} />
              </Menu.Popup>
            </Menu.Root>
          </div>
        )}
      </ContextMenu.Trigger>
      <ContextMenu.Popup>
        <SidebarChoices />
      </ContextMenu.Popup>
    </ContextMenu.Root>
  );
}

export function CalmFooter({
  connected,
  onOpenPlace,
  accessory,
}: Pick<
  ComponentPropsWithoutRef<typeof Minibar>,
  "connected" | "onOpenPlace" | "accessory"
>) {
  const navigation = useNavigation();
  const user = useCurrentUser();
  return (
    <div {...stylex.props(styles.footer, sidebarStyles.trailingInset)}>
      <OrganizationSwitcher
        connected={connected}
        onOpenSettings={navigation.openSettings}
        variant="topbar"
        account={<UserAvatar name={user} size={24} />}
        places={
          <>
            <Menu.SubmenuRoot>
              <Menu.SubmenuTrigger>
                <IconDotsHorizontal size={20} className={MENU_ICON} />
                <MenuLabel>More places</MenuLabel>
                <MenuSubmenuArrow />
              </Menu.SubmenuTrigger>
              <Menu.Popup>
                <ShortcutMenu onOpenPlace={onOpenPlace} />
              </Menu.Popup>
            </Menu.SubmenuRoot>
            <Menu.SubmenuRoot>
              <Menu.SubmenuTrigger>
                <IconSliders size={20} className={MENU_ICON} />
                <MenuLabel>Show in sidebar</MenuLabel>
                <MenuSubmenuArrow />
              </Menu.SubmenuTrigger>
              <Menu.Popup>
                <SidebarChoices />
              </Menu.Popup>
            </Menu.SubmenuRoot>
            <Menu.Separator />
          </>
        }
      />
      <ConnectionStatusTile />
      <div {...stylex.props(styles.spacer)} />
      {accessory}
      <Tooltip label="Connect apps" side="top">
        <Button
          variant="ghost"
          icon={<IconConnectApps size={20} />}
          aria-label="Connect apps"
          onClick={() => navigation.openSettings("connections")}
        />
      </Tooltip>
    </div>
  );
}

function useSupportIsPage(): boolean {
  return useSyncExternalStore(
    onSidebarToolsChanged,
    () => !readHiddenSidebarTools().has(PLAIN_ID),
    () => true,
  );
}

const MENU_ICON_SLOT = cn(
  MENU_ICON,
  stylex.props(styles.menuIconSlot).className,
);

/**
 * Puts an item in the minibar or takes it out. Support stands in the bar only
 * while its queue is a page of its own (lib/support-surface.ts), so ticking it
 * makes it one: the band in the session list gives way, as it does when
 * Support is placed as a tool from the sidebar's own menu.
 */
function setItemShown(
  id: MinibarItemId,
  on: boolean,
  supportIsPage: boolean,
): void {
  if (on && id === "support" && !supportIsPage) setSupportSurface("page");
  setMinibarItemShown(id, on);
}

/**
 * A tick per item the minibar can carry, places first, then pages. Shared by
 * the minibar's right-click menu and ⋯ → Show in minibar, which are two ways
 * to the same choice. Rows stay open on click, so pinning three pages is one
 * visit.
 */
function MinibarItemToggles({
  shown,
  onToggle,
}: {
  shown: ReadonlySet<string>;
  onToggle: (id: MinibarItemId, on: boolean) => void;
}) {
  const items = MINIBAR_ITEMS;
  const places = items.filter((item) => item.place);
  const pages = items.filter((item) => !item.place);
  const row = (item: MinibarItem) => (
    <Menu.CheckboxItem
      key={item.id}
      checked={shown.has(item.id)}
      onCheckedChange={(on) => onToggle(item.id, on)}
    >
      <span className={MENU_ICON_SLOT}>{menuGlyph(item.icon)}</span>
      <MenuLabel>{item.label}</MenuLabel>
      <Menu.Check on={shown.has(item.id)} size={20} xstyle={styles.check} />
    </Menu.CheckboxItem>
  );
  return (
    <>
      <Menu.Group>
        <Menu.GroupLabel>Places</Menu.GroupLabel>
        {places.map(row)}
      </Menu.Group>
      <Menu.Separator />
      <Menu.Group>
        <Menu.GroupLabel>Pages</Menu.GroupLabel>
        {pages.map(row)}
      </Menu.Group>
    </>
  );
}

/**
 * The new layout's left edge: the places at the top, then usage limits and
 * the organization (whose menu holds Settings) at the bottom. It is the only
 * part of the window left on the chrome material; the sidebar and the
 * workspace sit on the page beside it.
 *
 * What it carries besides Sessions is yours to choose: right-click it, or
 * use ⋯ → Show in minibar, to drop a place or pin a single page beside them
 * (lib/minibar-pref.ts). Whatever is left out sits in the ⋯ menu.
 *
 * Desktop only. In the desktop shell the traffic lights sit over its top, so
 * the places start one header row down and the column is a drag region
 * (`wco-chrome`, base-platform.css).
 */
export function Minibar({
  place,
  route,
  onOpenSessions,
  onOpenPlace,
  onRevealSidebar,
  connected,
  accessory,
}: {
  place: Place;
  route: Route;
  /** Show your own list (the route controller's `openSessions`). */
  onOpenSessions: () => void;
  /** Go to another place: the page you last had open there, or else
   *  `openDefault` (the route controller's `openPlace`). */
  onOpenPlace: (
    place: Exclude<Place, "sessions">,
    openDefault: () => void,
  ) => void;
  /** Open the sidebar if it is closed: a place is its list, so going to
   *  one shows it. */
  onRevealSidebar: () => void;
  connected: boolean;
  /** Sits above Settings, under the connection status: the Update nudge,
   *  as an icon. */
  accessory?: ReactNode;
}) {
  const navigation = useNavigation();
  const supportIsPage = useSupportIsPage();
  const toggle = (id: MinibarItemId, on: boolean) =>
    setItemShown(id, on, supportIsPage);
  const minibarIcons = useMinibarIconsPref();
  // Calm style keeps the minibar flat whatever the icons setting says.
  const iconStyle = useMaterialPref() === "calm" ? "flat" : minibarIcons;
  // A place's glyph, or its bubble under the Bubbly minibar icons setting.
  // A bubble carries its own glossy badge; a flat glyph gets the plain red
  // dot, like the bell.
  const bubbly = (id: string) => iconStyle !== "flat" && isBubblePlace(id);
  const glyph = (id: string, flat: ReactNode, unread: boolean) =>
    iconStyle !== "flat" && isBubblePlace(id) ? (
      <BubbleGlyph
        id={id}
        quiet={iconStyle === "bubbly-open"}
        unread={unread}
      />
    ) : (
      flat
    );
  const stored = parseMinibarItems(useMinibarItems());
  // Support stands in the bar only while its queue is a page of its own;
  // placed as the band in the session list, or off, it waits in ⋯ until
  // ticked back (which makes it a page again).
  const shown: ReadonlySet<string> = supportIsPage
    ? stored
    : new Set([...stored].filter((id) => id !== "support"));
  const inBar = MINIBAR_ITEMS.filter((item) => shown.has(item.id));
  const inMore = MINIBAR_ITEMS.filter((item) => !shown.has(item.id));
  // A pinned page lights instead of the place it belongs to: one lit tile
  // says where you are.
  const pinnedHere = inBar.find((item) => item.onPage?.(route));
  useChannelNotifications(
    route.view === "channels" ? route.id : undefined,
    (id, thread) => navigation.openChannels(id, thread),
  );
  const channelsUnread = hasUnreadConversation(
    useSlackConversations().payload?.conversations,
    useHiddenChannels(),
    useChannelMutes(),
  );
  const unread = (item: MinibarItem) =>
    item.id === "channels" && channelsUnread;
  // A place reopens what you last had open in it; a pinned page opens
  // itself.
  const open = (item: MinibarItem) => {
    const openDefault = () => item.open(navigation);
    if (!item.place || item.place === "sessions") return openDefault();
    onOpenPlace(item.place, openDefault);
    onRevealSidebar();
  };

  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger render={<MinibarRail />}>
        <div
          {...stylex.props(
            styles.places,
            iconStyle !== "flat" && styles.placesBubbly,
          )}
        >
          <PlaceButton
            label="Sessions"
            active={place === "sessions" && !pinnedHere}
            // Your own chats with something you have not read yet (the same
            // list the next-unread button walks).
            unread={navigation.unreadChats.length > 0}
            // Sessions is always your own list (filterForPlace,
            // lib/sidebar-filter.ts), however you reach it.
            onClick={() => {
              onOpenSessions();
              onRevealSidebar();
            }}
            icon={glyph(
              "sessions",
              <IconMessages size={24} />,
              navigation.unreadChats.length > 0,
            )}
            badged={bubbly("sessions")}
          />
          {inBar.map((item) => (
            <PlaceButton
              key={item.id}
              label={item.label}
              active={
                item.place
                  ? !pinnedHere && place === item.place
                  : item === pinnedHere
              }
              // The inbox lives in Activity, so its unread notifications do.
              unread={unread(item)}
              onClick={() => open(item)}
              // Not when it is the place on screen: the click changes
              // nothing then.
              onWarm={place === item.place ? undefined : item.warm}
              icon={glyph(item.id, item.icon, unread(item))}
              badged={bubbly(item.id)}
            />
          ))}
          <Menu.Root>
            <Tooltip label="More" side="right">
              <Menu.Trigger
                render={
                  <Button
                    variant="ghost"
                    size="xl"
                    icon={
                      <PlaceGlyph
                        icon={<IconDotsHorizontal size={24} />}
                        // Something new in a place that is not in the bar.
                        unread={inMore.some(unread)}
                      />
                    }
                    aria-label="More"
                  />
                }
              />
            </Tooltip>
            <Menu.Popup side="right" align="start">
              {inMore.map((item) => (
                <Menu.Item key={item.id} onClick={() => open(item)}>
                  <span className={MENU_ICON_SLOT}>
                    <PlaceGlyph
                      icon={menuGlyph(item.icon)}
                      unread={unread(item)}
                    />
                  </span>
                  <MenuLabel>{item.label}</MenuLabel>
                </Menu.Item>
              ))}
              {inMore.length > 0 && <Menu.Separator />}
              <Menu.SubmenuRoot>
                <Menu.SubmenuTrigger>
                  <IconSliders size={20} className={MENU_ICON} />
                  <MenuLabel>Show in minibar</MenuLabel>
                  <MenuSubmenuArrow />
                </Menu.SubmenuTrigger>
                <Menu.Popup>
                  <MinibarItemToggles shown={shown} onToggle={toggle} />
                </Menu.Popup>
              </Menu.SubmenuRoot>
            </Menu.Popup>
          </Menu.Root>
        </div>
        <div {...stylex.props(styles.spacer)} />
        <ConnectionStatusTile />
        {accessory}
        <UsageLimitsTile />
        {/* Settings lives in the organization's menu. */}
        <OrganizationSwitcher
          connected={connected}
          onOpenSettings={navigation.openSettings}
          variant="minibar"
        />
      </ContextMenu.Trigger>
      <ContextMenu.Popup>
        <MinibarItemToggles shown={shown} onToggle={toggle} />
      </ContextMenu.Popup>
    </ContextMenu.Root>
  );
}

/**
 * A restart or a lost connection, while it lasts: an accent ring above the
 * usage ring, where the Update nudge lands once a restart shipped new code.
 * It replaces the status toast, which sat on the composer.
 */
function ConnectionStatusTile() {
  const status = useConnectionStatus();
  if (!status) return null;
  const label = connectionStatusLabel(status);
  return (
    <Tooltip label={label} side="right">
      <span role="status" {...stylex.props(styles.status)}>
        <Spinner size="lg" />
        <span {...stylex.props(a11y.visuallyHidden)}>{label}</span>
      </span>
    </Tooltip>
  );
}
