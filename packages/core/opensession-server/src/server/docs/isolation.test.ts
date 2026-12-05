/**
 * End to end: a Private page stays with its owner through the real entry
 * points, the HTTP routes and the co-editing WebSocket, served by a real
 * server and the Docs worker. Sign-in is required and the team is signed
 * in, each with a real session; the test server stands in for the gateway
 * by resolving the session cookie exactly as it does.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as syncProtocol from "y-protocols/sync";
import * as Y from "yjs";
import { getConfigAsync } from "../config";
import { loadGithubAuthStore } from "../github-auth";
import { handleDocsRoutes } from "../routes/docs";
import {
  createWebSession,
  destroyWebSession,
  ensureAutomationWebSession,
  resolveWebAuth,
  resolveWebSession,
  webAuthRequired,
  webSessionWrites,
} from "../web-auth";
import {
  COLLAB_CONTROL,
  COLLAB_SYNC,
  type CollabControl,
} from "../../shared/docs/types";
import {
  DOCS_COLLAB_PATH,
  docsCollabClose,
  docsCollabMessage,
  docsCollabOpen,
  handleDocsCollabUpgrade,
} from "./collab-ws";

const NAMES = new Map([
  ["ada", "Ada"],
  ["bo", "Bo"],
  ["cy", "Cy"],
]);
const EVERYONE = [...NAMES.keys()];
/** The machine identity local tooling signs in with: a login, no person. */
const MACHINE = "opensession-automation";
const SECRET = "Salary bands 42";

let base = "";
let server: ReturnType<typeof Bun.serve>;
let origin = "";
/** Where this file keeps its configuration and its sign-in sessions. */
let home = "";
const ENV = [
  "OPENSESSION_DOCS_DIR",
  "OPENSESSION_CONFIG",
  "OPENSESSION_GITHUB_AUTH_STORE",
  "OPENSESSION_WEB_SESSIONS_STORE",
] as const;
const previous = ENV.map((key) => [key, process.env[key]] as const);

/** The sign-in session of each person who has signed in, by login. */
const SESSIONS = new Map<string, string>();

/** web-auth keeps its sessions on globalThis; start and end with none. */
function forgetSessions() {
  SESSIONS.clear();
  Reflect.deleteProperty(globalThis, "__webAuthSessions");
}

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), "docs-isolation-"));
  home = await mkdtemp(join(tmpdir(), "docs-isolation-home-"));
  process.env.OPENSESSION_DOCS_DIR = base;
  process.env.OPENSESSION_GITHUB_AUTH_STORE = join(home, "github-auth.json");
  process.env.OPENSESSION_WEB_SESSIONS_STORE = join(home, "sessions.json");
  forgetSessions();
  await loadGithubAuthStore();
  await team(EVERYONE);
  const machine = await ensureAutomationWebSession();
  if (machine) SESSIONS.set(MACHINE, machine.token);
  server = Bun.serve({
    port: 0,
    async fetch(req, srv) {
      const url = new URL(req.url);
      // As the gateway does: whoever the session names when sign-in is
      // required, and nobody when it is not.
      const authUser = webAuthRequired() ? await resolveWebAuth(req) : null;
      if (url.pathname === DOCS_COLLAB_PATH)
        return handleDocsCollabUpgrade(req, url, srv, authUser);
      return handleDocsRoutes({
        req,
        url,
        path: url.pathname,
        publicPrefix: "",
        authUser,
      }).then((res) => res ?? new Response("Not found", { status: 404 }));
    },
    websocket: {
      open: (ws) => void docsCollabOpen(ws),
      message: (ws, message) => void docsCollabMessage(ws, message),
      close: (ws) => void docsCollabClose(ws),
    },
  });
  origin = `http://127.0.0.1:${server.port}`;
});

afterAll(async () => {
  server.stop(true);
  await webSessionWrites();
  forgetSessions();
  for (const [key, value] of previous) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  await getConfigAsync();
  await loadGithubAuthStore();
  await rm(base, { recursive: true, force: true });
  await rm(home, { recursive: true, force: true });
});

/** What a person's browser sends: the cookie of their sign-in session,
 *  once they have one. A visitor ("") sends nothing. */
