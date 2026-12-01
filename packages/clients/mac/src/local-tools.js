// The model command-line tools the app's own server runs: Claude Code for
// every Claude turn, Codex for ChatGPT sign-in and usage. The app does not
// carry them. It downloads the publisher's own build into its state folder:
//
//   tools/claude/<version>/claude     fetched before the server starts
//   tools/claude/current -> <version>
//   tools/codex/<version>/codex       fetched the first time something runs it
//   tools/codex/current -> <version>
//   tools/bin/codex                   a stand-in on PATH that asks for it
//
// Which version is fixed per app release (local-tools-pins.json, moved with
// scripts/pin-local-tools.js), so the server always runs the tools it was
// tested with and a new release from a publisher reaches nobody until an app
// release adopts it.
//
// A download is the file the publisher serves, checked against the checksum
// recorded with the version and, on a Mac, against their Developer ID. It is
// never modified or re-signed.
const childProcess = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { Readable, Transform } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const PINS = require("./local-tools-pins.json");

const SOURCES = {
  claude: "https://downloads.claude.ai/claude-code-releases",
  codex: "https://releases.openai.com/codex/releases",
};
// The computers both publishers build for, with Codex's name for each.
const CODEX_TARGETS = {
  "darwin-arm64": "aarch64-apple-darwin",
  "darwin-x64": "x86_64-apple-darwin",
  "linux-arm64": "aarch64-unknown-linux-musl",
  "linux-x64": "x86_64-unknown-linux-musl",
};
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?$/;
const SHA256 = /^[a-f0-9]{64}$/;
// A download that stops sending is given up on; one that keeps sending may
// take as long as the connection needs.
const STALL_MS = 60_000;
const RETRY_MS = 5 * 60_000;

class LocalToolError extends Error {}

/** Each tool, and where its publisher's installer gets a given version. */
const TOOLS = {
  claude: {
    label: "Claude Code",
    // Developer ID Application: Anthropic PBC
    teamId: "Q6L2SF6YDW",
    url: (source, version, target) =>
      `${source}/${version}/${target}/claude.zst`,
  },
  codex: {
    label: "Codex",
    // Developer ID Application: OpenAI OpCo, LLC
    teamId: "2DC432GLL2",
    onDemand: true,
    url: (source, version, target) =>
      `${source}/${version}/codex-${CODEX_TARGETS[target]}.zst`,
  },
};

/** Where `version` of a tool is downloaded from for one kind of computer. */
function toolUrl(name, source, version, target) {
  return TOOLS[name].url(source, version, target);
}

/** The first executable called `name` in a PATH value, or null. */
function findOnPath(name, pathValue) {
  for (const dir of String(pathValue || "").split(":")) {
    if (!dir) continue;
    const file = path.join(dir, name);
    try {
      if (!fs.statSync(file).isFile()) continue;
      fs.accessSync(file, fs.constants.X_OK);
      return file;
    } catch {}
  }
  return null;
}

/** On a Mac, the file must carry the publisher's Developer ID signature.
 * Elsewhere there is nothing comparable to check. */
function verifySignature(
  file,
  teamId,
  { platform = os.platform(), execFile = childProcess.execFile } = {},
) {
  if (platform !== "darwin") return Promise.resolve();
  const requirement =
    "anchor apple generic" +
    " and certificate 1[field.1.2.840.113635.100.6.2.6] exists" +
    " and certificate leaf[field.1.2.840.113635.100.6.1.13] exists" +
    ` and certificate leaf[subject.OU] = "${teamId}"`;
  return new Promise((resolve, reject) => {
    execFile(
      "/usr/bin/codesign",
      ["--verify", "--strict", `-R=${requirement}`, file],
      { timeout: 120_000, encoding: "utf8" },
      (error, _stdout, stderr) =>
        error
          ? reject(
              new LocalToolError(
                `The download is not signed by its publisher: ${String(stderr || error.message).trim()}`,
              ),
            )
          : resolve(),
    );
  });
}

function quote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

/** What `codex` on PATH is until the real one has been fetched: it leaves a
 * note for the app, waits for the download, then becomes Codex. */
function standIn(name, label, dir) {
  return `#!/bin/sh
# Written by the Open Session app at every start. ${label} is downloaded the
# first time something runs it.
dir=${quote(dir)}
real="$dir/${name}/current/${name}"
if [ ! -x "$real" ]; then
  rm -f "$dir/${name}.error"
  n=0
  while [ ! -x "$real" ]; do
    if [ -f "$dir/${name}.error" ]; then
      cat "$dir/${name}.error" >&2
      exit 127
    fi
    if [ "$n" -ge 1200 ]; then
      echo "${label} is still downloading. Try again in a minute." >&2
      exit 127
    fi
    [ $((n % 20)) -eq 0 ] && : > "$dir/${name}.wanted"
    n=$((n + 1))
    sleep 0.5
  done
fi
exec "$real" "$@"
`;
}

