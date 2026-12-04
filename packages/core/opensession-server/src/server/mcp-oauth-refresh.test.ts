import { afterAll, afterEach, beforeAll, expect, spyOn, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { basename, dirname, join } from "path";
import { statePath } from "./paths";
import { toolCallIdsIn } from "./mcp-runtime";
import { loadMcpConfig } from "./connections";
import {
  loadMcpOauthStore,
  mcpFreshGrantHeader,
  mcpGrantExists,
  mcpOauthStatus,
  mcpRelayGrant,
  mcpSharedGrantHeader,
  refreshExpiringMcpGrants,
} from "./mcp-oauth";

/**
 * A token endpoint that behaves like AuthKit: every refresh rotates the
 * refresh token, and presenting one that was already used revokes the grant.
 */
function rotatingTokenEndpoint() {
  const state = { current: "rt-0", seq: 0, posts: 0, revoked: false };
  const server = Bun.serve({
    port: 0,
    async fetch(req) {
      const body = new URLSearchParams(await req.text());
      state.posts++;
      // Long enough for concurrent callers to overlap.
      await Bun.sleep(100);
      if (state.revoked || body.get("refresh_token") !== state.current) {
        state.revoked = true;
        return Response.json(
          { error: "invalid_grant", error_description: "reused" },
          { status: 400 },
        );
      }
      state.current = `rt-${++state.seq}`;
      return Response.json({
        access_token: `at-${state.seq}`,
        refresh_token: state.current,
        expires_in: 300,
      });
    },
  });
  return { state, server, url: `http://127.0.0.1:${server.port}/token` };
}

/** A five-minute grant issued `ageMs` ago. */
function storeWith(tokenUrl: string, ageMs: number) {
  const issued = Date.now() - ageMs;
  return {
    Acme: {
      serverUrl: "https://mcp.example.test/mcp",
      endpoints: { authorize: "https://auth.example.test/a", token: tokenUrl },
      clientInfo: { clientId: "client" },
      shared: {
        tokens: {
          accessToken: "at-0",
          refreshToken: "rt-0",
          expiresAt: issued + 300_000,
        },
        updatedAt: new Date(issued).toISOString(),
        issuer: {
          serverUrl: "https://mcp.example.test/mcp",
          tokenEndpoint: tokenUrl,
        },
      } as Record<string, unknown>,
    },
  };
}

const storePath = statePath(".opensession-mcp-oauth.json");
let endpoint: ReturnType<typeof rotatingTokenEndpoint>;

const configDir = mkdtempSync(join(tmpdir(), "mcp-oauth-refresh-"));
const configPath = join(configDir, "mcp-config.json");

/** Declare (or not) that Acme's provider answers a replayed refresh token
 *  with the same tokens for a while, as AuthKit does. */
async function setGrace(seconds?: number, tokenEndpoint = endpoint?.url) {
  writeFileSync(
    configPath,
    JSON.stringify({
      mcpServers: {
        Acme: {
          type: "http",
          url: "https://mcp.example.test/mcp",
          ...(seconds ? { oauthRefreshGrace: { tokenEndpoint, seconds } } : {}),
        },
      },
    }),
  );
  await loadMcpConfig(configPath);
}

beforeAll(async () => {
  mkdirSync(dirname(storePath), { recursive: true });
  process.env.OPENSESSION_MCP_CONFIG = configPath;
  await setGrace();
});
afterAll(() => rmSync(configDir, { recursive: true, force: true }));
afterEach(() => endpoint?.server.stop(true));
afterAll(() => rmSync(storePath, { force: true }));

/** Drop per-grant lock files, which also carry the refresh backoff. */
function clearLocks() {
  const dir = dirname(storePath);
  for (const f of readdirSync(dir))
    if (
      f.startsWith(`${basename(storePath)}.`) &&
      (f.endsWith(".lock") || f.endsWith(".lock.backoff"))
    )
      rmSync(join(dir, f), { force: true });
}

async function seed(ageMs: number) {
  clearLocks();
  endpoint = rotatingTokenEndpoint();
  writeFileSync(storePath, JSON.stringify(storeWith(endpoint.url, ageMs)));
  await loadMcpOauthStore();
}

function storedTokens() {
  return JSON.parse(readFileSync(storePath, "utf8")).Acme.shared.tokens;
}

test("processes sharing the store refresh a rotating grant once", async () => {
  endpoint = rotatingTokenEndpoint();
  const dir = mkdtempSync(join(tmpdir(), "mcp-oauth-refresh-"));
  try {
    const path = join(dir, ".opensession-mcp-oauth.json");
    writeFileSync(path, JSON.stringify(storeWith(endpoint.url, 270_000)));
    // Each child is a run host: it reads a header and runs the refresh tick.
    const code = `const m = await import(${JSON.stringify(
      join(import.meta.dir, "mcp-oauth.ts"),
    )}); m.mcpSharedGrantHeader("Acme"); await m.refreshExpiringMcpGrants(); process.exit(0);`;
    const children = Array.from({ length: 6 }, () =>
      Bun.spawn([process.execPath, "-e", code], {
        env: { ...process.env, OPENSESSION_STATE_DIR: dir },
        stdout: "ignore",
        stderr: "ignore",
      }),
    );
    expect(await Promise.all(children.map((c) => c.exited))).toEqual(
      children.map(() => 0),
    );
    expect(endpoint.state).toMatchObject({ posts: 1, revoked: false });
    const stored = JSON.parse(readFileSync(path, "utf8")).Acme.shared.tokens;
    expect(stored.refreshToken).toBe(endpoint.state.current);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);

test("a freshly issued five-minute token is not refreshed", async () => {
  await seed(10_000);
  expect(mcpSharedGrantHeader("Acme")).toBe("Bearer at-0");
  await refreshExpiringMcpGrants();
  expect(endpoint.state.posts).toBe(0);
});

test("one process refreshes an expiring grant once however often it is read", async () => {
  await seed(200_000);
  for (let i = 0; i < 5; i++) mcpSharedGrantHeader("Acme");
  await Promise.all([
    refreshExpiringMcpGrants(),
    mcpFreshGrantHeader("Acme"),
    refreshExpiringMcpGrants(),
  ]);
  expect(endpoint.state).toMatchObject({ posts: 1, revoked: false });
  expect(storedTokens().refreshToken).toBe("rt-1");
});

test("an expired grant still exists, and the relay waits for its refresh", async () => {
  await seed(310_000);
  expect(mcpSharedGrantHeader("Acme")).toBeUndefined();
  expect(mcpGrantExists("Acme")).toBe(true);
  expect(await mcpFreshGrantHeader("Acme")).toBe("Bearer at-1");
  expect(endpoint.state.posts).toBe(1);
});

test("a rejected refresh is logged without tokens and keeps the grant", async () => {
  await seed(310_000);
  endpoint.state.current = "rt-other";
  const error = spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(await mcpFreshGrantHeader("Acme")).toBeUndefined();
    const logged = error.mock.calls.map((c) => c.join(" ")).join("\n");
    expect(logged).toContain("HTTP 400 invalid_grant");
    // The provider's description is not logged: it could echo the token.
    expect(logged).not.toContain("reused");
    expect(logged).not.toContain("rt-0");
    expect(storedTokens().refreshToken).toBe("rt-0");
  } finally {
    error.mockRestore();
  }
});

test("a lock held by a process that died does not block the next change", async () => {
  await seed(310_000);
  const code = `const { dlopen, FFIType } = await import("bun:ffi");
const lib = dlopen(process.platform === "darwin" ? "libc.dylib" : "libc.so.6", { flock: { args: [FFIType.i32, FFIType.i32], returns: FFIType.i32 } });
const h = await (await import("fs/promises")).open(${JSON.stringify(`${storePath}.lock`)}, "a");
if (lib.symbols.flock(h.fd, 2) !== 0) process.exit(2);
process.kill(process.pid, "SIGKILL");`;
  const holder = Bun.spawn([process.execPath, "-e", code]);
  await holder.exited;
  expect(holder.signalCode).toBe("SIGKILL");
  expect(await mcpFreshGrantHeader("Acme")).toBe("Bearer at-1");
});

test("a grant another process refreshed is read back after a no-op refresh", async () => {
  await seed(310_000);
  expect(mcpSharedGrantHeader("Acme")).toBeUndefined();
  // Another process refreshes and writes the store; this one's cache is stale.
  const store = JSON.parse(readFileSync(storePath, "utf8"));
  store.Acme.shared = {
    tokens: {
      accessToken: "at-9",
      refreshToken: "rt-9",
      expiresAt: Date.now() + 300_000,
    },
    updatedAt: new Date().toISOString(),
  };
  writeFileSync(storePath, JSON.stringify(store));
  expect(await mcpFreshGrantHeader("Acme")).toBe("Bearer at-9");
  expect(endpoint.state.posts).toBe(0);
});

test("a failed refresh is not retried at once", async () => {
  await seed(310_000);
  endpoint.state.current = "rt-other";
  const error = spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(await mcpFreshGrantHeader("Acme")).toBeUndefined();
    expect(await mcpFreshGrantHeader("Acme")).toBeUndefined();
    await refreshExpiringMcpGrants();
    expect(endpoint.state.posts).toBe(1);
  } finally {
    error.mockRestore();
  }
});

test("a slow token endpoint does not hold up another grant's refresh", async () => {
  clearLocks();
  endpoint = rotatingTokenEndpoint();
  const slow = Bun.serve({
    port: 0,
    async fetch() {
      await Bun.sleep(3_000);
      return Response.json(
        { error: "temporarily_unavailable" },
        { status: 503 },
      );
    },
  });
  try {
    const store = {
      ...storeWith(endpoint.url, 310_000),
      Slow: storeWith(`http://127.0.0.1:${slow.port}/token`, 310_000).Acme,
    };
    writeFileSync(storePath, JSON.stringify(store));
    await loadMcpOauthStore();
    const error = spyOn(console, "error").mockImplementation(() => {});
    try {
      const slowRefresh = mcpFreshGrantHeader("Slow");
      await Bun.sleep(50);
      const started = Date.now();
      expect(await mcpFreshGrantHeader("Acme")).toBe("Bearer at-1");
      expect(Date.now() - started).toBeLessThan(1_500);
      expect(await slowRefresh).toBeUndefined();
    } finally {
      error.mockRestore();
    }
  } finally {
    slow.stop(true);
  }
}, 15_000);

test("the relay grant names no person when it falls back to the shared grant", async () => {
  await seed(10_000);
  expect(await mcpRelayGrant("Acme", ["nobody@example.test"])).toEqual({
    header: "Bearer at-0",
  });
});

/** Let a grant's next refresh go out at once, as after the backoff. */
function endBackoff() {
  const dir = dirname(storePath);
  for (const f of readdirSync(dir))
    if (f.startsWith(`${basename(storePath)}.`) && f.endsWith(".backoff"))
      rmSync(join(dir, f), { force: true });
    else if (f.startsWith(`${basename(storePath)}.`) && f.endsWith(".lock")) {
      const path = join(dir, f);
      const record = JSON.parse(readFileSync(path, "utf8") || "{}");
      if (record.failedAt) record.failedAt = 0;
      writeFileSync(path, JSON.stringify(record) + "\n");
    }
}

test("a refresh whose reply is lost is resent at once and recovers", async () => {
  await seed(310_000);
  await setGrace(30);
  // AuthKit: the exchange goes through but the reply is lost, and a replay
  // inside the grace period returns the same rotated tokens.
  endpoint.server.reload({
    async fetch(req) {
      const body = new URLSearchParams(await req.text());
      endpoint.state.posts++;
      if (body.get("refresh_token") !== "rt-0")
        return Response.json({ error: "invalid_grant" }, { status: 400 });
      if (endpoint.state.posts === 1)
        return new Response("Bad gateway", { status: 502 });
      return Response.json({
        access_token: "at-1",
        refresh_token: "rt-1",
        expires_in: 300,
      });
    },
  });
  const error = spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(await mcpFreshGrantHeader("Acme")).toBe("Bearer at-1");
  } finally {
    error.mockRestore();
  }
  await setGrace();
  expect(endpoint.state.posts).toBe(2);
  expect(storedTokens().refreshToken).toBe("rt-1");
  expect(grantRecords().map((r) => r.trim())).toEqual(["{}"]);
});