function sent(login: string): Record<string, string> {
  const session = SESSIONS.get(login);
  return session ? { cookie: `opensession_auth=${session}` } : {};
}

function as(login: string, path: string, init: RequestInit = {}) {
  return fetch(`${origin}/api/docs/${path}`, {
    ...init,
    headers: {
      ...sent(login),
      "content-type": "application/json",
      ...init.headers,
    },
  });
}

interface Socket {
  opened: boolean;
  closed: boolean;
  /** The code the server closed it with. */
  code?: number;
  /** The control frames it received, in order. */
  controls: CollabControl[];
  doc: Y.Doc;
  frames: number;
  socket: WebSocket;
}

/** Open a page's co-editing socket the way the editor does, and keep
 *  whatever document state the server sends. */
function connect(login: string, space: string, path: string): Socket {
  const query = new URLSearchParams({ space, path });
  const socket = new WebSocket(
    `${origin.replace("http", "ws")}${DOCS_COLLAB_PATH}?${query}`,
    // SAFETY: Bun's WebSocket takes request headers in place of protocols;
    // the DOM type only knows protocols.
    { headers: sent(login) } as unknown as string[],
  );
  socket.binaryType = "arraybuffer";
  const state: Socket = {
    opened: false,
    closed: false,
    doc: new Y.Doc(),
    frames: 0,
    controls: [],
    socket,
  };
  socket.addEventListener("open", () => {
    state.opened = true;
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, COLLAB_SYNC);
    syncProtocol.writeSyncStep1(encoder, state.doc);
    socket.send(encoding.toUint8Array(encoder));
  });
  socket.addEventListener("message", (event) => {
    if (!(event.data instanceof ArrayBuffer)) return;
    state.frames++;
    const decoder = decoding.createDecoder(new Uint8Array(event.data));
    const kind = decoding.readVarUint(decoder);
    if (kind === COLLAB_CONTROL)
      state.controls.push(JSON.parse(decoding.readVarString(decoder)));
    if (kind !== COLLAB_SYNC) return;
    syncProtocol.readSyncMessage(
      decoder,
      encoding.createEncoder(),
      state.doc,
      null,
    );
  });
  socket.addEventListener("close", (event) => {
    state.closed = true;
    state.code = event.code;
  });
  return state;
}

/** Type a line at the top of the page and send it, as the editor would. */
function type(from: Socket, line: string) {
  const before = Y.encodeStateVector(from.doc);
  const paragraph = new Y.XmlElement("paragraph");
  paragraph.insert(0, [new Y.XmlText(line)]);
  from.doc.getXmlFragment("default").insert(0, [paragraph]);
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, COLLAB_SYNC);
  syncProtocol.writeUpdate(encoder, Y.encodeStateAsUpdate(from.doc, before));
  from.socket.send(encoding.toUint8Array(encoder));
}

const text = (socket: Socket) =>
  socket.doc.getXmlFragment("default").toString();

async function until(done: () => boolean, ms = 20_000) {
  const end = Date.now() + ms;
  while (!done() && Date.now() < end) await Bun.sleep(25);
}

describe("Co-editing", () => {
  test("opens Markdown pages only, never another file in the space", async () => {
    const page = connect("ada", "team", "Welcome.md");
    await until(() => page.frames > 0 || page.closed);
    expect(page.opened).toBe(true);
    expect(page.closed).toBe(false);
    page.socket.close();
    for (const path of [".gitignore", "assets/logo.png", "Welcome.md.txt"]) {
      const socket = connect("ada", "team", path);
      await until(() => socket.closed);
      expect(socket.opened).toBe(false);
    }
  }, 30_000);
});

/** Put these people on the team, with sign-in required or not; when it
 *  is, each of them signs in unless they still are. `byHand` edits the
 *  file as an admin would on the server, and tells nobody. */
