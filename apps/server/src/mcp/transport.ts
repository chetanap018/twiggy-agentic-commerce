import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { authenticateBearer } from "../../../../packages/db/auth.js";
import { build } from "./tools.js";

export function mcp(web: string) {
  const router = Router();
  const origins = (process.env.MCP_ORIGINS ?? web).split(",");
  for (const o of origins)
    if (
      !/^https?:/.test(o) ||
      new URL(o).origin !== o ||
      (process.env.NODE_ENV === "production" && !o.startsWith("https://"))
    )
      throw Error("Invalid MCP origin");
  const hosts = (process.env.MCP_HOSTS ?? "localhost,127.0.0.1,[::1]").split(
    ",",
  );
  const maxRequestBodySize = z.coerce
    .number()
    .int()
    .min(1024)
    .max(1048576)
    .parse(process.env.MCP_BYTES ?? 32768);
  router.use(
    rateLimit({
      windowMs: 60000,
      limit: z.coerce
        .number()
        .int()
        .positive()
        .parse(process.env.MCP_RATE ?? 300),
    }),
  );
  router.use(async (req, res) => {
    const host = req.headers.host?.toLowerCase().replace(/:\d+$/, "");
    const origin = req.headers.origin;
    if (
      !host ||
      !hosts.includes(host) ||
      (origin !== undefined && !origins.includes(origin))
    )
      return res.sendStatus(403);
    if (origin)
      res.vary("Origin").set({
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Headers":
          "Authorization, Content-Type, MCP-Protocol-Version, MCP-Method, MCP-Name, MCP-Session-Id, Last-Event-ID",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
      });
    if (req.method === "OPTIONS") return res.sendStatus(204);
    const user = await authenticateBearer(req.headers.authorization);
    if (!user)
      return res
        .set("WWW-Authenticate", 'Bearer realm="twiggy"')
        .sendStatus(401);
    if (req.method !== "POST")
      return res.set("Allow", "POST, OPTIONS").sendStatus(405);
    if (!req.is("application/json")) return res.sendStatus(415);
    const handler = createMcpHandler(() => build(user, res.locals.id), {
      legacy: "stateless",
      maxRequestBodySize,
    });
    try {
      await toNodeHandler(handler, { maxRequestBodySize })(req, res);
    } finally {
      await handler.close();
    }
  });
  return router;
}
