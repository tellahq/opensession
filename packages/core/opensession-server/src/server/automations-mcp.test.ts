import { describe, expect, test } from "bun:test";
import {
  automationBaselineMcpServers,
  automationMode,
  automationWorkflowSessionPolicy,
} from "./automations";

describe("automation MCP fallback", () => {
  test("rebuilds the complete always-mounted automation-safe set", () => {
    const servers = automationBaselineMcpServers(
      { id: "auto-health", name: "Health Monitor" },
      "os-health-run",
    );

    expect(Object.keys(servers).sort()).toEqual([
      "opensession-audit",
      "opensession-charts",
      "opensession-databases",
      "opensession-health",
      "opensession-report",
      "opensession-turn",
      "opensession-usage",
    ]);
    for (const server of Object.values(servers)) {
      expect(server).toMatchObject({ type: "sdk" });
      expect((server as { instance?: unknown }).instance).toBeTruthy();
    }
  });

  test("gives code runs publish_walkthrough alone, and other modes nothing", () => {
    for (const mode of ["ask", "scratch"] as const)
      expect(
        automationBaselineMcpServers(
          { id: "auto-sweep", name: "Sweep", mode },
          "os-sweep-run",
        ),
      ).not.toHaveProperty("opensession-walkthrough");
    const servers = automationBaselineMcpServers(
      { id: "auto-sweep", name: "Sweep", mode: "code" },
      "os-sweep-run",
    );
    const walkthrough = servers["opensession-walkthrough"] as {
      instance: { _registeredTools?: Record<string, unknown> };
    };
    expect(Object.keys(walkthrough.instance._registeredTools ?? {})).toEqual([
      "publish_walkthrough",
    ]);
  });

  test("mounts opensession-web only when the allowlist names it", () => {
    expect(
      automationBaselineMcpServers(
        { id: "auto-web", name: "Watch", mcpServers: ["slack"] },
        "os-web-run",
      ),
    ).not.toHaveProperty("opensession-web");
    const servers = automationBaselineMcpServers(
      { id: "auto-web", name: "Watch", mcpServers: ["opensession-web"] },
      "os-web-run",
    );
    expect(servers["opensession-web"]).toMatchObject({ type: "sdk" });
  });

  test("mounts the automation roadmap build only when the allowlist names it", async () => {
    expect(
      automationBaselineMcpServers(
        { id: "auto-plan", name: "Roadmap", mcpServers: [] },
        "os-plan-run",
      ),
    ).not.toHaveProperty("opensession-roadmap");
    const servers = automationBaselineMcpServers(
      {
        id: "auto-plan",
        name: "Roadmap",
        mcpServers: ["opensession-roadmap"],
        repo: "acme",
      },
      "os-plan-run",
    );
    const roadmap = servers["opensession-roadmap"] as {
      type: string;
      instance: { _registeredTools?: Record<string, unknown> };
    };
    expect(roadmap).toMatchObject({ type: "sdk" });
    // The automation build: reads, meetings, evidence and progress, never
    // a direction, an initiative's shape or a product.
    expect(Object.keys(roadmap.instance._registeredTools ?? {}).sort()).toEqual(
      [
        "get_initiative",
        "get_meeting_notes",
        "get_roadmap",
        "link_work",
        "list_ideas",
        "post_initiative_update",
        "recent_meetings",
        "suggest_idea",
        "usage_numbers",
      ],
    );
  });

  test("mode accepts scratch and falls back to ask", () => {
    expect(automationMode("scratch")).toBe("scratch");
    expect(automationMode("code")).toBe("code");
    expect(automationMode("write")).toBe("ask");
    expect(automationMode(undefined)).toBe("ask");
  });

  test("durable sessions require a separate repository and Runner policy", () => {
    expect(
      automationWorkflowSessionPolicy({
        id: "auto-renderer",
        name: "Renderer",
        workflows: true,
        workflowSessions: true,
      }),
    ).toBeUndefined();
    expect(
      automationWorkflowSessionPolicy({
        id: "auto-renderer",
        name: "Renderer",
        workflows: true,
        workflowSessions: true,
        workflowSessionRepos: ["renderer"],
        workflowSessionRunners: ["mac-studio"],
      }),
    ).toEqual({
      automationId: "auto-renderer",
      automationName: "Renderer",
      allowedRepos: ["renderer"],
      allowedRunners: ["mac-studio"],
    });
  });
});