async function team(logins: string[], { signIn = true, byHand = false } = {}) {
  const path = join(home, "config.json");
  await writeFile(
    path,
    JSON.stringify({
      identity: {
        team: logins.map((login) => ({
          name: NAMES.get(login),
          github: login,
        })),
      },
      integrations: signIn
        ? { github: { userPrAuth: true, oauthClientId: "test-client-id" } }
        : {},
    }),
  );
  process.env.OPENSESSION_CONFIG = path;
  if (byHand) return;
  await getConfigAsync();
  if (!signIn) return;
  for (const login of logins) {
    const held = SESSIONS.get(login);
    if (held && (await resolveWebSession(held))) continue;
    const session = await createWebSession(login);
    if (session) SESSIONS.set(login, session.token);
  }
}

/** Run a test that changes who is on the team or whether sign-in is
 *  required, then put back what the other tests run under: everyone on
 *  the team and signed in. */
async function thenRestored(run: () => Promise<void>) {
  try {
    await run();
  } finally {
    await team(EVERYONE);
  }
}

/** Sign someone out, as the sign-out button does. */
async function signOut(login: string) {
  await destroyWebSession(SESSIONS.get(login) ?? "");
}

describe("Someone with a page open", () => {
  for (const [how, leave] of [
    [
      "taken off the team",
      {
        // Removed in Settings.
        first: () => team(["ada", "cy"]),
        // Removed in the file itself, which nothing has read again yet.
        second: () => team(["ada"], { byHand: true }),
      },
    ],
    [
      "who signs out",
      // In another tab: the session ends, the open page's socket does not.
      { first: () => signOut("bo"), second: () => signOut("cy") },
    ],
  ] as const) {
    test(`${how} is cut off from it, both ways`, async () => {
      await thenRestored(async () => {
        await team(["ada", "bo", "cy"]);
        const [ada, bo, cy] = ["ada", "bo", "cy"].map((login) =>
          connect(login, "team", "Welcome.md"),
        );
        await until(() => [ada, bo, cy].every((s) => s.frames > 0));
        // While all three may use it, what one types reaches the rest.
        const before = `Before anyone is ${how}.`;
        type(ada, before);
        await until(
          () => text(bo).includes(before) && text(cy).includes(before),
        );
        expect(text(bo)).toContain(before);
        expect(text(cy)).toContain(before);

        // Bo goes. Nothing more reaches his open page, and its socket
        // closes the moment the room has something for it.
        await leave.first();
        const kept = `Kept from the one ${how}.`;
        type(ada, kept);
        await until(() => bo.closed && text(cy).includes(kept));
        expect(text(cy)).toContain(kept);
        expect(bo.closed).toBe(true);
        expect(bo.code).toBe(4001);
        expect(text(bo)).not.toContain(kept);
        // Nor does the page open for him again.
        const again = connect("bo", "team", "Welcome.md");
        await until(() => again.closed);
        expect(again.opened).toBe(false);

        // Cy goes. What she then types goes to nobody.
        await leave.second();
        const late = `Typed by someone ${how}.`;
        type(cy, late);
        await until(() => cy.closed);
        expect(cy.code).toBe(4001);
        await Bun.sleep(300);
        expect(text(ada)).not.toContain(late);
        expect(ada.closed).toBe(false);
        const page = await as("ada", "page?space=team&path=Welcome.md");
        expect(await page.text()).not.toContain(late);
        ada.socket.close();
      });
    }, 30_000);
  }
});

describe("Sign-in turned on while a page is open", () => {
  test("cuts off whoever opened it without signing in, both ways, until it is off again", async () => {
    await thenRestored(async () => {
      // No sign-in yet: two visitors nobody knows have the page open.
      await team(["ada"], { signIn: false });
      const [first, second] = ["", ""].map((login) =>
        connect(login, "team", "Welcome.md"),
      );
      await until(() => first.frames > 0 && second.frames > 0);
      type(first, "Typed before sign-in.");
      await until(() => text(second).includes("before sign-in"));
      expect(text(second)).toContain("Typed before sign-in.");

      // Sign-in is turned on in Settings, with no restart. Ada signs in.
      await team(["ada"]);
      const ada = connect("ada", "team", "Welcome.md");
      await until(() => text(ada).includes("before sign-in"));
      // What she types does not reach a visitor, whose socket closes.
      type(ada, "Hiring freeze in May.");
      await until(() => first.closed);
      expect(first.code).toBe(4001);
      expect(text(first)).not.toContain("Hiring freeze");
      // And what the other visitor types goes to nobody.
      type(second, "Typed without signing in.");
      await until(() => second.closed);
      expect(second.code).toBe(4001);
      await Bun.sleep(300);
      expect(text(ada)).not.toContain("without signing in");
      expect(ada.closed).toBe(false);
      // Nor can a visitor open the page now.
      const refused = connect("", "team", "Welcome.md");
      await until(() => refused.closed);
      expect(refused.opened).toBe(false);

      // Turned off again, visitors open the page and edit it as before.
      await team(["ada"], { signIn: false });
      const [back, other] = ["", ""].map((login) =>
        connect(login, "team", "Welcome.md"),
      );
      await until(() =>
        [back, other].every((s) => text(s).includes("Hiring freeze")),
      );
      expect(text(back)).toContain("Hiring freeze in May.");
      type(back, "Typed once it was off.");
      await until(() => text(other).includes("once it was off"));
      expect(text(other)).toContain("Typed once it was off.");
      expect(back.closed).toBe(false);
      expect(other.closed).toBe(false);
      for (const socket of [ada, back, other]) socket.socket.close();
    });
  }, 30_000);
});

