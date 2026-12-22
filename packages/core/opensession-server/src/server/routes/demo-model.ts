/** The scripted model a demo account runs on (demo/account/agent.ts). It
 *  exists only on a demo server, and only this machine may call it. */

import { demoDatasetDir } from "../demo/account/dataset";
import type { RouteContext } from "./context";

export async function handleDemoModelRoutes(
  ctx: RouteContext,
): Promise<Response | undefined> {
  if (!ctx.path.startsWith("/api/demo/model/") || !demoDatasetDir())
    return undefined;
  if (!/^(127\.0\.0\.1|localhost|\[::1\])$/.test(ctx.url.hostname))
    return undefined;
  const { handleDemoModel } = await import("../demo/account/agent");
  return handleDemoModel(ctx.req, ctx.path);
}
