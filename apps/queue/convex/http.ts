import { httpRouter } from "convex/server";
import { env, httpAction } from "./_generated/server";
import { internal } from "./_generated/api";

const http = httpRouter();
http.route({
  pathPrefix: "/worker/",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const secret = env.WORKER_SECRET;
    if (
      env.DAYTONA_API_KEY ||
      !secret ||
      secret.length < 32 ||
      req.headers.get("Authorization") !== `Bearer ${secret}`
    )
      return new Response(null, { status: 401 });
    const path = new URL(req.url).pathname;
    const queue = internal.queue;
    switch (path) {
      case "/worker/claim":
        return Response.json(
          await ctx.runMutation(queue.claim, await req.json()),
        );
      case "/worker/fail":
        return Response.json(
          await ctx.runMutation(queue.fail, await req.json()),
        );
      case "/worker/lyrics":
        return Response.json(
          await ctx.runMutation(queue.finish, await req.json()),
        );
      case "/worker/audio": {
        const ticket = JSON.parse(req.headers.get("X-Ticket") ?? "null");
        return Response.json(
          await ctx.runMutation(queue.finish, {
            ...ticket,
            mp3: await req.arrayBuffer(),
          }),
        );
      }
      default:
        return new Response(null, { status: 404 });
    }
  }),
});
export default http;
