import { NextRequest } from "next/server";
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
  const headers = new Headers();
  if (req.method !== "GET") {
    if (req.headers.get("origin") !== origin)
      return new Response(null, { status: 403 });
    if (req.headers.get("content-type")?.split(";")[0] !== "application/json")
      return new Response(null, { status: 415 });
    headers.set("origin", origin);
    headers.set("content-type", "application/json");
  }
  const sid = req.cookies.get("sid")?.value;
  if (sid && /^[\w-]{43}$/.test(sid)) headers.set("cookie", "sid=" + sid);
  const url = new URL(
    "/api/" + path,
    process.env.API_ORIGIN || "http://127.0.0.1:4000",
  );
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
      if (value.startsWith("sid=")) out.append("set-cookie", value);
    return new Response(upstream.body, {
      status: upstream.status,
      headers: out,
    });
  } catch {
    return new Response(null, { status: 502 });
  }
}
export { proxy as GET, proxy as POST, proxy as DELETE, proxy as PATCH };
