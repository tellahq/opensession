/**
 * The GitHub account the machine's own `gh` is signed in to, for a server one
 * person runs for themselves (OPENSESSION_GITHUB_CLI=1).
 *
 * Such a server has no GitHub App and nobody to connect one, so without this
 * it can push over the person's SSH key but not read, comment on or merge a
 * pull request. It is never on by default: on a shared server the machine's
 * login belongs to an operator, not to whoever asks.
 *
 * The token stays in memory. It is read again every few minutes and after a
 * failed read, so signing in or out with `gh` takes effect without a restart.
 */
export interface GithubCliAccount {
  login: string;
  token: string;
}

const FRESH_MS = 5 * 60_000;
/** Nobody signed in yet: look again soon, but not on every request. */
const RETRY_MS = 5_000;
const TIMEOUT_MS = 10_000;

interface State {
  account: GithubCliAccount | null;
  readAt: number;
  reading?: Promise<GithubCliAccount | null>;
}
const g = globalThis as typeof globalThis & { __githubCliAccount?: State };
const state = (g.__githubCliAccount ??= {
  account: null,
  readAt: Number.NEGATIVE_INFINITY,
});

export function githubCliEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  // Only a server nothing but this machine can address.
  return (
    env.OPENSESSION_GITHUB_CLI === "1" &&
    env.OPENSESSION_LOOPBACK_HOSTS_ONLY === "1"
  );
}

async function gh(args: string[]): Promise<string | null> {
  // The person's stored login, not a token this process happens to carry.
  const { GH_TOKEN: _a, GITHUB_TOKEN: _b, ...env } = process.env;
  try {
    const proc = Bun.spawn(["gh", ...args], {
      env: { ...env, GH_PROMPT_DISABLED: "1" },
      stdin: "ignore",
      stdout: "pipe",
      stderr: "ignore",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await new Response(proc.stdout).text();
    return (await proc.exited) === 0 ? text.trim() : null;
  } catch {
    // No gh on this machine.
    return null;
  }
}

async function read(): Promise<GithubCliAccount | null> {
  const token = await gh(["auth", "token", "--hostname", "github.com"]);
  if (!token) return null;
  // The same token still belongs to the same person.
  if (state.account?.token === token) return state.account;
  const login = await gh([
    "api",
    "--hostname",
    "github.com",
    "user",
    "--jq",
    ".login",
  ]);
  return login && /^[a-z\d][a-z\d_-]{0,255}$/i.test(login)
    ? { login, token }
    : null;
}

/** The signed-in account, read when what is known has aged. */
export async function githubCliAccount(): Promise<GithubCliAccount | null> {
  if (!githubCliEnabled()) return null;
  const age = performance.now() - state.readAt;
  if (age < (state.account ? FRESH_MS : RETRY_MS)) return state.account;
  state.reading ??= read()
    .then((account) => {
      state.account = account;
      state.readAt = performance.now();
      return account;
    })
    .finally(() => {
      state.reading = undefined;
    });
  return state.reading;
}

/** The account as last read, for callers that cannot wait. Asking also has it
 *  read again when it has aged. */
export function knownGithubCliAccount(): GithubCliAccount | null {
  if (!githubCliEnabled()) return null;
  void githubCliAccount();
  return state.account;
}

export function __resetGithubCliAccountForTest(): void {
  state.account = null;
  state.readAt = Number.NEGATIVE_INFINITY;
}