test("a resend that never reaches the provider keeps the replay guard", async () => {
  await seed(310_000);
  await setGrace(30);
  // The first reply is lost to a proxy error, then the endpoint goes away.
  endpoint.server.reload({
    async fetch() {
      endpoint.state.posts++;
      setTimeout(() => endpoint.server.stop(), 0);
      return new Response("Bad gateway", { status: 502 });
    },
  });
  const error = spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(await mcpFreshGrantHeader("Acme")).toBeUndefined();
  } finally {
    error.mockRestore();
  }
  await setGrace();
  expect(endpoint.state.posts).toBe(1);
  const records = grantRecords();
  expect(records).toHaveLength(1);
  expect(records[0]).toContain("inDoubt");
});

test("a refresh with a grace period does not follow a redirect", async () => {
  await seed(310_000);
  await setGrace(30);
  const target = rotatingTokenEndpoint();
  endpoint.server.reload({
    async fetch() {
      endpoint.state.posts++;
      return new Response(null, {
        status: 307,
        headers: { Location: target.url },
      });
    },
  });
  const error = spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(await mcpFreshGrantHeader("Acme")).toBeUndefined();
  } finally {
    error.mockRestore();
    await setGrace();
    target.server.stop(true);
  }
  expect(endpoint.state.posts).toBe(1);
  expect(target.state.posts).toBe(0);
  expect(storedTokens().refreshToken).toBe("rt-0");
});