describe("Sign-in turned off while a page is open", () => {
  test("cuts off whoever opened it signed in, a Private page included, both ways", async () => {
    await thenRestored(async () => {
      const created = await as("ada", "pages", {
        method: "POST",
        body: JSON.stringify({
          space: "user-ada",
          title: "Budget",
          markdown: "Private numbers.\n",
        }),
      });
      expect(created.status).toBe(200);
      // Ada has her Private page open in two tabs, and a Team page.
      const [tab, second] = [0, 1].map(() =>
        connect("ada", "user-ada", "Budget.md"),
      );
      const shared = connect("ada", "team", "Welcome.md");
      await until(
        () =>
          [tab, second].every((s) => text(s).includes("Private numbers")) &&
          shared.frames > 0,
      );
      type(tab, "Typed while signed in.");
      await until(() => text(second).includes("while signed in"));
      expect(text(second)).toContain("Typed while signed in.");

      // Sign-in is turned off in Settings, with no restart. Nobody is Ada
      // to the server any more, and her session can end without it
      // noticing. What a tab then types never reaches her Private page.
      await team(["ada"], { signIn: false });
      await signOut("ada");
      type(tab, "Typed after the switch.");
      await until(() => tab.closed);
      expect(tab.code).toBe(4001);
      await Bun.sleep(300);
      expect(text(second)).not.toContain("after the switch");

      // Her Team tab gets nothing of what a visitor now types, and closes.
      const [visitor, other] = ["", ""].map((login) =>
        connect(login, "team", "Welcome.md"),
      );
      await until(() => visitor.frames > 0 && other.frames > 0);
      type(visitor, "Typed by a visitor after the switch.");
      await until(() => shared.closed && text(other).includes("by a visitor"));
      expect(shared.code).toBe(4001);
      expect(text(shared)).not.toContain("by a visitor");
      expect(text(other)).toContain("Typed by a visitor after the switch.");

      // Nobody opens her Private page now, whatever cookie they still hold.
      const again = connect("ada", "user-ada", "Budget.md");
      await until(() => again.closed);
      expect(again.opened).toBe(false);
      for (const socket of [visitor, other]) socket.socket.close();

      // Signed in again once it is back on, she finds the page as it was.
      await team(["ada"]);
      const page = await as("ada", "page?space=user-ada&path=Budget.md");
      const body = await page.text();
      expect(body).toContain("Typed while signed in.");
      expect(body).not.toContain("after the switch");
      second.socket.close();
    });
  }, 30_000);

  test("refuses an upgrade let in a moment before the switch", async () => {
    await thenRestored(async () => {
      // The gateway resolved Ada's session, then sign-in was turned off
      // before the upgrade: she is nobody now, and must not get a socket
      // on her Private page that nothing would ever check again.
      const url = new URL(
        `${origin}${DOCS_COLLAB_PATH}?space=user-ada&path=Budget.md`,
      );
      const upgrade = (authUser: { login: string; name: string } | null) => {
        let upgraded = false;
        const response = handleDocsCollabUpgrade(
          new Request(url, { headers: sent("ada") }),
          url,
          {
            upgrade: () => {
              upgraded = true;
              return true;
            },
          },
          authUser,
        );
        return { status: response?.status, upgraded };
      };
      expect(upgrade({ login: "ada", name: "Ada" })).toEqual({
        status: undefined,
        upgraded: true,
      });
      await team(EVERYONE, { signIn: false });
      expect(upgrade({ login: "ada", name: "Ada" })).toEqual({
        status: 401,
        upgraded: false,
      });
      // And the other way: let in as a visitor, then sign-in is turned on.
      await team(EVERYONE);
      expect(upgrade(null)).toEqual({ status: 401, upgraded: false });
    });
  }, 30_000);
});

