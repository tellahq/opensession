import { useState, type ComponentProps } from "react";
import * as stylex from "@stylexjs/stylex";
import { space } from "../../ui/tokens.stylex";
import { portalTargetFor, type PortalTarget } from "../../lib/portals";
import { Button } from "../../ui/button";
import { Menu, MENU_ICON, MenuLabel } from "../../ui/menu";
import { Dot } from "../../ui/status";
import { toast } from "../../ui/toast";
import {
  IconChevronLeft,
  IconGlobe,
  IconRefresh,
  IconStopSquare,
} from "../icons";
import { PortalPane } from "../PortalPane";
import { PortalsPage } from "../PortalsPanel";

type PortalsProps = ComponentProps<typeof PortalsPage>;

/**
 * The side panel's Portals tab. It is a browser: with a Portal running it
 * shows the app, and the menu left of the address bar switches between this
 * session's Portals, restarts or stops the one on screen, or lists them all
 * (the recipes to start and every service). With none running, that list is
 * the page.
 */
export function PanelPortals({
  sessionId,
  status,
  portal,
  onShowPortal,
  onStartPortal,
  onPortalAction,
}: {
  sessionId: string;
  status: PortalsProps["status"];
  /** The app on screen: the Portal pinned here, else the first running. */
  portal: PortalTarget | null;
  /** Show another Portal in this tab. */
  onShowPortal: (target: PortalTarget) => void;
  onStartPortal: PortalsProps["onStartPortal"];
  onPortalAction: PortalsProps["onPortalAction"];
}) {
  const [listing, setListing] = useState(false);
  const services = status?.services ?? [];
  const live = services.flatMap((service) => {
    const target = portalTargetFor(sessionId, service);
    return target ? [target] : [];
  });
  const service =
    portal?.sessionId === sessionId
      ? services.find((candidate) => candidate.key === portal.key)
      : undefined;

  if (!portal || listing)
    return (
      <div {...stylex.props(styles.list)}>
        {portal && (
          <div {...stylex.props(styles.back)}>
            <Button
              variant="ghost"
              size="md"
              icon={<IconChevronLeft size={20} />}
              onClick={() => setListing(false)}
            >
              {portal.name}
            </Button>
          </div>
        )}
        <PortalsPage
          sessionId={sessionId}
          status={status}
          activePortal={portal}
          onBack={() => setListing(false)}
          hideHeader
          onOpenPortal={(target) => {
            onShowPortal(target);
            setListing(false);
          }}
          onStartPortal={onStartPortal}
          onPortalAction={onPortalAction}
        />
      </div>
    );

  const act = (action: "stop" | "restart") => {
    if (!service || !onPortalAction) return;
    void onPortalAction(service.name, action).catch((cause: unknown) =>
      toast(cause instanceof Error ? cause.message : String(cause), {
        variant: "error",
      }),
    );
  };

  return (
    <PortalPane
      target={portal}
      commentSessionId={sessionId}
      inPanel
      leading={
        <Menu.Root>
          <Menu.Trigger
            render={
              <Button
                variant="ghost"
                size="sm"
                icon={<Dot tone="green" />}
                caret
                aria-label={`${portal.name}: switch or manage portals`}
                title="Portals"
              />
            }
          />
          <Menu.Popup align="start">
            {live.length > 0 && (
              <Menu.RadioGroup value={portal.key}>
                {live.map((target) => (
                  <Menu.RadioItem
                    key={target.key}
                    value={target.key}
                    closeOnClick
                    onClick={() => onShowPortal(target)}
                  >
                    <MenuLabel>{target.name}</MenuLabel>
                    <Menu.Check
                      on={
                        target.key === portal.key &&
                        target.sessionId === portal.sessionId
                      }
                    />
                  </Menu.RadioItem>
                ))}
              </Menu.RadioGroup>
            )}
            {service?.managed && onPortalAction && (
              <>
                <Menu.Separator />
                <Menu.Item onClick={() => act("restart")}>
                  <IconRefresh size={20} className={MENU_ICON} />
                  <MenuLabel>Restart {portal.name}</MenuLabel>
                </Menu.Item>
                <Menu.Item
                  disabled={!service.running}
                  onClick={() => act("stop")}
                >
                  <IconStopSquare size={20} className={MENU_ICON} />
                  <MenuLabel>Stop {portal.name}</MenuLabel>
                </Menu.Item>
              </>
            )}
            <Menu.Separator />
            <Menu.Item onClick={() => setListing(true)}>
              <IconGlobe size={20} className={MENU_ICON} />
              <MenuLabel>All portals</MenuLabel>
            </Menu.Item>
          </Menu.Popup>
        </Menu.Root>
      }
    />
  );
}

const styles = stylex.create({
  /** The list scrolls on its own: the panel body is clipped for the app. */
  list: { minHeight: 0, flex: 1, overflowY: "auto" },
  back: { paddingInline: space.s8, paddingTop: space.s8 },
});
