/**
 * The demo account's agent: an OpenAI-compatible model served by the demo
 * server itself. It follows scripts instead of thinking, but everything it
 * asks for really happens: the engine runs its commands, reads and edits real
 * files, streams its words, and stops, steers and queues as with any model.
 *
 * A dataset brings scripts for its own stories. Any other message gets a
 * small honest turn: a real search, a real edit, and a line saying a script
 * wrote it.
 */

import { mkdir, writeFile } from "fs/promises";
import { dirname } from "path";
import { stateDir } from "../../paths";
import { stripContext } from "../../prompt-context";
import { configPath as modelProvidersPath } from "../../model-providers";
import { publishJsonFile } from "../../shared/json-file-cache";
import {
  demoDatasetDir,
  loadDemoDataset,
  resolveDemoText,
  type DemoDataset,
  type DemoStep,
} from "./dataset";
import { demoRoot } from "./pr-host";
import { join } from "path";

export const DEMO_MODEL_PATH = "/api/demo/model/v1";
const PROVIDER = "demo";
const MODEL = "scripted";

export function demoModelId(_data?: DemoDataset): string {
  return `pi/${PROVIDER}/${MODEL}`;
}

/** Points the engine at this server's own scripted model. */
export async function writeDemoAgentConfig(_data: DemoDataset): Promise<void> {
  const port = process.env.PORT || "3850";
  const providers = {
    providers: {
      [PROVIDER]: {
        apiKey: "demo",
        baseURL: `http://127.0.0.1:${port}${DEMO_MODEL_PATH}`,
        api: "openai-completions",
        name: "Demo",
        catalog: {
          [MODEL]: {
            display_name: "Demo Agent",
            context_length: 200_000,
            max_output_tokens: 8_192,
            input_modalities: ["text", "image"],
          },
        },
      },
    },
  };
  const engine = { enabled: true, pickerModels: [demoModelId()] };
  for (const [path, value] of [
    [modelProvidersPath(), providers],
    [process.env.OPENSESSION_PI_CONFIG || stateDir("pi.json"), engine],
  ] as const) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, {
      mode: 0o600,
    });
    await publishJsonFile(path, value);
  }
}

// ── What to do next ──────────────────────────────────────────────────────

interface ChatMessage {
  role: string;
  content?: unknown;
  tool_calls?: {
    id: string;
    function: { name: string; arguments: string };
  }[];
}

export interface ChatRequest {
  messages?: ChatMessage[];
  tools?: { function?: { name?: string } }[];
  stream?: boolean;
}

export interface AgentAction {
  text?: string;
  /** The model's own error, instead of an answer. */
  error?: { status: number; message: string };
  tool?: { name: string; input: Record<string, unknown> };
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) =>
      part && typeof part === "object" && "text" in part
        ? String((part as { text: unknown }).text)
        : "",
    )
    .join("\n");
}

/** The note withUploadsNote (uploads.ts) puts under a message with files. */
const UPLOADS_NOTE =
  /\n*\[The user attached \d+ file\(s\), saved to disk[^\n]*\n([\s\S]*?)\n\]\s*$/;

/** The files sent with a message, where the server put them. */
export function filesOf(content: unknown): { name: string; path: string }[] {
  const lines = stripContext(textOf(content)).trim().match(UPLOADS_NOTE)?.[1];
  return (lines?.split("\n") ?? []).flatMap((line) => {
    const [, name, path] = line.match(/^- (.+?): (\/.+)$/) ?? [];
    return name && path ? [{ name, path }] : [];
  });
}

/** The person's own words, without the name prefix the server adds or what
 *  it appends for the model. Files alone ask what is in them. */
export function askOf(content: unknown): string {
  const text = stripContext(textOf(content)).trim();
  const words = text
    .replace(UPLOADS_NOTE, "")
    .replace(/^\[[^\]\n]{1,40}\]\s+/, "")
    .trim();
  return words || (UPLOADS_NOTE.test(text) ? "What is in this?" : "");
}

