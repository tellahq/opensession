/**
 * Vercel Deployment Protection in front of PR preview deploys.
 *
 * A protected preview answers every request without a Vercel login with a
 * redirect to Vercel's sign-in, which refuses framing, so the Preview tab
 * could only offer an Open link. With a Protection Bypass for Automation
 * secret in `integrations.github.previewBypassSecret`, the embed probe reads
 * the deploy's real CSP through the bypass header, and the browser unlocks the
 * deploy once through an authenticated redirect (`/api/preview-unlock`) that
 * makes Vercel set its bypass cookie on the preview host.
 *
 * The secret is only ever sent to a preview that is same-site with this app
 * (its host sits under this app's parent domain) and that the probe saw
 * answering with Vercel's protection redirect. Same-site is also what lets the
 * cookie ride into the frame on every browser, Safari included.
 */

import { configuredIntegration, configuredServer } from "./config";

export const BYPASS_HEADER = "x-vercel-protection-bypass";

export function previewBypassSecret(): string | null {
  const raw = configuredIntegration("github").previewBypassSecret;
  return typeof raw === "string" && raw.trim() ? raw.trim() : null;
}

/** Vercel's answer to a request without access: a redirect to its sign-in. */
export function isVercelProtectionResponse(res: Response): boolean {
  if (res.status !== 401 && (res.status < 300 || res.status > 399))
    return false;
  const location = res.headers.get("location");
  if (!location) return false;
  try {
    const target = new URL(location);
    return (
      target.hostname === "vercel.com" &&
      (target.pathname.startsWith("/sso-api") ||
        target.pathname.startsWith("/login"))
    );
  } catch {
    return false;
  }
}

/**
 * Whether `url` is an https host under this app's parent domain: for an app
 * at `app.example.test`, `preview.example.test` and `a.b.example.test`
 * qualify. An app served from a bare or single-label host has no such parent.
 */
export function sameSiteAsApp(url: string): boolean {
  let target: URL;
  let app: URL;
  try {
    target = new URL(url);
    app = new URL(configuredServer().publicBaseUrl);
  } catch {
    return false;
  }
  if (target.protocol !== "https:") return false;
  const labels = app.hostname.split(".");
  if (labels.length < 3) return false;
  const parent = labels.slice(1).join(".");
  return target.hostname.endsWith(`.${parent}`);
}

/**
 * Where the unlock redirect sends the browser: a static path on the preview
 * with the secret, asking Vercel for a SameSite=None bypass cookie. Vercel
 * answers with that cookie and a redirect to the same path without the
 * secret.
 */
export function previewUnlockLocation(origin: string, secret: string): string {
  const target = new URL("/favicon.ico", origin);
  target.searchParams.set(BYPASS_HEADER, secret);
  target.searchParams.set("x-vercel-set-bypass-cookie", "samesitenone");
  return target.href;
}