test("a redirected refresh records the endpoint that issued the tokens", async () => {
  await seed(310_000);
  const target = rotatingTokenEndpoint();
  endpoint.server.reload({
    async fetch() {
      endpoint.state.posts++;
      return new Response(null, {
        status: 307,
        headers: { Location: target.url },
      });
    },
  });
  try {
    expect(await mcpFreshGrantHeader("Acme")).toBeDefined();
  } finally {
    target.server.stop(true);
  }
  expect(target.state.posts).toBe(1);
  const shared = JSON.parse(readFileSync(storePath, "utf8")).Acme.shared;
  expect(shared.tokens.refreshToken).toBe("rt-1");
  expect(shared.issuer.tokenEndpoint).toBe(target.url);
});

test("a grace period declared for a different server is ignored", async () => {
  await seed(310_000);
  writeFileSync(
    configPath,
    JSON.stringify({
      mcpServers: {
        Acme: {
          type: "http",
          url: "https://other.example.test/mcp",
          oauthRefreshGrace: { tokenEndpoint: endpoint.url, seconds: 30 },
        },
      },
    }),
  );
  await loadMcpConfig(configPath);
  endpoint.server.reload({
    async fetch() {
      endpoint.state.posts++;
      return new Response("Bad gateway", { status: 502 });
    },
  });
  const error = spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(await mcpFreshGrantHeader("Acme")).toBeUndefined();
  } finally {
    error.mockRestore();
    await setGrace();
  }
  expect(endpoint.state.posts).toBe(1);
});