const STOP_WORDS = new Set(
  "about after again also anything because been before being could does doing done from have into just like make many more most much need only other over please should show some still than that their them then there these they this those through very want what when where which while will with would your you the and for are can how who why not add fix let try use get our its was has see off out all any".split(
    " ",
  ),
);

export function keywordsOf(ask: string): string[] {
  const seen = new Set<string>();
  for (const word of ask.toLowerCase().match(/[a-z][a-z0-9]{2,}/g) ?? [])
    if (!STOP_WORDS.has(word)) seen.add(word.replace(/(ing|ed|s)$/, ""));
  return [...seen].filter((word) => word.length > 2).slice(0, 4);
}

function sentence(ask: string): string {
  const line = ask.split("\n")[0]!.trim();
  return line.length > 90 ? `${line.slice(0, 89)}…` : line;
}

export function slugOf(ask: string, words = 5): string {
  return (
    ask
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .split(" ")
      .slice(0, words)
      .join("-") || "note"
  );
}

const SCRIPTED = "This demo's agent follows a script.";

const isShip = (ask: string) =>
  /\b(ship|publish)\b|push (it )?to main/i.test(ask);
const isPr = (ask: string) => /\b(pull request|pr)\b/i.test(ask);
/** Asks to deliver earlier work rather than for new work. */
const isDelivery = (ask: string) => isShip(ask) || isPr(ask);

const isQuestion = (ask: string) =>
  ask.trim().endsWith("?") ||
  /^(how|what|where|which|who|why|when|is|are|does|did|status)\b/i.test(ask);

type Results = { text: string }[];

/** The generic turns. Each step sees what the ones before it returned. */
function genericSteps(
  ask: string,
  subject: string,
  /** False in a chat that may only read. */
  writes = true,
): ((results: Results) => DemoStep)[] {
  const lower = ask.toLowerCase();
  if (isShip(ask)) return shipSteps(subject);
  if (isPr(ask)) return prSteps(subject);
  if (/\b(run|rerun)\b.*\b(test|check|benchmark)/.test(lower))
    return [
      () => ({ bash: "./scripts/test", description: "Running the tests" }),
      (results) => ({
        say: `Ran the tests:\n\n\`\`\`text\n${tail(results[0]?.text, 6)}\n\`\`\``,
      }),
    ];
  const words = keywordsOf(ask);
  const search: DemoStep = {
    bash: words.length
      ? `git grep -n -i -I ${words.map((word) => `-e '${word}'`).join(" ")} | head -20`
      : "git ls-files | head -40",
    description: words.length
      ? `Searching the code for “${words.join("”, “")}”`
      : "Looking through the files",
  };
  const hit = (results: Results) =>
    results[0]?.text.match(/^([\w./@-]+\.\w+)(?::(\d+))?/m);
  if (isQuestion(ask) || !writes)
    return [
      () => search,
      (results) => {
        const path = hit(results)?.[1];
        return path ? { read: path } : { say: nothing(words) };
      },
      (results) => {
        const [, path, line] = hit(results) ?? [];
        const lines = (results[0]?.text.split("\n") ?? []).filter((one) =>
          /^[\w./@-]+\.\w+:/.test(one),
        );
        return {
          say: `The closest thing is in \`${path}\`${line ? `, line ${line}` : ""}. ${lines.length === 1 ? "That is the only place" : `${lines.length} lines`} in the repository ${lines.length === 1 ? "that mentions it" : "mention it"}:\n\n\`\`\`text\n${lines.slice(0, 5).join("\n")}\n\`\`\`\n\n${SCRIPTED}`,
        };
      },
    ];
  const note = `notes/${slugOf(ask)}.md`;
  return [
    () => search,
    (results) => {
      const path = hit(results)?.[1];
      return path ? { read: path } : { read: "README.md" };
    },
    (results) => {
      const places = [
        ...new Set(
          (results[0]?.text.match(/^[\w./@-]+\.\w+(?=:|$)/gm) ?? []).slice(
            0,
            12,
          ),
        ),
      ];
      return {
        write: note,
        content: `# ${sentence(ask)}\n\n${
          places.length
            ? `Where it would go:\n\n${places.map((path) => `- \`${path}\``).join("\n")}\n`
            : "Nothing in the repository mentions this yet.\n"
        }`,
      };
    },
    () => ({
      // A branch that is already pushed has a pull request to keep current.
      bash: `./scripts/test && if git rev-parse -q --verify '@{u}' >/dev/null; then ${commit(subject)}; git push -q; fi`,
      description: "Running the tests",
    }),
    () => ({
      say: `I looked for where this belongs, wrote it up in \`${note}\` and ran the tests, which pass. You can review it under Changes, ship it, or ask for a pull request.\n\n${SCRIPTED}`,
    }),
  ];
}

