import React from "react";
import { cn } from "../../ui/cn";
import {
  TAB_SESSION_FIXED,
  tabClass,
  type TabState,
} from "../../lib/session-tab-classes";

type SessionTabProps = TabState &
  Omit<React.ComponentPropsWithoutRef<"div">, "role" | "className"> & {
    /** A view pane's tab (Review, Assets), not a session's. `session-tab-view`
     *  is a hook: app-shell-classes and the phone header read it. */
    view?: boolean;
    /** The new layout's session tab: one width, open or not. */
    fixedWidth?: boolean;
    /** Keep room at the end for a close that is always shown (an empty tab). */
    closeRoom?: boolean;
  };

/**
 * One tab in the strip: a `role="tab"` box whose look is its state. The
 * strip's context menus render their trigger as this, so the tab's look
 * comes from its state rather than from classes written at the trigger.
 */
export const SessionTab = React.forwardRef<HTMLDivElement, SessionTabProps>(
  function SessionTab(
    {
      active,
      waiting,
      colored,
      attached,
      view,
      fixedWidth,
      closeRoom,
      ...rest
    },
    ref,
  ) {
    return (
      <div
        ref={ref}
        role="tab"
        aria-selected={active}
        {...rest}
        className={cn(
          view && "session-tab-view",
          "group/tab",
          tabClass({ active, waiting, colored, attached }),
          closeRoom && "desktop:pr-6",
          fixedWidth && TAB_SESSION_FIXED,
        )}
      />
    );
  },
);
