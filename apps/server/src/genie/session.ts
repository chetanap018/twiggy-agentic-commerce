import { connect } from "../mcp/client.js";
import { type input, type output } from "../mcp/contracts.js";
import { withGenieToken } from "../../../../packages/db/auth.js";
import { commerceCode } from "../../../../packages/contracts/index.js";
import { z } from "zod";
import type { Emit } from "./state.js";
export type Client = Awaited<ReturnType<typeof connect>>;
export type Call = <K extends keyof typeof input>(
  name: K,
  args: z.input<(typeof input)[K]>,
) => Promise<z.output<(typeof output)[K]>>;
export function session<T>(owner: string, run: (client: Client) => Promise<T>) {
  return withGenieToken(owner, async (token) => {
    const client = await connect(token);
    try {
      return await run(client);
    } finally {
      await client.close();
    }
  });
}
export class SafeError extends Error {}
export const safe = (e: unknown) =>
  e instanceof SafeError
    ? e.message
    : (commerceCode.safeParse(e instanceof Error ? e.message : "").data ??
      "Service unavailable. Check your cart and orders before trying again.");
export function instrument(
  client: Client,
  signal: AbortSignal,
  emit: Emit,
  traces: object[],
  limit: number,
): Call {
  let count = 0;
  return async (name, args) => {
    signal.throwIfAborted();
    if (++count > limit)
      throw new SafeError(
        "Tool limit reached. Check your cart before continuing.",
      );
    const start = Date.now();
    // Only retain structured, non-secret fields. Free-text menu queries may contain private text.
    const info = {
      name,
      input: Object.fromEntries(
        Object.entries(args).filter(
          ([key]) =>
            ![
              "confirmation_id",
              "q",
              "dish_name",
              "restaurant_name",
              "cuisine",
            ].includes(key),
        ),
      ),
    };
    emit("start", info);
    try {
      const result = await client.call(name, args);
      const trace = {
        ...info,
        ok: true,
        ms: Date.now() - start,
        summary:
          "total" in result
            ? name === "search_restaurants" || name === "get_menu"
              ? result.total + " matches"
              : "₹" + result.total
            : "History checked",
      };
      traces.push(trace);
      emit("trace", trace);
      return result;
    } catch (e) {
      const trace = {
        ...info,
        ok: false,
        ms: Date.now() - start,
        summary: safe(e),
      };
      traces.push(trace);
      emit("trace", trace);
      throw e;
    }
  };
}
