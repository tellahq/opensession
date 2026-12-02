/**
 * ChartMogul routes: the ChartMogul page in Library (src/server/chartmogul.ts).
 *
 *   GET  /api/chartmogul/status      connected, and the account's name
 *   GET  /api/chartmogul/summary     the page's numbers
 *                                    (?from=YYYY-MM-DD&to=YYYY-MM-DD&interval=day|week|month|quarter)
 *   POST /api/chartmogul/connect     check a pasted key, then keep it
 *   POST /api/chartmogul/disconnect  forget the key
 *
 * The key is the instance's, kept in the env file like every integration
 * secret, and never returned in any form. The global web-auth gate is the
 * authorization, as for Settings → Setup: any signed-in teammate can connect
 * it, which is the point (everyone in the company sees the same page).
 */

import { audit } from "../audit";
import {
  CHARTMOGUL_KEY_ENV,
  ChartMogulError,
  chartmogulApiKey,
  getChartMogulSummary,
  defaultChartMogulView,
  parseChartMogulView,
  resetChartMogulCaches,
  verifyChartMogulKey,
} from "../chartmogul";
import type { RouteContext } from "./context";

function errorResponse(error: unknown): Response {
  if (error instanceof ChartMogulError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  console.error(`[chartmogul] ${String(error)}`);
  return Response.json(
    { error: "Could not load ChartMogul." },
    { status: 500 },
  );
}

export async function handleChartMogulRoutes(
  ctx: RouteContext,
): Promise<Response | undefined> {
  const { req, url, path } = ctx;
  if (!path.startsWith("/api/chartmogul/")) return undefined;

  if (path === "/api/chartmogul/status" && req.method === "GET") {
    const key = await chartmogulApiKey();
    if (!key) return Response.json({ connected: false });
    try {
      const summary = await getChartMogulSummary(defaultChartMogulView());
      return Response.json({ connected: true, account: summary.account });
    } catch (error) {
      if (error instanceof ChartMogulError && error.status === 401)
        return Response.json({ connected: true, error: error.message });
      return Response.json({ connected: true });
    }
  }

  if (path === "/api/chartmogul/summary" && req.method === "GET") {
    const params = new URLSearchParams(url.searchParams);
    if (!params.get("from") && !params.get("range")) params.set("range", "12m");
    const view = parseChartMogulView(params);
    if ("error" in view)
      return Response.json({ error: view.error }, { status: 400 });
    try {
      return Response.json(
        await getChartMogulSummary(view, {
          force: url.searchParams.get("refresh") === "1",
        }),
      );
    } catch (error) {
      return errorResponse(error);
    }
  }

  if (ctx.authUser?.automation)
    return Response.json(
      { error: "Automations cannot change the ChartMogul key" },
      { status: 403 },
    );

  if (path === "/api/chartmogul/connect" && req.method === "POST") {
    const body = (await req.json().catch(() => null)) as {
      apiKey?: unknown;
    } | null;
    const apiKey = typeof body?.apiKey === "string" ? body.apiKey.trim() : "";
    if (!apiKey || apiKey.length > 512 || /\s/.test(apiKey))
      return Response.json({ error: "Paste an API key" }, { status: 400 });
    let account: { name: string; currency: string };
    try {
      account = await verifyChartMogulKey(apiKey);
    } catch (error) {
      return errorResponse(error);
    }
    const { applyEnvFileEdits, EnvFileWriteError } =
      await import("../env-file-edit");
    const { withConfigMutationLock } = await import("../config-mutation");
    return withConfigMutationLock(async () => {
      try {
        await applyEnvFileEdits({ [CHARTMOGUL_KEY_ENV]: apiKey });
      } catch (error) {
        if (error instanceof EnvFileWriteError)
          return Response.json({ error: error.message }, { status: 500 });
        throw error;
      }
      process.env[CHARTMOGUL_KEY_ENV] = apiKey;
      resetChartMogulCaches();
      audit({
        kind: "chartmogul_connect",
        by: ctx.authUser?.login || null,
        account: account.name,
      });
      return Response.json({ connected: true, account });
    });
  }

  if (path === "/api/chartmogul/disconnect" && req.method === "POST") {
    const { applyEnvFileEdits, EnvFileWriteError } =
      await import("../env-file-edit");
    const { withConfigMutationLock } = await import("../config-mutation");
    return withConfigMutationLock(async () => {
      try {
        await applyEnvFileEdits({ [CHARTMOGUL_KEY_ENV]: "" });
      } catch (error) {
        if (error instanceof EnvFileWriteError)
          return Response.json({ error: error.message }, { status: 500 });
        throw error;
      }
      delete process.env[CHARTMOGUL_KEY_ENV];
      resetChartMogulCaches();
      audit({ kind: "chartmogul_disconnect", by: ctx.authUser?.login || null });
      return Response.json({ connected: false });
    });
  }

  return undefined;
}
