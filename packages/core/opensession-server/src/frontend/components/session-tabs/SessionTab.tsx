import * as stylex from "@stylexjs/stylex";
import React from "react";
import {
  tabStyle,
  type TabState,
  type TabWidth,
} from "../../lib/session-tab-classes";
import { sessionTabMarker } from "../../lib/shell.stylex";

type SessionTabProps = TabState &
  Omit<React.ComponentPropsWithoutRef<"div">, "role" | "className"> & {
    /** A view pane's tab (Review, Assets), not a session's. `session-tab-view`
     *  is a hook: the phone strip and DETAIL_PANE read it. */
    view?: boolean;
    /** The new layout's session tab: one width, open or not. */
    width?: TabWidth;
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
      calm,
      view,
      width,
      closeRoom,
      style,
      ...rest
    },
    ref,
  ) {
    const own = stylex.props(
      sessionTabMarker,
      tabStyle(
        { active, waiting, colored, attached, calm },
        { closeRoom, width },
      ),
    );
    return (
      <div
        ref={ref}
        role="tab"
        aria-selected={active}
        {...rest}
        className={
          view ? `session-tab-view ${own.className ?? ""}` : own.className
        }
        style={style}
      />
    );
  },
);
