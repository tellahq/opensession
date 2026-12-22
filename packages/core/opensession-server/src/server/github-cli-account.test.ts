import { afterEach, beforeEach, expect, test } from "bun:test";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  githubInstallationCredential,
  githubServiceCredentialEnv,
  githubServiceReadOnlyEnv,
} from "./github-app";
import {
  githubUserRunEnv,
  resolveGithubCredential,
  serviceGithubCredential,
  soleGithubAccount,
  soleGithubLogin,
} from "./github-auth";
import {
  __resetGithubCliAccountForTest,
  githubCliAccount,
  githubCliEnabled,
} from "./github-cli-account";

const keys = [
  "PATH",
  "OPENSESSION_GITHUB_CLI",
  "OPENSESSION_LOOPBACK_HOSTS_ONLY",
  "GH_TOKEN",
] as const;
const before = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
let dir = "";

/** A `gh` that is signed in as Ada, unless signed-out exists beside it. */
const FAKE = `#!/bin/sh
[ -e "$(dirname "$0")/signed-out" ] && exit 1
case "$1" in
  auth) echo "\${GH_TOKEN:-gho_stored}" ;;
  api) echo "ada" ;;
esac
`;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "gh-cli-"));
  await writeFile(join(dir, "gh"), FAKE);
  await chmod(join(dir, "gh"), 0o755);
  process.env.PATH = `${dir}:${before.PATH}`;
  process.env.OPENSESSION_GITHUB_CLI = "1";
  process.env.OPENSESSION_LOOPBACK_HOSTS_ONLY = "1";
  __resetGithubCliAccountForTest();
});

afterEach(async () => {
  for (const key of keys)
    if (before[key] === undefined) delete process.env[key];
    else process.env[key] = before[key];
  __resetGithubCliAccountForTest();
  await rm(dir, { recursive: true, force: true });
});

test("a server one person runs acts as their gh login", async () => {
  process.env.GH_TOKEN = "gho_inherited";
  expect(await githubCliAccount()).toEqual({
    login: "ada",
    token: "gho_stored",
  });
  expect(soleGithubLogin()).toBe("ada");
  expect(soleGithubAccount()).toMatchObject({
    kind: "user",
    principal: "user:ada",
    env: { GH_TOKEN: "gho_stored" },
  });
  // Reads the server makes on its own go the same way.
  expect(await githubInstallationCredential({ repo: "acme/app" })).toEqual({
    token: "gho_stored",
    rateLimitKey: "user:ada",
  });
  const service = await resolveGithubCredential(serviceGithubCredential, {
    repo: "acme/app",
  });
  // Git keeps the person's own SSH keys and helpers: no rewrite to HTTPS.
  for (const env of [
    service.env,
    soleGithubAccount()!.env,
    githubUserRunEnv("Ada"),
  ]) {
    expect(env.GH_TOKEN).toBe("gho_stored");
    expect(env.GIT_CONFIG_COUNT).toBe("1");
    expect(JSON.stringify(env)).not.toContain("insteadOf");
  }
});

test("runs GitHub starts never hold the person's login", async () => {
  expect(await githubCliAccount()).not.toBeNull();
  for (const env of [
    await githubServiceCredentialEnv(),
    await githubServiceCredentialEnv("acme/app"),
    await githubServiceReadOnlyEnv(),
    await githubServiceReadOnlyEnv("acme/app"),
  ])
    expect(env.GH_TOKEN).toBe("");
});

test("nobody signed in means no account", async () => {
  await writeFile(join(dir, "signed-out"), "");
  expect(await githubCliAccount()).toBeNull();
  expect(soleGithubAccount()).toBeNull();
});

test("a server others can reach never uses the machine's login", async () => {
  expect(githubCliEnabled({ OPENSESSION_GITHUB_CLI: "1" })).toBe(false);
  expect(githubCliEnabled({ OPENSESSION_LOOPBACK_HOSTS_ONLY: "1" })).toBe(
    false,
  );
  delete process.env.OPENSESSION_LOOPBACK_HOSTS_ONLY;
  expect(await githubCliAccount()).toBeNull();
  expect(soleGithubLogin()).toBeNull();
});