/** Opens what was sent along and says what is in it. */
function fileSteps(
  files: { name: string; path: string }[],
): ((results: Results) => DemoStep)[] {
  const names = files.map((file) => file.name).join(", ");
  const quoted = (path: string) => `'${path.replaceAll("'", "'\\''")}'`;
  return [
    () => ({
      bash: files
        .map(({ path }) =>
          path.endsWith(".zip")
            ? `unzip -Z1 ${quoted(path)} | head -20`
            : `if grep -Iq . ${quoted(path)}; then head -5 ${quoted(path)}; else wc -c < ${quoted(path)} | sed 's/^ *//; s/$/ bytes/'; fi`,
        )
        .join("; "),
      description: `Opening ${names}`,
    }),
    (results) => ({
      say: `I opened ${names}. It starts like this:\n\n\`\`\`text\n${(results[0]?.text ?? "").trim().slice(0, 600)}\n\`\`\`\n\n${SCRIPTED}`,
    }),
  ];
}

const nothing = (words: string[]) =>
  `Nothing in this repository mentions ${words.length ? `“${words.join("”, “")}”` : "that"}.\n\n${SCRIPTED}`;

const tail = (text: string | undefined, lines: number) =>
  (text ?? "").trim().split("\n").slice(-lines).join("\n");

/** Commits whatever the session changed, under the words that asked for it. */
const commit = (subject: string) =>
  `git add -A && (git diff --cached --quiet || git commit -q -m '${subject.replaceAll("'", "\u2019")}')`;

const failed = (text = "") =>
  /\b(CONFLICT|error:|fatal:|rejected)\b/.test(text);

const shipSteps = (subject: string): ((results: Results) => DemoStep)[] => [
  () => ({
    bash: `${commit(subject)}; git fetch -q origin && git rebase origin/main 2>&1 | tail -3`,
    description: "Rebasing on main",
  }),
  (results) =>
    failed(results[0]?.text)
      ? {
          bash: "git rebase --abort; git status -sb | head -5",
          description: "Putting the branch back",
        }
      : { bash: "./scripts/test", description: "Running the tests" },
  (results) =>
    failed(results[0]?.text)
      ? {
          say: "I couldn't ship this: `main` changed the same lines. The branch is as it was. Say which side to keep and I'll merge it.",
        }
      : {
          bash: 'git log --oneline origin/main..HEAD | cat; git push origin HEAD:refs/heads/main 2>&1 | tail -2; echo "main is at $(git rev-parse --short origin/main)"',
          description: "Pushing to main",
        },
  (results) =>
    failed(results[2]?.text)
      ? { say: "The push was refused because `main` moved. Ship it again." }
      : {
          say: `Shipped to \`main\` at \`${results[2]?.text.match(/main is at (\w+)/)?.[1] ?? "HEAD"}\`. The tests passed on the way.`,
        },
];

const prSteps = (subject: string): ((results: Results) => DemoStep)[] => [
  () => ({ bash: commit(subject), description: "Committing the change" }),
  () => ({
    bash: 'git push -u origin HEAD 2>&1 | tail -2; echo "on $(git branch --show-current)"',
    description: "Pushing the branch",
  }),
  (results) =>
    failed(results[1]?.text)
      ? {
          say: `The push failed:\n\n\`\`\`text\n${tail(results[1]?.text, 4)}\n\`\`\``,
        }
      : {
          say: "The pull request is open. Its checks are running; you can merge once they pass.",
        },
];

