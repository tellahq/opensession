import { useEffect, useState } from "react";
import { z } from "zod";
import { fetchTranscript } from "../../lib/api/sessions";
import type { TranscriptEntry } from "../../lib/types";
import {
  canonicalToolName,
  mcpToolDisplayName,
  parseMcpTool,
  toolDisplayName,
  toolFamily,
  toolFilePath,
  toolInputString,
  unwrapMcpDispatcher,
} from "@tellahq/opensession-protocol/tool-presentation";

/** How often a working thread's card re-reads its latest step. */
const POLL_MS = 5_000;

/**
 * What a working thread is doing right now, in one line: its latest tool
 * call ("Editing checkout.ts") or, between calls, the start of what it last
 * wrote. Null while the thread is not working or before the first read.
 * Reads the thread's last few transcript entries, only while it works and
 * the page is visible.
 */
export function useThreadActivity(
  threadId: string,
  working: boolean,
): string | null {
  const [activity, setActivity] = useState<{ id: string; text: string }>();
  useEffect(() => {
    if (!working) return;
    let live = true;
    const read = () => {
      if (document.visibilityState !== "visible") return;
      void fetchTranscript(threadId, 8)
        .then((entries) => {
          const text = latestStep(entries);
          if (live && text) setActivity({ id: threadId, text });
        })
        .catch(() => {});
    };
    read();
    const timer = window.setInterval(read, POLL_MS);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [threadId, working]);
  return working && activity?.id === threadId ? activity.text : null;
}

export function latestStep(entries: TranscriptEntry[]): string | null {
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i]!;
    if (entry.type === "tool_use" && entry.toolName)
      return stepLabel(entry.toolName, entry.toolInput);
    if (entry.type === "assistant" && entry.content.trim()) {
      const line = entry.content
        .trim()
        .split("\n")[0]!
        .replace(/[#*`_]/g, "");
      return line.length > 120 ? `${line.slice(0, 119)}…` : line;
    }
  }
  return null;
}

/**
 * A tool call as a person would say it ("Reading upload.ts", "Searching the
 * code", "Run with credential"), never its raw input: a card is read at a
 * glance, and a command line or a "key: value" dump of an MCP call's
 * arguments says nothing there.
 */
export function stepLabel(
  rawName: string,
  rawInput: TranscriptEntry["toolInput"],
): string {
  const call = unwrapMcpDispatcher(rawName, rawInput);
  const parsed = toolArgsSchema.safeParse(call.input);
  const input = parsed.success ? parsed.data : {};
  const mcp = parseMcpTool(call.toolName);
  if (mcp) return mcpToolDisplayName(mcp.tool);
  const file = baseName(toolFilePath(input) || "");
  switch (canonicalToolName(call.toolName)) {
    case "Read":
      return file ? `Reading ${file}` : "Reading files";
    case "Edit":
    case "Write":
    case "FileChange":
      return file ? `Editing ${file}` : "Editing files";
    case "Bash":
      return toolInputString(input, "description") || "Running a command";
    case "BashOutput":
    case "KillShell":
      return "Checking a command";
    case "Codemode":
      return "Running a script";
    case "WebSearch":
      return "Searching the web";
    case "WebFetch": {
      const host = hostOf(toolInputString(input, "url"));
      return host ? `Reading ${host}` : "Reading the web";
    }
    case "Skill":
      return "Loading a skill";
  }
  switch (toolFamily(call.toolName)) {
    case "find":
      return "Searching the code";
    case "agent":
      return "Starting a helper";
    case "checklist":
      return "Updating the plan";
    default:
      return toolDisplayName(call.toolName);
  }
}

/** A call's arguments; anything but an object reads as none. */
const toolArgsSchema = z.record(z.string(), z.json());

const baseName = (path: string) => path.split(/[\\/]/).pop() ?? "";

function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return "";
  }
}
