import { genie } from "./genie/routes.js";
import { mcp } from "./mcp/transport.js";
import { commerce } from "./commerce/routes.js";
import { Failure } from "./commerce/policies.js";
import express, { type Response, type ErrorRequestHandler } from "express";
import { randomUUID } from "node:crypto";
import { limiter } from "./limits.js";
import cookies from "cookie-parser";
import { z } from "zod";
import {
  profile,
  credentials,
  patch,
  query,
} from "../../../packages/contracts/index.js";
import {
  issueMcp,
  listMcp,
  revokeMcp,
  createUser,
  loginUser,
  lifetime,
  resolveIdentity,
  authenticateBearer,
  revoke,
  updateProfile,
  type Identity,
} from "../../../packages/db/auth.js";
import { catalogue } from "../../../packages/db/catalogue.js";
import { search } from "./search.js";
const origin = process.env.WEB_ORIGIN ?? "http://localhost:3000";
if (
  !URL.canParse(origin) ||
  new URL(origin).origin !== origin ||
  !/^https?:/.test(origin) ||
  (process.env.NODE_ENV === "production" && !origin.startsWith("https://"))
) {
  throw Error("Set WEB_ORIGIN to an exact origin, using HTTPS in production.");
}
const cookie = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict",
  path: "/",
} as const;
function fail(res: Response, status: number, code: string) {
  res.status(status).json({ error: { code, request_id: res.locals.id } });
}
export const app = express();
export default app;
if (process.env.VERCEL === "1") {
  const api = new URL(process.env.API_ORIGIN ?? "");
  if (
    process.env.NODE_ENV !== "production" ||
    api.protocol !== "https:" ||
    api.origin !== process.env.API_ORIGIN ||
    api.origin === origin ||
    process.env.MCP_ENDPOINT !== api.origin + "/mcp" ||
    process.env.MCP_HOSTS !== api.hostname ||
    (process.env.PROXY_SECRET?.length ?? 0) < 32
  )
    throw Error("Invalid production origins or proxy configuration");
  app.use((req, res, next) => {
    if (req.headers.host !== api.host) return res.sendStatus(403);
    next();
  });
}
app.disable("x-powered-by");
app.use((req, res, next) => {
  const id = randomUUID();
  res.locals.id = id;
  res.set({ "X-Request-ID": id, "Cache-Control": "no-store" });
  // Allowlist log fields so raw paths, headers, payloads and errors never reach logs.
  res.on("finish", () =>
    console.info(
      JSON.stringify({ id, status: res.statusCode, method: req.method }),
    ),
  );
  next();
});
app.all("/mcp", mcp(origin));
app.use((req, res, next) => {
  if (
    !req.headers.origin &&
    req.headers["sec-fetch-site"] === "cross-site" &&
    !["GET", "HEAD"].includes(req.method)
  )
    return fail(res, 403, "ORIGIN_DENIED");
  if (req.headers.origin) {
    if (req.headers.origin !== origin) return fail(res, 403, "ORIGIN_DENIED");
    res.vary("Origin").set({
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE",
    });
  }
  if (req.method === "OPTIONS") {
    res.sendStatus(204);
    return;
  }
  if (
    !["GET", "HEAD"].includes(req.method) &&
    !req.is("application/json") &&
    !(
      req.path === "/api/auth/logout" &&
      (req.headers.origin === origin ||
        (!req.headers.origin && !req.headers["sec-fetch-site"]))
    )
  )
    return fail(res, 415, "JSON_REQUIRED");
  next();
});
app.get("/api/health", (_, res) => res.json({ ok: true }));
app.use(
  limiter("api", {
    windowMs: 60000,
    limit: z.coerce
      .number()
      .int()
      .positive()
      .parse(process.env.RATE_LIMIT ?? 300),
    handler: (_, res) => fail(res, 429, "RATE_LIMIT"),
  }),
);
app.use(express.json({ limit: "16kb" }), cookies());
if (process.env.NODE_ENV === "production") {
  app.post("/api/eval/token", limiter("eval", { windowMs: 60000, limit: 60 }));
  app.post(
    ["/api/auth/login", "/api/auth/register"],
    limiter("auth", { windowMs: 60000, limit: 30 }),
  );
}
app.post("/api/eval/token", async (req, res) => {
  res.json({ token: await createUser(profile.parse(req.body)) });
});
for (const operation of ["login", "register"]) {
  app.post("/api/auth/" + operation, async (req, res) => {
    const register = operation === "register";
    const raw = register
      ? await registerAccount(req.body)
      : await loginUser(credentials.parse(req.body));
    if (!raw)
      return register
        ? fail(res, 409, "EMAIL_TAKEN")
        : fail(res, 401, "INVALID_LOGIN");
    res
      .cookie("sid", raw, { ...cookie, maxAge: lifetime })
      .status(register ? 201 : 200)
      .json({ ok: true });
  });
}
function registerAccount(body: unknown) {
  const { email, password, ...p } = credentials
    .extend(profile.shape)
    .parse(body);
  return createUser(p, { email, password });
}
declare global {
  // Express declares its extension point in a global namespace.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Locals {
      identity?: Identity;
    }
  }
}
app.use(async (req, res, next) => {
  const header = req.headers.authorization;
  const session: unknown = req.cookies.sid;
  if (header !== undefined || session !== undefined) {
    const user =
      header !== undefined
        ? await authenticateBearer(header)
        : typeof session === "string" &&
          (await resolveIdentity(session, false));
    if (!user) return fail(res, 401, "INVALID_TOKEN");
    res.locals.identity = user;
  }
  next();
});
const tokenPath = "/api/auth/mcp-tokens";
app.use(tokenPath, (req, res, next) => {
  if (!res.locals.identity || req.headers.authorization !== undefined)
    return fail(res, 401, "AUTH_REQUIRED");
  if (
    req.headers.origin !== origin &&
    (req.method !== "GET" || req.headers.origin !== undefined)
  )
    return fail(res, 403, "ORIGIN_DENIED");
  if (req.method !== "GET") z.strictObject({}).parse(req.query);
  z.strictObject({}).optional().parse(req.body);
  next();
});
app.post(
  tokenPath,
  limiter("issue", {
    windowMs: 3600000,
    limit: 10,
    keyGenerator: (_, res) => z.uuid().parse(res.locals.identity?.user_id),
  }),
  async (_, res) =>
    res.json({
      token: await issueMcp(z.uuid().parse(res.locals.identity?.user_id)),
    }),
);
app.get(tokenPath, async (req, res) => {
  const { page } = z
    .strictObject({
      page: z
        .string()
        .regex(/^[1-9]\d{0,5}$/)
        .transform(Number)
        .default(1),
    })
    .parse(req.query);
  res.json(await listMcp(z.uuid().parse(res.locals.identity?.user_id), page));
});
app.delete(tokenPath + "/:id", async (req, res) =>
  res.sendStatus(
    (await revokeMcp(
      z.uuid().parse(res.locals.identity?.user_id),
      z.uuid().parse(req.params.id),
    ))
      ? 204
      : 404,
  ),
);
app.post("/api/auth/logout", async (req, res) => {
  if (!res.locals.identity || req.headers.authorization)
    return fail(res, 401, "AUTH_REQUIRED");
  await revoke(req.cookies.sid);
  res.clearCookie("sid", cookie).sendStatus(204);
});
app.get(["/api/auth/me", "/api/profile"], (req, res) => {
  z.strictObject({}).parse(req.query);
  if (!res.locals.identity) return fail(res, 401, "AUTH_REQUIRED");
  res.json(res.locals.identity);
});
app.patch("/api/profile", async (req, res) => {
  // MCP credentials cannot change saved restrictions.
  if (!res.locals.identity || req.headers.authorization)
    return fail(res, 401, "AUTH_REQUIRED");
  res.json(
    await updateProfile(res.locals.identity.user_id, patch.parse(req.body)),
  );
});
for (const path of [
  "restaurants",
  "restaurants/:rid",
  "restaurants/:rid/menu",
  "dishes/:did",
  "search",
]) {
  app.get("/api/" + path, async (req, res) => {
    const rid = z
        .string()
        .regex(/^R[0-9]{3}$/)
        .optional()
        .parse(req.params.rid),
      did = z
        .string()
        .regex(/^D[0-9]{4}$/)
        .optional()
        .parse(req.params.did);
    const q = query.parse(req.query);
    const rows = await catalogue();
    if (rid && !rows.some((row) => row.restaurant.id === rid))
      return fail(res, 404, "RESTAURANT_NOT_FOUND");
    const detail = path.endsWith(":rid") || !!did;
    const result = search(
      rows,
      detail ? { ...q, page: 1 } : q,
      res.locals.identity,
      rid,
      did,
      path === "restaurants" || path.endsWith(":rid"),
    );
    if (detail && !result.total)
      return fail(res, 404, did ? "DISH_NOT_FOUND" : "RESTAURANT_NOT_FOUND");
    res.json(detail ? result.items[0] : result);
  });
}
app.use("/api/genie", genie(origin));
app.use("/api", commerce(origin));
app.use((_, res) => fail(res, 404, "NOT_FOUND"));
const errors: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof Failure) {
    res.status(err.status).json({
      error: {
        code: err.code,
        details: err.details,
        request_id: res.locals.id,
      },
    });
    return;
  }
  if (err instanceof z.ZodError || err.status === 400)
    return fail(res, 400, "INVALID_INPUT");
  if (err.status === 415) return fail(res, 415, "JSON_REQUIRED");
  if (err.status === 413) return fail(res, 413, "TOO_LARGE");
  fail(res, 500, "INTERNAL_ERROR");
};
app.use(errors);