class LocalTools {
  constructor({
    dir,
    platform = os.platform(),
    arch = os.arch(),
    fetch = globalThis.fetch,
    execFile = childProcess.execFile,
    sources = SOURCES,
    pins = PINS,
    verify = null,
    log = () => {},
  }) {
    this.dir = dir;
    this.target = `${platform}-${arch}`;
    this.fetch = fetch;
    this.sources = sources;
    this.pins = pins;
    this.verify =
      verify ||
      ((file, teamId) => verifySignature(file, teamId, { platform, execFile }));
    this.log = log;
    this.jobs = new Map();
    this.controller = new AbortController();
    this.watcher = null;
    this.timers = [];
  }

  get binDir() {
    return path.join(this.dir, "bin");
  }

  label(name) {
    return TOOLS[name].label;
  }

  path(name) {
    return path.join(this.dir, name, "current", name);
  }

  /** The version this release of the app runs. */
  pinned(name) {
    return this.pins[name].version;
  }

  /** Whether the copy in use is the one this release runs. */
  current(name) {
    return this.installed(name) === this.pinned(name);
  }

  /** What to download for this computer, and what it must hash to. */
  release(name) {
    const { version, builds } = this.pins[name];
    const build = CODEX_TARGETS[this.target] && builds?.[this.target];
    if (
      !build ||
      !VERSION.test(version) ||
      !SHA256.test(build.sha256) ||
      (build.binarySha256 && !SHA256.test(build.binarySha256))
    )
      throw new LocalToolError(
        `${TOOLS[name].label} has no build for this computer.`,
      );
    return {
      version,
      url: toolUrl(name, this.sources[name], version, this.target),
      sha256: build.sha256,
      size: Number(build.size) || 0,
      binarySha256: build.binarySha256 || null,
    };
  }

  /** The version in use, or null when the tool has not been fetched. */
  installed(name) {
    const home = path.join(this.dir, name);
    try {
      const version = fs.readlinkSync(path.join(home, "current"));
      fs.accessSync(path.join(home, version, name), fs.constants.X_OK);
      return version;
    } catch {
      return null;
    }
  }

  /** Put the stand-ins on disk. Called before the server starts, so a note
   * left for a server that is gone is dropped here. */
  prepare() {
    fs.mkdirSync(this.binDir, { recursive: true, mode: 0o700 });
    for (const [name, tool] of Object.entries(TOOLS)) {
      if (!tool.onDemand) continue;
      fs.rmSync(path.join(this.dir, `${name}.wanted`), { force: true });
      fs.rmSync(path.join(this.dir, `${name}.error`), { force: true });
      const file = path.join(this.binDir, name);
      fs.writeFileSync(file, standIn(name, tool.label, this.dir));
      fs.chmodSync(file, 0o755);
    }
  }

  /** Fetch the version this release runs unless it is the one in use. An
   * older copy stays in use until the new one is whole. Callers asking for
   * the same tool share one download. Resolves with the path to run. */
  ensure(name, { onProgress } = {}) {
    if (this.current(name)) return Promise.resolve(this.path(name));
    let job = this.jobs.get(name);
    if (!job) {
      job = this.obtain(name, onProgress).finally(() => this.jobs.delete(name));
      this.jobs.set(name, job);
    }
    return job;
  }

  async obtain(name, onProgress) {
    const tool = TOOLS[name];
    const { signal } = this.controller;
    const release = this.release(name);
    const home = path.join(this.dir, name);
    const previous = this.installed(name);
    await this.install(name, release, { signal, onProgress });
    this.log(
      previous
        ? `${tool.label} ${previous} replaced by ${release.version}`
        : `${tool.label} ${release.version} downloaded`,
    );
    for (const entry of fs.readdirSync(home)) {
      if (entry === release.version || entry === previous) continue;
      if (VERSION.test(entry))
        fs.rmSync(path.join(home, entry), { recursive: true, force: true });
    }
    return this.path(name);
  }

