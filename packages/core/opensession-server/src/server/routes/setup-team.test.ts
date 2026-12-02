import { getConfigAsync } from "../config";
import { loadGithubAuthStore } from "../github-auth";
import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { personRole } from "../roles";
import { adminGate } from "./admin-gate";
import { handleSetupTeamRoutes } from "./setup-team";
import type { RouteContext } from "./context";

const savedConfig = process.env.OPENSESSION_CONFIG;
const savedStore = process.env.OPENSESSION_GITHUB_AUTH_STORE;
const originalFetch = globalThis.fetch;
const dirs: string[] = [];

function context(): RouteContext {
  const url = new URL("http://localhost/api/setup/team/sync-github");
  return {
    req: new Request(url, { method: "POST" }),
    url,
    path: url.pathname,
    publicPrefix: "",
    authUser: { login: "ada", name: "Ada Lovelace" },
  };
}

async function writeConfig(): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), "opensession-setup-team-"));
  dirs.push(dir);
  const path = join(dir, "config.json");
  writeFileSync(
    path,
    JSON.stringify({
      // The App wizard records its organization as appOrg before this
      // first-mile import runs.
      integrations: {
        github: { appOrg: "acme", userPrAuth: true, oauthClientId: "Iv-test" },
      },
      identity: { team: [{ name: "Ada Lovelace", github: "ada" }] },
    }),
  );
  process.env.OPENSESSION_CONFIG = path;
  await getConfigAsync();
  const store = join(dir, "github-auth.json");
  writeFileSync(
    store,
    JSON.stringify({
      users: {
        ada: {
          login: "ada",
          token: "test-token",
          source: "device",
          connectedAt: new Date().toISOString(),
        },
      },
    }),
  );
  process.env.OPENSESSION_GITHUB_AUTH_STORE = store;
  await loadGithubAuthStore();
  return path;
}

