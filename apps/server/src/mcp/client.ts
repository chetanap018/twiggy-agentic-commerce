import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { z } from "zod";
import { domainError } from "../../../../packages/contracts/index.js";
import { type input, output } from "./contracts.js";
export async function connect(
  token: string,
  endpoint = process.env.MCP_ENDPOINT ?? "http://127.0.0.1:4000/mcp",
  mode: "legacy" | "auto" = "legacy",
) {
  const url = new URL(endpoint);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.protocol !== "https:" &&
      !(
        url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      ))
  )
    throw Error("MCP requires HTTPS outside loopback");
  const timeout = z.coerce
    .number()
    .int()
    .positive()
    .max(60000)
    .parse(process.env.MCP_TIMEOUT_MS ?? 10000);
  const client = new Client(
    { name: "twiggy-client", version: "1.0.0" },
    { versionNegotiation: { mode } },
  );
  const transport = new StreamableHTTPClientTransport(url, {
    requestInit: {
      headers: { Authorization: "Bearer " + token },
      redirect: "error",
    },
  });
  const close = () => client.close();
  try {
    const start = Date.now();
    await client.connect(transport, { timeout });
    const connected = Date.now();
    const { tools } = await client.listTools({}, { timeout });
    return {
      connect_ms: connected - start,
      discovery_ms: Date.now() - connected,
      version: client.getNegotiatedProtocolVersion(),
      tools,
      close,
      raw: (name: string, args: Record<string, unknown>) =>
        client.callTool({ name, arguments: args }, { timeout }),
      async call<K extends keyof typeof input>(
        name: K,
        args: z.input<(typeof input)[K]>,
      ) {
        const r = await client.callTool({ name, arguments: args }, { timeout });
        if (r.isError) {
          const first = r.content[0];
          if (first?.type === "text" && first.text.startsWith("{")) {
            const err = domainError.safeParse(JSON.parse(first.text));
            if (err.success)
              throw Object.assign(Error(err.data.code), err.data);
          }
          throw Error("MCP_TOOL_ERROR");
        }
        return output[name].parse(r.structuredContent) as z.output<
          (typeof output)[K]
        >;
      },
    };
  } catch (e) {
    await close();
    throw e;
  }
}
