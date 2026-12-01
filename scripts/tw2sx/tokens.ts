/**
 * A reverse index of the StyleX design tokens: from a CSS value to the token
 * that spells it (`16px` -> `space.s16`), read from every `*.stylex.ts` const
 * file under `ui/`, so the converter only proposes names that already exist.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FRONTEND } from "./tailwind";

export type TokenRef = { group: string; key: string; file: string };

/** Which token groups a property draws from, most specific first. */
const GROUPS_BY_PROP: [RegExp, string[]][] = [
  [
    /^(padding|margin|gap|rowGap|columnGap|inset|top|right|bottom|left|scrollMargin|scrollPadding|translate)/,
    ["space", "geometry"],
  ],
  [
    /^(min|max)?(Height|Width|height|width|blockSize|inlineSize|flexBasis)$/,
    ["controlHeight", "space", "geometry"],
  ],
  [/[rR]adius$/, ["radius"]],
  [/^(border\w*Width|outlineWidth|borderWidth)$/, ["stroke", "geometry"]],
  [/^fontSize$/, ["text"]],
  [/^lineHeight$/, ["leading"]],
  [/^fontWeight$/, ["weight"]],
  [/^letterSpacing$/, ["tracking"]],
  [/^fontFamily$/, ["font"]],
  [/^opacity$/, ["opacity"]],
  [/^zIndex$/, ["layer"]],
  [/([cC]olor|^fill|^stroke|^background)$/, ["color", "tint"]],
  [/^(backdropFilter|WebkitBackdropFilter)$/, ["blur"]],
  [/^(boxShadow|filter|dropShadow)$/, ["shadow"]],
  [/^(transition|animation)(Duration|TimingFunction|Delay)$/, ["motion"]],
  [/^(backdropFilter|filter)$/, ["blur"]],
  [/^(outline|outlineOffset)$/, ["focus"]],
];

export function normalizeValue(v: string): string {
  return v
    .replace(/\s+/g, " ")
    .replace(/\s*,\s*/g, ", ")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .trim()
    .toLowerCase();
}

export type TokenIndex = {
  lookup(prop: string, value: string): TokenRef | null;
  files: Map<string, string>; // group -> import path stem
};

export function loadTokens(): TokenIndex {
  const uiDir = FRONTEND;
  const byValue = new Map<string, TokenRef[]>();
  const files = new Map<string, string>();
  const files_ = (readdirSync(uiDir, { recursive: true }) as string[]).filter(
    (f) => f.endsWith(".stylex.ts") && !f.includes("node_modules"),
  );
  for (const file of files_) {
    const src = readFileSync(join(uiDir, file), "utf8").replace(
      /\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
      "",
    );
    for (const m of src.matchAll(
      /export const (\w+) = stylex\.defineConsts\(\{([\s\S]*?)\n\}\);/g,
    )) {
      const group = m[1]!;
      files.set(group, file.replace(/\.ts$/, ""));
      for (const e of m[2]!.matchAll(
        /(?:^|[\s,{])["']?(\w+)["']?\s*:\s*(["'])((?:\\.|(?!\2)[^\\])*)\2/g,
      )) {
        const ref = { group, key: e[1]!, file };
        const key = normalizeValue(e[3]!);
        const list = byValue.get(key) ?? [];
        list.push(ref);
        byValue.set(key, list);
      }
    }
  }
  return {
    files,
    lookup(prop, value) {
      const refs = byValue.get(normalizeValue(value));
      if (!refs?.length) return null;
      const groups = GROUPS_BY_PROP.find(([re]) => re.test(prop))?.[1] ?? [];
      for (const g of groups) {
        const hit = refs.find((r) => r.group === g);
        if (hit) return hit;
      }
      // A value only one group spells is unambiguous enough to propose.
      const distinct = new Set(refs.map((r) => r.group));
      return distinct.size === 1 && !/^(media|corner)$/.test(refs[0]!.group)
        ? refs[0]!
        : null;
    },
  };
}
