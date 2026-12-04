/**
 * Who the session header's facepile is about.
 *
 * The `presence` frame carries one name per SOCKET, including every socket of
 * your own — so the raw list is not a list of people, and it is not a list of
 * OTHER people either. Both corrections happen here:
 *
 * - Your own faces come out. You know you're here; a face that is always
 *   present on every session you open is the one thing a presence pile must
 *   never show, because it reads as somebody standing behind you rather than
 *   as multiplayer. (The native app has always filtered its own name out.)
 * - Everyone else is counted per person, so a teammate with a laptop and a
 *   phone on the same session is one face, not two.
 *
 * Names arrive as the picker's first-name form ("Kent"), but a client can hold
 * the full display name ("Kent de Bruin") — compare on the person key, or you
 * filter nobody and every session shows your own face again.
 */

import type { CSSProperties } from "react";
import { personKey } from "./review-queue";

/** Presence viewers minus your own devices. */
export function otherViewers(viewers: string[], me?: string | null): string[] {
  const mine = personKey(me || "");
  if (!mine) return [...viewers];
  return viewers.filter((v) => personKey(v) !== mine);
}

/** One entry per person, in first-seen order, with how many devices they have. */
export function dedupeViewers(
  viewers: string[],
): Array<{ name: string; count: number }> {
  const counts = new Map<string, number>();
  for (const v of viewers) counts.set(v, (counts.get(v) || 0) + 1);
  return Array.from(counts, ([name, count]) => ({ name, count }));
}

/** Match Feed's pile: reading order is also front-to-back, and every squircle
 * cuts a full ring in the surface beneath it. */
export function facepileAvatarStyle(
  index: number,
  count: number,
  ring: string,
) {
  return {
    zIndex: count - index,
    boxShadow: `var(--avatar-edge), 0 0 0 2px ${ring}`,
  };
}

/**
 * A face in a pile that sits on a surface with no one colour (the session
 * header: the window chrome, its material, a hover wash, an open menu's lit
 * plate). A ring in a fixed colour shows there as a dark outline, so each
 * face after the first is cut instead: the face before it, grown by `gap`,
 * is masked out of its left edge and whatever is behind shows through.
 *
 * The cut is that face's corner radius plus the gap (avatarFace.radius:
 * 32% of the side, times the theme's roundness), drawn as two rects and two
 * circles subtracted from the whole face.
 */
export function facepileCutStyle(
  index: number,
  size: number,
  overlap: number,
  gap = 2,
): CSSProperties {
  if (index === 0) return {};
  // The cut's corner radius, and where its corners' centres sit.
  const r = `calc(${0.32 * size}px * var(--rp, 1) + ${gap}px)`;
  const x = `calc(${overlap + gap}px - ${r})`;
  const top = `calc(${r} - ${gap}px)`;
  const bottom = `calc(${size + gap}px - ${r})`;
  const fill = "linear-gradient(#000 0 0)";
  const disc = (y: string) =>
    `radial-gradient(circle at ${x} ${y}, #000 calc(${r} - 0.5px), transparent calc(${r} + 0.5px)) no-repeat`;
  return {
    mask: [
      fill,
      `${fill} 0 0 / max(0px, ${x}) 100% no-repeat`,
      `${fill} ${x} ${top} / ${r} max(0px, calc(${size + 2 * gap}px - 2 * ${r})) no-repeat`,
      disc(top),
      disc(bottom),
    ].join(", "),
    maskComposite: "subtract, add, add, add, add",
  };
}

/**
 * The header pile's people: everyone here now (`viewers`, already without
 * your own devices), then the workspace's people who are not, each once and
 * never you. `members` is the creator and collaborators of a shared
 * workspace, empty for one nobody was added to.
 */
export function workspacePeople(
  viewers: string[],
  members: string[],
  me?: string | null,
): Array<{ name: string; here: boolean }> {
  const seen = new Set<string>();
  const mine = personKey(me || "");
  if (mine) seen.add(mine);
  const people: Array<{ name: string; here: boolean }> = [];
  for (const { name } of dedupeViewers(viewers)) {
    const key = personKey(name);
    if (key && seen.has(key)) continue;
    if (key) seen.add(key);
    people.push({ name, here: true });
  }
  for (const name of members) {
    const key = personKey(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    people.push({ name, here: false });
  }
  return people;
}