test("a grace period declared for another token endpoint is ignored", async () => {
  await seed(310_000);
  // Same MCP URL and registration, but the setting was meant for another
  // provider's token endpoint.
  await setGrace(30, "https://authkit.example.test/oauth2/token");
  endpoint.server.reload({
    async fetch() {
      endpoint.state.posts++;
      return new Response("Bad gateway", { status: 502 });
    },
  });
  const error = spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(await mcpFreshGrantHeader("Acme")).toBeUndefined();
  } finally {
    error.mockRestore();
    await setGrace();
  }
  expect(endpoint.state.posts).toBe(1);
});

test("a grant issued by an earlier registration gets no grace period", async () => {
  await seed(310_000);
  await setGrace(30);
  // The registration was replaced; this grant came from another endpoint.
  const store = storeWith(endpoint.url, 310_000);
  store.Acme.shared.issuer = {
    serverUrl: "https://mcp.example.test/mcp",
    tokenEndpoint: "https://old-auth.example.test/token",
  };
  writeFileSync(storePath, JSON.stringify(store));
  await loadMcpOauthStore();
  endpoint.server.reload({
    async fetch() {
      endpoint.state.posts++;
      return new Response("Bad gateway", { status: 502 });
    },
  });
  const error = spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(await mcpFreshGrantHeader("Acme")).toBeUndefined();
  } finally {
    error.mockRestore();
    await setGrace();
  }
  expect(endpoint.state.posts).toBe(1);
});

