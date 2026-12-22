/** Git for the demo's own repositories, with the machine's settings kept out
 *  so signing, hooks and templates never change what gets built. */

export async function demoGit(
  cwd: string,
  args: string[],
  opts: { by?: string; at?: number; input?: string } = {},
): Promise<string> {
  const name = opts.by ?? "Demo";
  const email = `${name.toLowerCase()}@demo.invalid`;
  const date = new Date(opts.at ?? Date.now()).toISOString();
  const proc = Bun.spawn(
    [
      "git",
      "-c",
      "commit.gpgsign=false",
      "-c",
      "init.defaultBranch=main",
      "-c",
      "advice.detachedHead=false",
      ...args,
    ],
    {
      cwd,
      env: {
        PATH: process.env.PATH ?? "",
        HOME: process.env.HOME ?? "",
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_CONFIG_SYSTEM: "/dev/null",
        GIT_TERMINAL_PROMPT: "0",
        GIT_AUTHOR_NAME: name,
        GIT_AUTHOR_EMAIL: email,
        GIT_COMMITTER_NAME: name,
        GIT_COMMITTER_EMAIL: email,
        GIT_AUTHOR_DATE: date,
        GIT_COMMITTER_DATE: date,
      },
      stdin: opts.input === undefined ? "ignore" : Buffer.from(opts.input),
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const [code, out, err] = await Promise.all([
    proc.exited,
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ]);
  if (code !== 0)
    throw new Error(`git ${args.join(" ")} failed: ${(err || out).trim()}`);
  return out;
}
