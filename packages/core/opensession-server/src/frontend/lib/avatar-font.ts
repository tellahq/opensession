import fontUrl from "../assets/avatar-initials.woff2";

/** The face UserAvatar sets initials in. */
export const AVATAR_FONT = "Avatar initials";

let started = false;

/**
 * Registers the initials face: M PLUS Rounded 1c ExtraBold, the nearest
 * open face to Apple's SF Rounded, subset to capitals, digits and accented
 * Latin capitals (about 9 KB).
 * The browser fetches it only once an initial is drawn in it, and a
 * character outside the subset falls back to the system face.
 */
export function startAvatarFont(): void {
  if (started || typeof FontFace === "undefined") return;
  started = true;
  document.fonts.add(
    new FontFace(AVATAR_FONT, `url(${fontUrl}) format("woff2")`, {
      weight: "700",
      display: "swap",
    }),
  );
}
