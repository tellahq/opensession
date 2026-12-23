import { expect, test } from "bun:test";

const started = `
  import { portalHostCommand, spawnPortalHost } from ${JSON.stringify(`${import.meta.dir}/portal-host-process.ts`)};
  const pid = await spawnPortalHost({
    command: portalHostCommand("sleep 60"),
    cwd: "/",
    env: { PATH: process.env.PATH },
    log: 2,
  });
  console.log(pid);
  process.exit(0);
`;

async function portalAfterExit(env: Record<string, string>): Promise<number> {
  const server = Bun.spawn([process.execPath, "-e", started], {
    env: { PATH: process.env.PATH!, HOME: process.env.HOME!, ...env },
    stdout: "pipe",
    stderr: "ignore",
  });
  const pid = Number(await new Response(server.stdout).text());
  await server.exited;
  expect(pid).toBeGreaterThan(1);
  return pid;
}

function alive(pid: number): boolean {
  try {
    process.kill(-pid, 0);
    return true;
  } catch {
    return false;
  }
}

test("a Portal ends with a server that ends with its app", async () => {
  const pid = await portalAfterExit({
    OPENSESSION_EXIT_WITH_PARENT: String(process.pid),
  });
  for (let i = 0; i < 100 && alive(pid); i++) await Bun.sleep(20);
  expect(alive(pid)).toBe(false);
});

test("a Portal outlives a service that restarts", async () => {
  const pid = await portalAfterExit({});
  await Bun.sleep(200);
  expect(alive(pid)).toBe(true);
  process.kill(-pid, "SIGKILL");
});