describe("What a socket was let in as", () => {
  /** Open the page and read the first thing the server says. */
  async function admitted(login: string): Promise<string> {
    const socket = connect(login, "team", "Welcome.md");
    await until(() => socket.controls.length >= 2 || socket.closed);
    socket.socket.close();
    const [first, second] = socket.controls;
    // Before the room's greeting, so before a browser sends anything.
    expect(second?.t).toBe("hello");
    return first?.t === "admitted" ? first.as : "";
  }

  test("is said first: one value per sign-in session, one for all visitors", async () => {
    await thenRestored(async () => {
      const ada = await admitted("ada");
      expect(ada).not.toBe("");
      expect(await admitted("ada")).toBe(ada);
      const bo = await admitted("bo");
      expect(bo).not.toBe(ada);
      // It says nothing of the session itself.
      expect(ada).not.toContain(SESSIONS.get("ada") ?? "");
      // Signed out and in again, Ada is let in under a new session.
      await signOut("ada");
      await team(EVERYONE);
      const again = await admitted("ada");
      expect([ada, bo]).not.toContain(again);
      // With sign-in off, everyone is a visitor, whatever cookie they
      // still hold, and no session ever looked like one.
      await team(EVERYONE, { signIn: false });
      const visitor = await admitted("");
      expect(visitor).not.toBe("");
      expect(await admitted("ada")).toBe(visitor);
      expect([ada, bo, again]).not.toContain(visitor);
    });
  }, 30_000);
});

describe("The automation identity", () => {
  test("reads and writes no page, over HTTP or the co-editing socket", async () => {
    const machine = MACHINE;
    expect(SESSIONS.has(machine)).toBe(true);
    const before = await (
      await as("ada", "page?space=team&path=Welcome.md")
    ).text();
    expect(before).toContain("Welcome");
    for (const [path, init] of [
      ["page?space=team&path=Welcome.md", {}],
      ["tree?space=team", {}],
      [
        "page",
        {
          method: "PUT",
          body: JSON.stringify({
            space: "team",
            path: "Welcome.md",
            markdown: "Overwritten.\n",
          }),
        },
      ],
      [
        "pages",
        {
          method: "POST",
          body: JSON.stringify({ space: "team", title: "Machine" }),
        },
      ],
    ] satisfies [string, RequestInit][]) {
      const res = await as(machine, path, init);
      expect(res.status).toBe(401);
      expect(await res.text()).not.toContain("Welcome");
    }
    const socket = connect(machine, "team", "Welcome.md");
    await until(() => socket.closed);
    expect(socket.opened).toBe(false);
    expect(
      await (await as("ada", "page?space=team&path=Welcome.md")).text(),
    ).toBe(before);
    expect(await (await as("ada", "tree?space=team")).text()).not.toContain(
      "Machine",
    );
  }, 30_000);
});