  async install(name, release, { signal, onProgress }) {
    const tool = TOOLS[name];
    const home = path.join(this.dir, name);
    fs.mkdirSync(home, { recursive: true, mode: 0o700 });
    // What an interrupted download left behind.
    for (const entry of fs.readdirSync(home)) {
      if (entry.startsWith(".incoming-"))
        fs.rmSync(path.join(home, entry), { recursive: true, force: true });
    }
    const work = fs.mkdtempSync(path.join(home, ".incoming-"));
    try {
      const packed = path.join(work, `${name}.zst`);
      const sha256 = await this.download(release, packed, signal, onProgress);
      if (sha256 !== release.sha256)
        throw new LocalToolError(
          `${tool.label} ${release.version} did not match its checksum.`,
        );
      const binary = path.join(work, name);
      const unpacked = crypto.createHash("sha256");
      await pipeline(
        fs.createReadStream(packed),
        zlib.createZstdDecompress(),
        new Transform({
          transform(chunk, _encoding, done) {
            unpacked.update(chunk);
            done(null, chunk);
          },
        }),
        fs.createWriteStream(binary, { mode: 0o755 }),
        { signal },
      );
      if (
        release.binarySha256 &&
        unpacked.digest("hex") !== release.binarySha256
      )
        throw new LocalToolError(
          `${tool.label} ${release.version} did not match its checksum.`,
        );
      fs.rmSync(packed);
      fs.chmodSync(binary, 0o755);
      await this.verify(binary, tool.teamId);

      const final = path.join(home, release.version);
      fs.rmSync(final, { recursive: true, force: true });
      fs.renameSync(work, final);
      // Swapped in one step, so a run that starts now gets a whole file.
      const link = path.join(home, "current");
      const next = `${link}.next`;
      fs.rmSync(next, { force: true });
      fs.symlinkSync(release.version, next);
      fs.renameSync(next, link);
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  }

  async download(release, file, signal, onProgress) {
    const stalled = new AbortController();
    const either = AbortSignal.any([signal, stalled.signal]);
    let timer = null;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(
        () => stalled.abort(new LocalToolError("The download stalled.")),
        STALL_MS,
      );
    };
    arm();
    try {
      const response = await this.fetch(release.url, { signal: either });
      if (!response.ok || !response.body)
        throw new LocalToolError(
          `${new URL(release.url).host} answered ${response.status}.`,
        );
      const total =
        release.size || Number(response.headers.get("content-length")) || 0;
      const hash = crypto.createHash("sha256");
      let received = 0;
      await pipeline(
        Readable.fromWeb(response.body),
        new Transform({
          transform(chunk, _encoding, done) {
            hash.update(chunk);
            received += chunk.length;
            arm();
            if (onProgress) onProgress(received, total);
            done(null, chunk);
          },
        }),
        fs.createWriteStream(file, { mode: 0o600 }),
        { signal: either },
      );
      return hash.digest("hex");
    } catch (error) {
      throw stalled.signal.aborted ? stalled.signal.reason : error;
    } finally {
      clearTimeout(timer);
    }
  }

  /** While the server runs: answer the stand-ins, and fetch what a start
   * left behind. */
  watch() {
    this.stop();
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    try {
      this.watcher = fs.watch(this.dir, () => this.answer());
      this.watcher.on("error", () => {});
    } catch {
      this.every(2_000, () => this.answer());
    }
    this.answer();
    void this.refresh();
  }

  every(ms, run) {
    const timer = setInterval(run, ms);
    timer.unref?.();
    this.timers.push(timer);
  }

  /** Stop watching and give up any download under way. */
  stop() {
    this.watcher?.close();
    this.watcher = null;
    for (const timer of this.timers) clearInterval(timer);
    this.timers = [];
    this.controller.abort(new LocalToolError("The download was cancelled."));
    this.controller = new AbortController();
  }

  answer() {
    for (const [name, tool] of Object.entries(TOOLS)) {
      if (!tool.onDemand) continue;
      const wanted = path.join(this.dir, `${name}.wanted`);
      if (!fs.existsSync(wanted)) continue;
      fs.rmSync(wanted, { force: true });
      const { signal } = this.controller;
      this.ensure(name).catch((error) => {
        if (signal.aborted) return;
        const reason = `${tool.label} could not be downloaded: ${error.message}`;
        this.log(reason);
        try {
          fs.writeFileSync(path.join(this.dir, `${name}.error`), `${reason}\n`);
        } catch {}
      });
    }
  }

  /** Move every tool to the version this release runs: the one a start
   * could not download, and one fetched on demand under an older release. */
  async refresh() {
    const { signal } = this.controller;
    let failed = false;
    for (const [name, tool] of Object.entries(TOOLS)) {
      // Never fetched and only wanted on demand: left until it is asked for.
      if (tool.onDemand && !this.installed(name)) continue;
      try {
        await this.ensure(name);
      } catch (error) {
        if (signal.aborted) return;
        this.log(`${tool.label} could not be downloaded: ${error.message}`);
        failed = true;
      }
    }
    if (!failed || signal.aborted) return;
    const timer = setTimeout(() => void this.refresh(), RETRY_MS);
    timer.unref?.();
    this.timers.push(timer);
  }
}

module.exports = {
  LocalTools,
  LocalToolError,
  CODEX_TARGETS,
  SOURCES,
  findOnPath,
  toolUrl,
  verifySignature,
};