test("a late retry that never reaches the provider keeps the replay guard", async () => {
  await seed(310_000);
  await setGrace(30);
  endpoint.server.reload({
    async fetch() {
      endpoint.state.posts++;
      return new Response("Bad gateway", { status: 502 });
    },
  });
  const error = spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(await mcpFreshGrantHeader("Acme")).toBeUndefined();
    const posts = endpoint.state.posts;
    // Mark the guard so a rewrite before the late retry would show.
    const [guardPath] = grantRecordPaths();
    const guard = JSON.parse(readFileSync(guardPath!, "utf8"));
    writeFileSync(guardPath!, JSON.stringify({ ...guard, mark: 1 }) + "\n");
    // The late retry finds the endpoint gone.
    endpoint.server.stop(true);
    endBackoff();
    expect(await mcpFreshGrantHeader("Acme")).toBeUndefined();
    expect(endpoint.state.posts).toBe(posts);
  } finally {
    error.mockRestore();
    await setGrace();
  }
  const records = grantRecords().map((r) => JSON.parse(r));
  expect(records).toHaveLength(1);
  expect(records[0]).toEqual({ inDoubt: expect.any(String), mark: 1 });
});

test("a provider with no declared grace period gets no resend", async () => {
  // Fifty seconds left, so the access token still works.
  await seed(250_000);
  endpoint.server.reload({
    async fetch() {
      endpoint.state.posts++;
      return new Response("Bad gateway", { status: 502 });
    },
  });
  const error = spyOn(console, "error").mockImplementation(() => {});
  try {
    await refreshExpiringMcpGrants();
    expect(endpoint.state.posts).toBe(1);
    expect(mcpSharedGrantHeader("Acme")).toBe("Bearer at-0");
    // Joins the refresh that read kicked, so it cannot reach a later test.
    await refreshExpiringMcpGrants();
    expect(endpoint.state.posts).toBe(1);
  } finally {
    error.mockRestore();
  }
});

test("a refresh still in doubt waits for the access token to expire, then retries only with a grace period", async () => {
  // Fifty seconds left: inside the refresh window, still usable.
  await seed(250_000);
  endpoint.server.reload({
    async fetch() {
      endpoint.state.posts++;
      return new Response("<html>", { status: 200 });
    },
  });
  const error = spyOn(console, "error").mockImplementation(() => {});
  try {
    await refreshExpiringMcpGrants();
    expect(endpoint.state.posts).toBe(1);
    // While the access token works, the doubtful refresh token is not resent.
    endBackoff();
    await refreshExpiringMcpGrants();
    expect(endpoint.state.posts).toBe(1);
    expect(mcpSharedGrantHeader("Acme")).toBe("Bearer at-0");
    await refreshExpiringMcpGrants();
    expect(endpoint.state.posts).toBe(1);
    expect(mcpOauthStatus("Acme").shared?.expired).toBeUndefined();
  } finally {
    error.mockRestore();
  }
  // Once it has expired, a provider with no declared grace period still
  // never sees the same refresh token again: the grant waits for a reconnect.
  endpoint.server.stop(true);
  endpoint = rotatingTokenEndpoint();
  writeFileSync(storePath, JSON.stringify(storeWith(endpoint.url, 310_000)));
  await loadMcpOauthStore();
  endBackoff();
  expect(await mcpFreshGrantHeader("Acme")).toBeUndefined();
  expect(endpoint.state.posts).toBe(0);
  // One that declares a grace period gets it tried again.
  await setGrace(30);
  try {
    expect(await mcpFreshGrantHeader("Acme")).toBe("Bearer at-1");
  } finally {
    await setGrace();
  }
  expect(endpoint.state.posts).toBe(1);
});

test("recording the backoff leaves the replay guard untouched", async () => {
  await seed(250_000);
  endpoint.server.reload({
    async fetch() {
      endpoint.state.posts++;
      return new Response("Bad gateway", { status: 502 });
    },
  });
  const error = spyOn(console, "error").mockImplementation(() => {});
  try {
    await refreshExpiringMcpGrants();
  } finally {
    error.mockRestore();
  }
  const records = grantRecords().map((r) => JSON.parse(r));
  expect(records).toHaveLength(1);
  expect(Object.keys(records[0])).toEqual(["inDoubt"]);
});