/** Which step of a turn comes next, and what the finished ones returned. */
export function turnSoFar(messages: ChatMessage[]): {
  ask: string;
  /** What came with it. */
  files: { name: string; path: string }[];
  /** Everything asked in this conversation, newest first. */
  asks: string[];
  results: Results;
} {
  let start = -1;
  for (let i = messages.length - 1; i >= 0; i--)
    if (messages[i]!.role === "user" && askOf(messages[i]!.content)) {
      start = i;
      break;
    }
  return {
    ask: start < 0 ? "" : askOf(messages[start]!.content),
    files: start < 0 ? [] : filesOf(messages[start]!.content),
    asks: messages
      .filter((message) => message.role === "user")
      .map((message) => askOf(message.content))
      .filter(Boolean)
      .reverse(),
    results: messages
      .slice(start + 1)
      .filter((message) => message.role === "tool")
      .map((message) => ({ text: textOf(message.content) }))
      // A restart cut this one short, so it is done again.
      .filter((result) => !result.text.startsWith("Interrupted:")),
  };
}

/** The session tools arrive directly or behind the searchable catalog. */
function sessionTool(
  tools: string[],
  name: string,
  input: Record<string, unknown>,
): AgentAction {
  const short = name.slice(name.indexOf("_") + 1);
  const direct = tools.find((tool) => tool.endsWith(short));
  return {
    tool: direct
      ? { name: direct, input }
      : {
          name: tools.find((tool) => tool.endsWith("mcp_call")) ?? name,
          input: { name, arguments: input },
        },
  };
}

function actionFor(
  step: Exclude<DemoStep, { fail: string }>,
  tools: string[],
): AgentAction {
  if ("say" in step) return { text: step.say };
  if ("call" in step) return sessionTool(tools, step.call, step.input);
  if ("bash" in step)
    return {
      tool: {
        name: "bash",
        input: {
          command: step.bash,
          // The longest one call may take: a demo's jobs run for minutes.
          timeout: 600,
          ...(step.description ? { description: step.description } : {}),
        },
      },
    };
  if ("read" in step)
    return { tool: { name: "read", input: { path: step.read } } };
  if ("write" in step)
    return {
      tool: {
        name: "write",
        input: { path: step.write, content: step.content },
      },
    };
  return {
    tool: {
      name: "edit",
      input: {
        path: step.edit,
        edits: [{ oldText: step.find, newText: step.replace }],
      },
    },
  };
}

/** One request per piece of work: a line each, or both halves of "x and y"
 *  when each is a task on its own. */
export function splitWork(ask: string): string[] {
  let parts = ask
    .split(/[\n;]+/)
    .map((part) => part.replace(/^[\s\-•*]+|[\s.]+$/g, ""))
    .filter(Boolean);
  if (parts.length === 1) {
    const halves = parts[0]!.split(/,? and (?=[a-z]+ )/i);
    if (halves.length > 1 && halves.every((half) => half.split(" ").length > 2))
      parts = halves;
  }
  return parts
    .slice(0, 4)
    .map((part) => part[0]!.toUpperCase() + part.slice(1));
}

/** A project's home chat hands work out instead of doing it. */
function coordinate(
  ask: string,
  results: Results,
  call: (tool: string, input: Record<string, unknown>) => AgentAction,
): AgentAction {
  if (isQuestion(ask)) {
    if (!results.length)
      return call("list_sessions", { filter: "active", limit: 40 });
    const { text } = results[0]!;
    const running = text.match(/^ *running ·/gm)?.length ?? 0;
    const waiting = Number(text.match(/(\d+) waiting on input/)?.[1] ?? 0);
    const count = (n: number) =>
      n === 1 ? "One session" : `${n || "No"} sessions`;
    return {
      text: `${count(running)} ${running === 1 ? "is" : "are"} running${waiting ? `, and ${waiting} need${waiting === 1 ? "s" : ""} an answer` : ". Nothing waits for you"}. The list beside this chat has this project's.`,
    };
  }
  const work = splitWork(ask);
  if (results.length < work.length)
    return call("spawn_task", {
      prompt: work[results.length],
      title: sentence(work[results.length]!),
      mode: "code",
      isolatedWorktree: true,
    });
  return {
    text:
      work.length === 1
        ? "I started a session for it. The list beside this chat follows it."
        : `I split it into ${work.length} sessions that run side by side. The list beside this chat follows them.`,
  };
}

