import handler from "vinext/server/fetch-handler";

type WorkerEnv = { CRON_SECRET?: string } & Record<string, unknown>;
type WorkerExecutionContext = { waitUntil(promise: Promise<unknown>): void; passThroughOnException(): void };
type ScheduledControllerLike = { cron: string; scheduledTime: number };

export default {
  fetch(request: Request, env: WorkerEnv, ctx: WorkerExecutionContext) {
    const url = new URL(request.url);
    if (["agrobrokeria.online", "www.agrobrokeria.online", "www.agrobrokeria.com.ar"].includes(url.hostname)) {
      url.hostname = "agrobrokeria.com.ar";
      return Response.redirect(url.toString(), 308);
    }
    return handler.fetch(request, env as never, ctx as never);
  },
  async scheduled(controller: ScheduledControllerLike, env: WorkerEnv, ctx: WorkerExecutionContext) {
    const routes: Record<string, string> = {
      "30 12 * * 1-5": "/api/cron/verificaciones",
    };
    const path = routes[controller.cron];
    if (!path) throw new Error(`Unsupported cron trigger: ${controller.cron}`);
    if (!env.CRON_SECRET) throw new Error("CRON_SECRET is not configured");
    const request = new Request(`https://internal.invalid${path}`, {
      headers: { authorization: `Bearer ${env.CRON_SECRET}` },
    });
    const response = await handler.fetch(request, env as never, ctx as never);
    if (!response.ok) throw new Error(`Scheduled route ${path} failed with HTTP ${response.status}`);
  },
};
