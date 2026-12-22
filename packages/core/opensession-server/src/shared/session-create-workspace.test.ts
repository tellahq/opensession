import { describe, expect, test } from "bun:test";
import {
  canJoinCreateWorkspace,
  hasOwnCheckout,
} from "./session-create-workspace";

const codeWorkspace = {
  repo: "acme-app",
  branch: "feature",
  worktreeDir: "/tmp/acme-app-feature",
};

describe("create workspace compatibility", () => {
  test.each(["code", "ask", "scratch"] as const)(
    "%s cannot cross repository boundaries",
    (mode) => {
      expect(
        canJoinCreateWorkspace(codeWorkspace, { repo: "acme-docs", mode }),
      ).toBe(false);
      expect(
        canJoinCreateWorkspace(
          { repo: "acme-app" },
          { repo: "acme-docs", mode },
        ),
      ).toBe(false);
    },
  );

  test("code can share or stack in its own repository", () => {
    expect(
      canJoinCreateWorkspace(codeWorkspace, { repo: "acme-app", mode: "code" }),
    ).toBe(true);
  });

  test("a pinned Ask checkout cannot join even a same-repo owned worktree", () => {
    expect(
      canJoinCreateWorkspace(codeWorkspace, { repo: "acme-app", mode: "ask" }),
    ).toBe(false);
    expect(
      canJoinCreateWorkspace(
        { repo: "acme-app" },
        { repo: "acme-app", mode: "ask" },
      ),
    ).toBe(true);
  });

  test("a PR Ask may join only its own branch's worktree", () => {
    expect(
      canJoinCreateWorkspace(codeWorkspace, {
        repo: "acme-app",
        mode: "ask",
        fromPr: true,
        branch: "feature",
      }),
    ).toBe(true);
    expect(
      canJoinCreateWorkspace(codeWorkspace, {
        repo: "acme-app",
        mode: "ask",
        fromPr: true,
        branch: "other",
      }),
    ).toBe(false);
    expect(
      canJoinCreateWorkspace(codeWorkspace, {
        repo: "acme-docs",
        mode: "ask",
        fromPr: true,
        branch: "feature",
      }),
    ).toBe(false);
  });

  test("repo-less asks and scratch sessions stay repo-less and share scratch destinations", () => {
    for (const mode of ["ask", "scratch"] as const) {
      expect(canJoinCreateWorkspace(codeWorkspace, { mode })).toBe(false);
      expect(canJoinCreateWorkspace({}, { mode })).toBe(true);
      expect(
        canJoinCreateWorkspace({ worktreeDir: "/tmp/acme-scratch" }, { mode }),
      ).toBe(true);
      expect(
        canJoinCreateWorkspace(
          { branch: "feature", worktreeDir: "/tmp/acme-code" },
          { mode },
        ),
      ).toBe(false);
    }
    expect(canJoinCreateWorkspace({}, { repo: "acme-app", mode: "code" })).toBe(
      false,
    );
  });
});

describe("space workspaces", () => {
  const space = { repo: "acme-app", space: true as const };

  test("take a Scratch coordinator even though they have a project", () => {
    expect(canJoinCreateWorkspace(space, { mode: "scratch" })).toBe(true);
  });

  test("keep the repository boundary for every other mode", () => {
    expect(
      canJoinCreateWorkspace(space, { repo: "acme-docs", mode: "code" }),
    ).toBe(false);
    expect(canJoinCreateWorkspace(space, { mode: "ask" })).toBe(false);
  });
});

describe("project folders", () => {
  const folder = { sidebarProject: true };

  test("file a session with its own checkout, whatever its repository", () => {
    expect(
      canJoinCreateWorkspace(folder, {
        repo: "acme-app",
        mode: "code",
        ownCheckout: true,
      }),
    ).toBe(true);
  });

  test("only a coordinator that writes no code stays out of the checkout", () => {
    const coordinator = true;
    expect(hasOwnCheckout({ mode: "ask", coordinator })).toBe(true);
    expect(hasOwnCheckout({ mode: "code", coordinator })).toBe(false);
    expect(
      hasOwnCheckout({ mode: "code", coordinator, isolatedWorktree: true }),
    ).toBe(true);
  });

  test("keep the boundary for a session that would share a checkout", () => {
    expect(
      canJoinCreateWorkspace(folder, { repo: "acme-app", mode: "code" }),
    ).toBe(false);
  });
});