/** How often a message already met its scripted error. */
const failures = new Map<string, number>();

export async function nextAction(
  request: ChatRequest,
  data: DemoDataset | null,
): Promise<AgentAction> {
  const messages = request.messages ?? [];
  const { ask, asks, files, results } = turnSoFar(messages);
  const tools = (request.tools ?? []).map((tool) => tool.function?.name ?? "");
  // The briefing travels with the message (coordinator.ts), not the system
  // prompt, and comes back later in the conversation.
  const coordinating = messages.some(
    (message) =>
      message.role !== "assistant" &&
      message.role !== "tool" &&
      textOf(message.content).includes("Coordinator mode is on"),
  );
  if (coordinating) {
    const call = (tool: string, input: Record<string, unknown>) =>
      sessionTool(tools, `opensession-sessions_${tool}`, input);
    if (tools.some((name) => /spawn_task|mcp_call/.test(name)))
      return coordinate(ask, results, call);
  }
  // The server wakes a session with words of its own (a script it started
  // ended): one a script knows is a turn, not the last ask over again.
  const last = messages.findLastIndex((message) => message.role === "user");
  const woken =
    last >= 0 && !askOf(messages[last]!.content)
      ? textOf(messages[last]!.content)
      : "";
  const find = (text: string) =>
    data?.scripts?.find((one) => new RegExp(one.match, "i").test(text));
  const wake = woken ? find(woken) : undefined;
  if (wake)
    results.splice(
      0,
      results.length,
      ...messages
        .slice(last + 1)
        .filter((message) => message.role === "tool")
        .map((message) => ({ text: textOf(message.content) })),
    );
  const script = wake ?? find(ask);
  const steps = script
    ? script.steps.map((step) => () => step)
    : files.length
      ? fileSteps(files)
      : genericSteps(
          ask,
          sentence(asks.find((one) => !isDelivery(one)) ?? ask),
          !tools.length || tools.includes("write"),
        );
  // Only tool steps produce a result, so the count of results is the place.
  let seen = 0;
  for (const make of steps) {
    const step = make(results);
    if ("fail" in step) {
      const failed = failures.get(ask) ?? 0;
      if (results.length || failed >= step.times) continue;
      failures.set(ask, failed + 1);
      return { error: { status: step.status, message: step.fail } };
    }
    if ("say" in step && seen >= results.length) {
      const next = steps[steps.indexOf(make) + 1]?.(results);
      // Words before more work go out with the call that follows them.
      return next && !("fail" in next)
        ? { ...actionFor(next, tools), text: step.say }
        : actionFor(step, tools);
    }
    if ("say" in step) continue;
    if (seen >= results.length) return actionFor(step, tools);
    if (
      "call" in step &&
      step.refused &&
      /declined|Nobody answered|Could not/.test(results[seen]!.text)
    )
      return { text: step.refused };
    seen++;
  }
  return { text: "Done." };
}

// ── The endpoint ─────────────────────────────────────────────────────────

const TOKEN_MS = 22;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function completion(action: AgentAction, id: string) {
  return {
    message: {
      role: "assistant",
      content: action.text ?? null,
      ...(action.tool
        ? {
            tool_calls: [
              {
                id,
                type: "function",
                function: {
                  name: action.tool.name,
                  arguments: JSON.stringify(action.tool.input),
                },
              },
            ],
          }
        : {}),
    },
    finish_reason: action.tool ? "tool_calls" : "stop",
  };
}

const tokens = (text: string) => Math.ceil(text.length / 4);