describe("What Docs serves", () => {
  test("is never kept by the browser, a Private attachment least of all", async () => {
    const created = await as("ada", "pages", {
      method: "POST",
      body: JSON.stringify({ space: "user-ada", title: "Scans" }),
    });
    expect(created.status).toBe(200);
    const links: string[] = [];
    for (const name of ["passport.png", "contract.pdf"]) {
      const query = new URLSearchParams({
        space: "user-ada",
        page: "Scans.md",
        name,
      });
      const saved = await as("ada", `upload?${query}`, {
        method: "POST",
        body: new Uint8Array([1, 2, 3]),
      });
      expect(saved.status).toBe(200);
      const { path } = await saved.json();
      links.push(`file?${new URLSearchParams({ space: "user-ada", path })}`);
    }
    // A copy the browser may reuse is served without asking, so to
    // whoever signs in on it next. Nothing may be stored: the image, the
    // download, the page itself, or a refusal.
    for (const link of [
      ...links,
      "page?space=user-ada&path=Scans.md",
      "tree?space=user-ada",
      "search?q=Scans",
    ]) {
      const own = await as("ada", link);
      expect(own.status).toBe(200);
      expect(own.headers.get("cache-control")).toBe("no-store");
      const other = await as("bo", link);
      expect(other.headers.get("cache-control")).toBe("no-store");
      if (!link.startsWith("search")) expect(other.status).toBe(404);
    }
  }, 30_000);
});

describe("Private pages", () => {
  test("stay with their owner over HTTP and the co-editing socket", async () => {
    const created = await as("ada", "pages", {
      method: "POST",
      body: JSON.stringify({
        space: "user-ada",
        title: "Pay",
        markdown: `${SECRET}\n`,
      }),
    });
    expect(created.status).toBe(200);

    // The owner reads it, over HTTP and live: the harness works.
    const own = await as("ada", "page?space=user-ada&path=Pay.md");
    expect(await own.text()).toContain(SECRET);
    const ada = connect("ada", "user-ada", "Pay.md");
    await until(() => text(ada).includes(SECRET));
    expect(text(ada)).toContain(SECRET);

    // A teammate gets nothing over HTTP: the page, the space's tree,
    // its history and search all refuse or leave it out.
    for (const path of [
      "page?space=user-ada&path=Pay.md",
      "tree?space=user-ada",
      "history?space=user-ada&path=Pay.md",
    ]) {
      const res = await as("bo", path);
      expect(res.status).toBe(404);
      expect(await res.text()).not.toContain(SECRET);
    }
    for (const path of ["search?space=user-ada&q=Salary", "search?q=Salary"]) {
      const res = await as("bo", path);
      expect(await res.text()).not.toContain(SECRET);
    }
    const tree = await as("bo", "tree?space=team");
    expect(await tree.text()).not.toContain("Pay");

    // Nor live: the socket for Ada's space never opens for Bo, and a page
    // path that tries to climb out of Team is refused or stays in Team.
    const attempts = [
      connect("bo", "user-ada", "Pay.md"),
      connect("bo", "team", "../user-ada/Pay.md"),
      connect("bo", "team", "/../../work/user-ada/Pay.md"),
      connect("bo", "team", "Pay.md"),
    ];
    await until(() =>
      attempts.every((socket) => socket.closed || socket.frames > 0),
    );
    // Give a late frame time to arrive before judging.
    await Bun.sleep(300);
    expect(attempts[0].opened).toBe(false);
    for (const socket of attempts) expect(text(socket)).not.toContain(SECRET);

    // A signed-out caller gets neither.
    const anonymous = connect("", "user-ada", "Pay.md");
    await until(() => anonymous.closed);
    expect(anonymous.opened).toBe(false);

    // Ada's live edit reaches her own socket, never Bo's Team socket of the
    // same name.
    const bo = attempts[3];
    const fragment = ada.doc.getXmlFragment("default");
    ada.doc.on("update", (update: Uint8Array, from: unknown) => {
      if (from === null) return;
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, COLLAB_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      ada.socket.send(encoding.toUint8Array(encoder));
    });
    ada.doc.transact(() => {
      const paragraph = new Y.XmlElement("paragraph");
      paragraph.insert(0, [new Y.XmlText("Bonus pool 7")]);
      fragment.insert(fragment.length, [paragraph]);
    }, "local");
    for (const socket of [ada, ...attempts]) socket.socket.close();
    // Saved in Ada's space once her socket closes.
    let saved = "";
    for (let tries = 0; tries < 80 && !saved.includes("Bonus pool"); tries++) {
      saved = await (await as("ada", "page?space=user-ada&path=Pay.md")).text();
      await Bun.sleep(250);
    }
    expect(saved).toContain("Bonus pool");
    expect(text(bo)).not.toContain("Bonus pool");
    expect(text(bo)).not.toContain(SECRET);
  }, 60_000);
});
