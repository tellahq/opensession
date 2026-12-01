import React from "react";
import type { useAppRoute } from "../hooks/useAppRoute";
import type { Route } from "../lib/app-route";
import type { WSServerMessage } from "../lib/types";
import { Databases, Docs, Reports } from "./DeferredPanes";

export type LibraryRoute = Extract<
  Route,
  { view: "reports" } | { view: "databases" } | { view: "docs" }
>;

export function isLibraryRoute(route: Route): route is LibraryRoute {
  return (
    route.view === "reports" ||
    route.view === "databases" ||
    route.view === "docs"
  );
}

/**
 * Library's pages that keep their selection in the route: Reports,
 * Databases and Docs. Picking a report, table or page replaces the route.
 */
export function LibraryRoutePage({
  route,
  navigate,
  addHandler,
  onOpenNewSession,
  phoneActionsEl,
}: {
  route: LibraryRoute;
  navigate: ReturnType<typeof useAppRoute>["navigate"];
  addHandler: (handler: (msg: WSServerMessage) => void) => () => void;
  onOpenNewSession: React.ComponentProps<typeof Reports>["onOpenNewSession"];
  /** The phone header's actions slot, where a Docs page puts its menu. */
  phoneActionsEl: HTMLElement | null;
}) {
  const openSession = (id: string) => navigate({ view: "session", id });
  if (route.view === "docs")
    return (
      <Docs
        space={route.space}
        path={route.path}
        onOpen={(space, path, options) =>
          navigate({ view: "docs", space, path }, options)
        }
        onOpenHome={() => navigate({ view: "docs" })}
        phoneActionsEl={phoneActionsEl}
        onAskAgent={(prompt) => onOpenNewSession({ mode: "ask", prompt })}
      />
    );
  if (route.view === "databases")
    return (
      <Databases
        selectedDatabaseId={route.databaseId}
        selectedTable={route.table}
        onSelect={(databaseId, table) =>
          navigate({ view: "databases", databaseId, table }, { replace: true })
        }
        onBack={() => navigate({ view: "databases" }, { replace: true })}
        onOpenSession={openSession}
        addHandler={addHandler}
      />
    );
  return (
    <Reports
      selectedAutomationId={route.automationId}
      selectedReportId={route.reportId}
      onSelect={(automationId, reportId) =>
        navigate({ view: "reports", automationId, reportId }, { replace: true })
      }
      onBack={() => navigate({ view: "reports" }, { replace: true })}
      onOpenSession={openSession}
      onOpenSupport={(threadId) => navigate({ view: "support", threadId })}
      onOpenNewSession={onOpenNewSession}
      addHandler={addHandler}
    />
  );
}