export async function handleDemoModel(req: Request, path: string) {
  if (req.method === "GET" && path === `${DEMO_MODEL_PATH}/models`)
    return Response.json({
      object: "list",
      data: [{ id: MODEL, object: "model", context_length: 200_000 }],
    });
  if (req.method !== "POST" || path !== `${DEMO_MODEL_PATH}/chat/completions`)
    return undefined;
  const text = await req.text();
  const request = JSON.parse(text) as ChatRequest;
  const data = demoDatasetDir()
    ? resolveDemoText(await loadDemoDataset(), join(demoRoot(), "media"))
    : null;
  const action = await nextAction(request, data);
  // The dataset knows where its own app keeps a real model.
  if (data?.realModel && action.text?.endsWith(SCRIPTED))
    action.text += ` ${data.realModel}`;
  if (action.error)
    return Response.json(
      { error: { message: action.error.message, type: "overloaded_error" } },
      { status: action.error.status },
    );
  const id = `call_${crypto.randomUUID().slice(0, 12)}`;
  const created = Math.floor(Date.now() / 1000);
  const usage = {
    prompt_tokens: tokens(text),
    completion_tokens: tokens(JSON.stringify(action)),
    total_tokens: tokens(text) + tokens(JSON.stringify(action)),
  };
  if (!request.stream)
    return Response.json({
      id,
      object: "chat.completion",
      created,
      model: MODEL,
      choices: [{ index: 0, ...completion(action, id) }],
      usage,
    });
  const encoder = new TextEncoder();
  const stopped = req.signal;
  return new Response(
    new ReadableStream({
      async start(controller) {
        const send = (
          delta: object,
          finish: string | null = null,
          extra = {},
        ) =>
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                id,
                object: "chat.completion.chunk",
                created,
                model: MODEL,
                choices: [{ index: 0, delta, finish_reason: finish }],
                ...extra,
              })}\n\n`,
            ),
          );
        try {
          send({ role: "assistant", content: "" });
          await pause(500);
          for (const word of action.text?.match(/\S+\s*|\s+/g) ?? []) {
            if (stopped.aborted) return;
            send({ content: word });
            await pause(TOKEN_MS);
          }
          if (action.tool) {
            const call = completion(action, id).message.tool_calls![0]!;
            send({ tool_calls: [{ index: 0, ...call }] });
          }
          send({}, action.tool ? "tool_calls" : "stop", { usage });
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
        } catch {
          // The reader went away: the run was stopped.
        }
      },
    }),
    {
      headers: {
        "content-type": "text/event-stream",
        "cache-control": "no-cache",
      },
    },
  );
}

// ── The small side calls ─────────────────────────────────────────────────

/** The same words twice are two pieces of work, so two branches. */
async function freeBranch(name: string): Promise<string> {
  const { indexedLiveSessionsByBranch } =
    await import("../../session-list-store");
  for (let n = 1; ; n++) {
    const branch = n === 1 ? name : `${name}-${n}`;
    if (!(await indexedLiveSessionsByBranch([branch]))?.length) return branch;
  }
}

/**
 * Titles, branch names and suggested replies come from one-shot model calls.
 * A demo answers those here, from the same words, without a model.
 */
export async function demoOneShot(
  label: string,
  prompt: string,
): Promise<string | null> {
  if (label === "suggest-branch")
    return JSON.stringify({
      branch: await freeBranch(slugOf(prompt.replace(/^[^\n]*\n+/, ""), 4)),
    });
  if (label === "composer-prediction" || label === "reply-suggestions") {
    const data = await loadDemoDataset();
    const known = data.sessions.find((session) => {
      if (!session.suggestion) return false;
      // The last words up to a picture or a link: those are written
      // differently in the stored transcript.
      const said = session.transcript
        .flatMap((entry) => ("text" in entry ? [entry.text] : []))
        .map((text) => text.split(/\{\{|OPENSESSION_/)[0]!.slice(0, 80))
        .findLast((text) => text.length > 20);
      return !!said && prompt.includes(said);
    });
    if (label === "reply-suggestions") return null;
    if (known) return known.suggestion!;
    if (/You can review it under Changes/.test(prompt)) return "Ship it";
  }
  return null;
}
