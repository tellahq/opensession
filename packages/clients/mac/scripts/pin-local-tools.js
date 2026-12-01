#!/usr/bin/env node
// Choose the Claude Code and Codex releases this version of the app
// downloads (src/local-tools-pins.json). The app never asks a publisher what
// is newest: it fetches exactly the version and checksums written here, so a
// release only moves to a newer tool after someone ran this and tested it.
//
//   node scripts/pin-local-tools.js           move both to the current release
//   node scripts/pin-local-tools.js claude    only Claude Code
//   node scripts/pin-local-tools.js --check   say what is newer; change nothing
const fs = require("node:fs");
const path = require("node:path");
const { CODEX_TARGETS, SOURCES, toolUrl } = require("../src/local-tools");

const PINS_FILE = path.join(__dirname, "..", "src", "local-tools-pins.json");
// Where each publisher says which release is current.
const CHANNELS = {
  claude: `${SOURCES.claude}/latest`,
  codex: "https://releases.openai.com/codex/channels/latest",
};
const LABELS = { claude: "Claude Code", codex: "Codex" };
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?$/;
const SHA256 = /^[a-f0-9]{64}$/;
const TIMEOUT_MS = 30_000;

function versionOf(value, name) {
  const version = String(value || "").trim();
  if (!VERSION.test(version))
    throw new Error(`${LABELS[name]} did not say which version is current.`);
  return version;
}

function checksumOf(value, name, target) {
  const checksum = String(value || "");
  if (!SHA256.test(checksum))
    throw new Error(`${LABELS[name]} has no checksum for ${target}.`);
  return checksum;
}

/** What each publisher currently serves, for every computer the app's server
 * can run on: `{ version, builds: { <target>: { sha256, ... } } }`. */
const CURRENT = {
  async claude(get, { channels, sources }) {
    const version = versionOf(await get.text(channels.claude), "claude");
    const [packed, plain] = await Promise.all([
      get.json(`${sources.claude}/${version}/manifest.zst.json`),
      get.json(`${sources.claude}/${version}/manifest.json`),
    ]);
    const builds = {};
    for (const target of Object.keys(CODEX_TARGETS)) {
      const entry = packed?.platforms?.[target];
      builds[target] = {
        sha256: checksumOf(entry?.checksum, "claude", target),
        size: Number(entry?.size) || 0,
        binarySha256: checksumOf(
          plain?.platforms?.[target]?.checksum,
          "claude",
          target,
        ),
      };
    }
    return { version, builds };
  },
  async codex(get, { channels, sources }) {
    const channel = await get.json(channels.codex);
    const version = versionOf(
      String(channel?.tag_name || "").replace(/^rust-v/, ""),
      "codex",
    );
    const assets = Array.isArray(channel?.assets) ? channel.assets : [];
    const builds = {};
    for (const target of Object.keys(CODEX_TARGETS)) {
      // The app builds this address itself. A channel that names any other
      // one is describing a file the app would never fetch.
      const url = toolUrl("codex", sources.codex, version, target);
      const asset = assets.find((item) => item?.browser_download_url === url);
      const digest = /^sha256:([a-f0-9]{64})$/.exec(asset?.digest || "");
      builds[target] = { sha256: checksumOf(digest?.[1], "codex", target) };
    }
    return { version, builds };
  },
};

/** The publisher's current release of `name`. */
async function currentRelease(
  name,
  { fetch = globalThis.fetch, channels = CHANNELS, sources = SOURCES } = {},
) {
  const ask = async (url) => {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok)
      throw new Error(`${new URL(url).host} answered ${response.status}.`);
    return response;
  };
  return CURRENT[name](
    {
      text: (url) => ask(url).then((r) => r.text()),
      json: (url) => ask(url).then((r) => r.json()),
    },
    { channels, sources },
  );
}

async function main(args) {
  const check = args.includes("--check");
  const asked = args.filter((arg) => !arg.startsWith("-"));
  const unknown = asked.filter((name) => !CURRENT[name]);
  if (unknown.length) throw new Error(`Unknown tool: ${unknown.join(", ")}`);
  const names = asked.length ? asked : Object.keys(CURRENT);
  const pins = JSON.parse(fs.readFileSync(PINS_FILE, "utf8"));
  let changed = false;
  for (const name of names) {
    const release = await currentRelease(name);
    const from = pins[name]?.version;
    if (from === release.version) {
      console.log(`${LABELS[name]} ${from} is current.`);
      continue;
    }
    if (check) {
      // Shown on the workflow run when this runs in GitHub Actions.
      const note = `${LABELS[name]} ${release.version} is out; the app downloads ${from}. Run scripts/pin-local-tools.js to move to it.`;
      console.log(process.env.GITHUB_ACTIONS ? `::warning::${note}` : note);
      continue;
    }
    pins[name] = release;
    changed = true;
    console.log(`${LABELS[name]} ${from || "(none)"} -> ${release.version}`);
  }
  if (changed)
    fs.writeFileSync(PINS_FILE, `${JSON.stringify(pins, null, 2)}\n`);
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = { CHANNELS, PINS_FILE, currentRelease };