test("a grant that stays expired is reported as needing a reconnect", async () => {
  // Expired four minutes ago, then ten: only the second is past saving.
  await seed(540_000);
  endpoint.state.current = "rt-other";
  const error = spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(await mcpFreshGrantHeader("Acme")).toBeUndefined();
    expect(mcpOauthStatus("Acme").shared?.expired).toBeUndefined();
    writeFileSync(storePath, JSON.stringify(storeWith(endpoint.url, 900_000)));
    await loadMcpOauthStore();
    expect(mcpOauthStatus("Acme").shared?.expired).toBe(true);
  } finally {
    error.mockRestore();
  }
});

test("a refresh that finds the grant reconnected keeps the spent token's guard", async () => {
  await seed(310_000);
  // The token endpoint answers after a reconnect has replaced the grant.
  endpoint.server.reload({
    async fetch() {
      endpoint.state.posts++;
      const store = JSON.parse(readFileSync(storePath, "utf8"));
      store.Acme.shared.tokens.refreshToken = "rt-new";
      writeFileSync(storePath, JSON.stringify(store));
      return Response.json({
        access_token: "at-1",
        refresh_token: "rt-1",
        expires_in: 300,
      });
    },
  });
  expect(await mcpFreshGrantHeader("Acme")).toBeUndefined();
  expect(storedTokens().refreshToken).toBe("rt-new");
  // Should the reconnect be lost, rt-0 is not presented again while its
  // access token still works.
  writeFileSync(storePath, JSON.stringify(storeWith(endpoint.url, 250_000)));
  await loadMcpOauthStore();
  const error = spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(mcpSharedGrantHeader("Acme")).toBe("Bearer at-0");
    await refreshExpiringMcpGrants();
  } finally {
    error.mockRestore();
  }
  expect(endpoint.state.posts).toBe(1);
});

test("tool call ids are read from single and batched JSON-RPC bodies", () => {
  const call = (id: string) => ({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "x", _meta: { opensessionToolCallId: id } },
  });
  expect(toolCallIdsIn(JSON.stringify(call("a")))).toEqual(["a"]);
  expect(
    toolCallIdsIn(
      JSON.stringify([call("b"), { jsonrpc: "2.0", method: "ping" }]),
    ),
  ).toEqual(["b"]);
  expect(toolCallIdsIn("not json")).toEqual([]);
});

/** Paths of the per-grant lock files (not the store lock). */
function grantRecordPaths(): string[] {
  const dir = dirname(storePath);
  const base = basename(storePath);
  return readdirSync(dir)
    .filter(
      (f) =>
        /^[0-9a-f]{16}\.lock$/.test(f.slice(base.length + 1)) &&
        f.startsWith(`${base}.`),
    )
    .map((f) => join(dir, f));
}

/** Contents of the per-grant lock files. */
function grantRecords(): string[] {
  return grantRecordPaths().map((f) => readFileSync(f, "utf8"));
}

test("a 5xx from the token endpoint is in doubt, not a rejection", async () => {
  await seed(310_000);
  endpoint.server.reload({
    async fetch() {
      endpoint.state.posts++;
      return new Response("Bad gateway", { status: 502 });
    },
  });
  const error = spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(await mcpFreshGrantHeader("Acme")).toBeUndefined();
    // Recorded as in doubt with a backoff, not as a rejection.
    expect(endpoint.state.posts).toBe(1);
    const records = grantRecords();
    expect(records).toHaveLength(1);
    expect(records[0]).toContain("inDoubt");
    await refreshExpiringMcpGrants();
    expect(endpoint.state.posts).toBe(1);
  } finally {
    error.mockRestore();
  }
});

test("a successful refresh clears the replay guard only after saving", async () => {
  await seed(310_000);
  expect(await mcpFreshGrantHeader("Acme")).toBe("Bearer at-1");
  expect(grantRecords().map((r) => r.trim())).toEqual(["{}"]);
  expect(storedTokens().refreshToken).toBe("rt-1");
});