afterEach(async () => {
  globalThis.fetch = originalFetch;
  if (savedConfig === undefined) delete process.env.OPENSESSION_CONFIG;
  else {
    process.env.OPENSESSION_CONFIG = savedConfig;
    await getConfigAsync();
  }
  if (savedStore === undefined)
    delete process.env.OPENSESSION_GITHUB_AUTH_STORE;
  else process.env.OPENSESSION_GITHUB_AUTH_STORE = savedStore;
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

describe("GitHub organization member import", () => {
  test("adds every missing GitHub login once and preserves existing profiles", async () => {
    const configPath = await writeConfig();
    let fetches = 0;
    globalThis.fetch = (async (input: string | URL | Request) => {
      fetches++;
      expect(String(input)).toContain("/orgs/acme/members?per_page=100&page=1");
      return Response.json([
        { login: "ada", type: "User" },
        { login: "grace", type: "User" },
        { login: "acme-bot", type: "Bot" },
      ]);
    }) as unknown as typeof fetch;

    const response = await handleSetupTeamRoutes(context());
    expect(response?.status).toBe(200);
    const body = await response?.json();
    expect(body).toMatchObject({
      organization: "acme",
      synced: true,
      added: 1,
    });
    // An imported teammate joins as a Member; Ada predates roles.
    expect(body.members).toEqual([
      { name: "Ada Lovelace", github: "ada" },
      { name: "grace", github: "grace", role: "member" },
    ]);

    const stored = JSON.parse(readFileSync(configPath, "utf8"));
    expect(stored.integrations.github.membersImportedOrganization).toBe("acme");
    expect(stored.identity.team).toEqual([
      { name: "Ada Lovelace", github: "ada" },
      { name: "grace", github: "grace", role: "member" },
    ]);

    globalThis.fetch = (async () => {
      throw new Error("the completed import should not hit GitHub again");
    }) as unknown as typeof fetch;
    const repeated = await handleSetupTeamRoutes(context());
    expect(await repeated?.json()).toMatchObject({
      organization: "acme",
      synced: true,
      alreadyImported: true,
      added: 0,
    });
    expect(fetches).toBe(1);
  });
});

describe("member roles", () => {
  // Sign-in on, so roles are checked: Ada predates roles (an Admin), Grace is
  // a Member, and nobody is an Owner yet unless a test says so.
  async function roster(team: Record<string, unknown>[]): Promise<string> {
    const dir = mkdtempSync(join(tmpdir(), "opensession-setup-roles-"));
    dirs.push(dir);
    const path = join(dir, "config.json");
    writeFileSync(
      path,
      JSON.stringify({
        integrations: {
          github: { userPrAuth: true, oauthClientId: "Iv-test" },
        },
        identity: { team },
      }),
    );
    process.env.OPENSESSION_CONFIG = path;
    await getConfigAsync();
    return path;
  }

  const ada = { name: "Ada Lovelace", github: "ada" };
  const grace = { name: "Grace Hopper", github: "grace", role: "member" };

  function call(
    as: { login: string; name: string },
    method: string,
    path: string,
    body?: unknown,
  ): Promise<Response | undefined> {
    const url = new URL(`http://localhost${path}`);
    return handleSetupTeamRoutes({
      req: new Request(url, {
        method,
        ...(body === undefined
          ? {}
          : {
              body: JSON.stringify(body),
              headers: { "content-type": "application/json" },
            }),
      }),
      url,
      path: url.pathname,
      publicPrefix: "",
      authUser: as,
    });
  }
  const asAda = { login: "ada", name: "Ada Lovelace" };
  const asGrace = { login: "grace", name: "Grace Hopper" };
  const stored = (path: string) =>
    JSON.parse(readFileSync(path, "utf8")).identity.team as Record<
      string,
      unknown
    >[];

  test("lists every member's role and the viewer's", async () => {
    await roster([ada, grace]);
    const body = await (await call(asGrace, "GET", "/api/setup/team"))!.json();
    expect(body.members.map((m: { role: string }) => m.role)).toEqual([
      "admin",
      "member",
    ]);
    expect(body.viewer).toEqual({ name: "Grace Hopper", role: "member" });
    expect(body.rolesEnforced).toBe(true);
  });

  test("a member cannot change roles, remove or sign out others", async () => {
    const path = await roster([ada, grace]);
    const promote = await call(
      asGrace,
      "PUT",
      "/api/setup/team/Grace%20Hopper",
      {
        role: "admin",
      },
    );
    expect(promote?.status).toBe(403);
    const remove = await call(
      asGrace,
      "POST",
      "/api/setup/team/Ada%20Lovelace/remove",
    );
    expect(remove?.status).toBe(403);
    const signOut = await call(
      asGrace,
      "POST",
      "/api/setup/team/Ada%20Lovelace/sign-out",
    );
    expect(signOut?.status).toBe(403);
    expect(stored(path)).toEqual([ada, grace]);
  });

  test("an admin names the first owner, then only owners make owners", async () => {
    const path = await roster([ada, grace]);
    const first = await call(asAda, "PUT", "/api/setup/team/Ada%20Lovelace", {
      role: "owner",
    });
    expect(first?.status).toBe(200);
    expect(stored(path)[0]?.role).toBe("owner");

    // Grace, made an admin by the owner, may not make another owner.
    await call(asAda, "PUT", "/api/setup/team/Grace%20Hopper", {
      role: "admin",
    });
    const second = await call(
      asGrace,
      "PUT",
      "/api/setup/team/Grace%20Hopper",
      {
        role: "owner",
      },
    );
    expect(second?.status).toBe(403);
    // Nor change or remove the owner.
    const demote = await call(
      asGrace,
      "PUT",
      "/api/setup/team/Ada%20Lovelace",
      {
        role: "member",
      },
    );
    expect(demote?.status).toBe(403);
    const remove = await call(
      asGrace,
      "POST",
      "/api/setup/team/Ada%20Lovelace/remove",
    );
    expect(remove?.status).toBe(403);
  });

  test("the last owner cannot be demoted or removed", async () => {
    const path = await roster([{ ...ada, role: "owner" }, grace]);
    const demote = await call(asAda, "PUT", "/api/setup/team/Ada%20Lovelace", {
      role: "admin",
    });
    expect(demote?.status).toBe(403);
    const remove = await call(
      asAda,
      "POST",
      "/api/setup/team/Ada%20Lovelace/remove",
    );
    expect(remove?.status).toBe(403);

    // With a second owner, stepping down is fine.
    await call(asAda, "PUT", "/api/setup/team/Grace%20Hopper", {
      role: "owner",
    });
    const stepDown = await call(
      asAda,
      "PUT",
      "/api/setup/team/Ada%20Lovelace",
      {
        role: "admin",
      },
    );
    expect(stepDown?.status).toBe(200);
    expect(stored(path).map((m) => m.role)).toEqual(["admin", "owner"]);
  });

  test("a new member joins as a Member unless an admin says otherwise", async () => {
    const path = await roster([{ ...ada, role: "owner" }]);
    const added = await call(asAda, "POST", "/api/setup/team", {
      name: "Linus",
    });
    expect(added?.status).toBe(201);
    const admin = await call(asAda, "POST", "/api/setup/team", {
      name: "Barbara",
      role: "admin",
    });
    expect(admin?.status).toBe(201);
    expect(stored(path).map((m) => m.role)).toEqual([
      "owner",
      "member",
      "admin",
    ]);
    const bad = await call(asAda, "PUT", "/api/setup/team/Linus", {
      role: "superuser",
    });
    expect(bad?.status).toBe(400);
  });

  test("signing out everywhere gives the member a new incarnation", async () => {
    const path = await roster([ada, { ...grace, authGeneration: "g1" }]);
    const self = await call(
      asGrace,
      "POST",
      "/api/setup/team/Grace%20Hopper/sign-out",
    );
    expect(self?.status).toBe(200);
    const after = stored(path)[1]?.authGeneration;
    expect(after).toBeString();
    expect(after).not.toBe("g1");
    const byAdmin = await call(
      asAda,
      "POST",
      "/api/setup/team/Grace%20Hopper/sign-out",
    );
    expect(byAdmin?.status).toBe(200);
    expect(stored(path)[1]?.authGeneration).not.toBe(after);
  });

  test("without sign-in nobody can be told apart and everyone manages", async () => {
    const dir = mkdtempSync(join(tmpdir(), "opensession-setup-roles-"));
    dirs.push(dir);
    const path = join(dir, "config.json");
    writeFileSync(path, JSON.stringify({ identity: { team: [ada, grace] } }));
    process.env.OPENSESSION_CONFIG = path;
    await getConfigAsync();
    const body = await (await call(asGrace, "GET", "/api/setup/team"))!.json();
    expect(body.viewer.role).toBe("owner");
    expect(body.rolesEnforced).toBe(false);
    const promote = await call(
      asGrace,
      "PUT",
      "/api/setup/team/Grace%20Hopper",
      {
        role: "admin",
      },
    );
    expect(promote?.status).toBe(200);
  });

  test("a member edits their own entry and nobody else's", async () => {
    await roster([ada, grace]);
    const own = await call(asGrace, "PUT", "/api/setup/team/Grace%20Hopper", {
      email: "grace@example.test",
    });
    expect(own?.status).toBe(200);
    const other = await call(asGrace, "PUT", "/api/setup/team/Ada%20Lovelace", {
      email: "ada@example.test",
    });
    expect(other?.status).toBe(403);
  });

  test("the admin gate refuses a member's organization changes", async () => {
    await roster([ada, grace]);
    const gate = (
      as: { login: string; name: string },
      method: string,
      path: string,
    ) => {
      const url = new URL(`http://localhost${path}`);
      return adminGate({
        req: new Request(url, { method }),
        url,
        path,
        publicPrefix: "",
        authUser: as,
      });
    };
    expect(gate(asGrace, "PUT", "/api/models/default")?.status).toBe(403);
    expect(gate(asGrace, "POST", "/api/setup/repos")?.status).toBe(403);
    expect(gate(asGrace, "DELETE", "/api/runners/r1")?.status).toBe(403);
    expect(gate(asGrace, "GET", "/api/audit")?.status).toBe(403);
    // Reads, personal accounts and machine-authenticated routes stay open.
    expect(gate(asGrace, "GET", "/api/connections")).toBeNull();
    expect(gate(asGrace, "POST", "/api/claude-accounts")).toBeNull();
    expect(gate(asGrace, "POST", "/api/connections/github/device")).toBeNull();
    expect(gate(asGrace, "POST", "/api/runners/heartbeat")).toBeNull();
    // An admin passes, and so does the local automation principal.
    expect(gate(asAda, "PUT", "/api/models/default")).toBeNull();
    expect(
      gate(
        { login: "automation", name: "automation", automation: true } as never,
        "PUT",
        "/api/models/default",
      ),
    ).toBeNull();
    expect(personRole("grace")).toBe("member");
    expect(personRole("Ada Lovelace")).toBe("admin");
  });
});
