import { NextRequest } from "next/server";
export const runtime = "nodejs";
export const maxDuration = 180;
const allowed: Record<string, RegExp> = {
  GET: /^(profile|cart|orders|auth\/mcp-tokens|genie(?:\/(?:track\/)?[\da-f-]{36})?)$/,
  POST: /^(auth\/(?:login|register|logout|mcp-tokens)|genie(?:\/[\da-f-]{36})?)$/,
  PATCH: /^profile$/,
  DELETE: /^auth\/mcp-tokens\/[\da-f-]{36}$/,
};
async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname.slice(5);
  if (!allowed[req.method]?.test(path))
    return new Response(null, { status: 404 });
  const origin = process.env.WEB_ORIGIN || "http://localhost:3000";
  const upstreamOrigin = process.env.API_ORIGIN || "http://127.0.0.1:4000";
  if (
    process.env.NODE_ENV === "production" &&
    [origin, upstreamOrigin].some(
      (value) =>
        !URL.canParse(value) ||
        new URL(value).origin !== value ||
        (!value.startsWith("https://") &&
          !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(value)),
    )
  )
    return new Response(null, { status: 503 });
  const headers = new Headers();
  if (process.env.VERCEL === "1") {
    const secret = process.env.PROXY_SECRET;
    if (
      !secret ||
      secret.length < 32 ||
      !origin.startsWith("https://") ||
      !upstreamOrigin.startsWith("https://") ||
      origin === upstreamOrigin
    )
      return new Response(null, { status: 503 });
    if (
      req.headers.get("host") !== new URL(origin).host ||
      (req.headers.has("origin") && req.headers.get("origin") !== origin)
    )
      return new Response(null, { status: 403 });
    headers.set("x-twiggy-secret", secret);
    headers.set("x-twiggy-ip", req.headers.get("x-vercel-forwarded-for") ?? "");
  }
  if (req.method !== "GET") {
    const caller = req.headers.get("origin");
    const localDevRequest =
      process.env.NODE_ENV === "development" &&
      caller !== null &&
      caller === `http://${req.headers.get("host")}` &&
      process.env.DEV_WEB_ORIGINS?.split(",").includes(caller);
    if (caller !== origin && !localDevRequest)
      return new Response(null, { status: 403 });
    if (req.headers.get("content-type")?.split(";")[0] !== "application/json")
      return new Response(null, { status: 415 });
    headers.set("origin", origin);
    headers.set("content-type", "application/json");
  }
  const sid = req.cookies.get("sid")?.value;
  if (sid && /^[\w-]{43}$/.test(sid)) headers.set("cookie", "sid=" + sid);
  const url = new URL("/api/" + path, upstreamOrigin);
  url.search = req.nextUrl.search;
  const init: RequestInit & { duplex: "half" } = {
    method: req.method,
    headers,
    body: req.body,
    duplex: "half",
    redirect: "error",
    cache: "no-store",
    signal: req.signal,
  };
  try {
    const upstream = await fetch(url, init);
    const out = new Headers({
      "cache-control": "no-store",
      "content-type":
        upstream.headers.get("content-type") ?? "application/json",
      "X-Accel-Buffering": "no",
    });
    for (const value of upstream.headers.getSetCookie())
      if (value.startsWith("sid=") && !/;\s*domain=/i.test(value))
        out.append("set-cookie", value);
    return new Response(upstream.body, {
      status: upstream.status,
      headers: out,
    });
  } catch {
    return new Response(null, { status: 502 });
  }
}
export { proxy as GET, proxy as POST, proxy as DELETE, proxy as PATCH };
