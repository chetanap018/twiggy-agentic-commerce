import { allergen, normalize } from "../../../../packages/contracts/index.js";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { filters, input, type output } from "../mcp/contracts.js";
import {
  type Action,
  type Emit,
  type State,
  open,
  seal,
  publicState,
} from "./state.js";
import { SafeError, type Call } from "./session.js";
import type { Identity } from "../../../../packages/db/auth.js";
type Rules = z.output<typeof filters>;
type Cart = z.output<typeof output.view_cart>;
const min = (a?: number, b?: number) =>
  a === undefined ? b : b === undefined ? a : Math.min(a, b);
const diets = ["nonveg", "eggetarian", "veg", "jain"];
function tighten(old: Rules, q: Rules): Rules {
  const diet =
    old.diet && diets.indexOf(old.diet) > diets.indexOf(q.diet ?? "nonveg")
      ? old.diet
      : (q.diet ?? old.diet);
  return filters.parse({
    diet,
    cuisine: q.cuisine ?? old.cuisine,
    restaurant_name: q.restaurant_name ?? old.restaurant_name,
    allergens: [...new Set([...(old.allergens ?? []), ...(q.allergens ?? [])])],
    budget: min(old.budget, q.budget),
    max_price: min(old.max_price, q.max_price),
    max_eta: min(old.max_eta, q.max_eta),
    min_rating: Math.max(old.min_rating ?? 0, q.min_rating ?? 0),
    min_restaurant_rating: Math.max(
      old.min_restaurant_rating ?? 0,
      q.min_restaurant_rating ?? 0,
    ),
    jain_friendly: old.jain_friendly || q.jain_friendly || undefined,
    min_spice_level: Math.max(q.min_spice_level ?? 0, old.min_spice_level ?? 0),
    max_spice_level: min(q.max_spice_level, old.max_spice_level),
    spice_level: q.spice_level ?? old.spice_level,
  });
}
// Extract explicit exclusions even if a model omits them from its tool call.
function exclusions(text: string) {
  const names =
    /\b(?:peanuts?|groundnuts?|tree[ _-]?nuts?|milk|dairy|gluten|soya?|eggs?|shell[ _-]?fish)\b/gi;
  const blocked = new Set<z.infer<typeof allergen>>();
  let end = -1;
  for (const match of text.matchAll(names)) {
    const before = text.slice(0, match.index);
    const after = text.slice(match.index + match[0].length);
    if (
      /\b(?:no|avoid|without|allergic to|exclude)\s*$/i.test(before) ||
      /^\s*(?:-?free\b|nahi\b|allerg(?:y|ies)\b)/i.test(after) ||
      (end >= 0 &&
        /^\s*(?:,\s*)?(?:and|or|&|,|\/)?\s*$/i.test(
          text.slice(end, match.index),
        ))
    ) {
      const name = normalize(match[0])
        .replace(/^groundnuts$/, "peanut")
        .replace(/^treenuts$/, "tree_nut");
      blocked.add(allergen.parse(name));
      end = match.index + match[0].length;
    }
  }
  return [...blocked];
}
function explicit(text: string) {
  const amountText = text.replace(
    /(?:within|under|below|less than|up to|exactly)\s*\d+\s*min(?:utes?)?/gi,
    "",
  );
  const under = amountText.match(
    /\b(under|below|less than|within|budget(?: of)?|up to|exactly)\s*(?:₹|rs\.?|inr)?\s*(\d[\d,]*)\b/i,
  );
  const n = under
    ? Number(under[2].replaceAll(",", "")) -
      Number(/under|below|less/i.test(under[1]))
    : undefined;
  const hinglish = text.match(/(\d+)\s*(?:rupees?|rs)\s*ke andar/i);
  const eta = text.match(/(\d+)\s*(?:min|minute)/i);
  const amount = under ? n : hinglish ? Number(hinglish[1]) : undefined;
  if (amount !== undefined && amount < 1)
    throw new SafeError("No dish costs less than one rupee.");
  const unit = /\bper (dish|item)|\beach\b/i.test(amountText);
  const exact = under?.[1].toLowerCase() === "exactly" ? amount : undefined;
  return {
    exact,
    unit,
    rules: filters.parse({
      ...(unit ? { max_price: amount } : { budget: amount }),
      max_eta: eta ? Number(eta[1]) : undefined,
      diet: /\bjain\b|no onions? (?:or|and) garlic/i.test(text)
        ? "jain"
        : /\bveg(?:etarian)?\b/i.test(text) && !/non[ -]?veg/i.test(text)
          ? "veg"
          : undefined,
      min_spice_level:
        /\bspicy\b/i.test(text) &&
        !/\b(?:less|not|no|mildly|too|non|avoid|without)\b[^,.!]*\bspicy\b/i.test(
          text,
        )
          ? 3
          : undefined,
      allergens: exclusions(text),
    }),
  };
}
export function shop(
  s: State,
  call: Call,
  emit: Emit,
  profile: Identity,
  sid: string,
  id: string,
) {
  let cart: Cart | undefined;
  const additions = new Set<string>();
  let editing = false,
    uncertain = false;
  async function view() {
    cart = await call("view_cart", {});
    emit("cart", cart);
    return cart;
  }
  function remember(rules: Rules) {
    s.rules = tighten(s.rules, rules);
  }
  function constrain(text: string) {
    const { rules, exact, unit } = explicit(text);
    remember(rules);
    if (exact !== undefined) {
      const key = unit ? "exact_price" : "exact_total";
      if (s[key] !== undefined && s[key] !== exact)
        throw new SafeError(
          "Those exact amounts conflict. Start a new conversation to change the target.",
        );
      s[key] = exact;
    }
  }
  // Relative preferences describe a replacement, not the current cart.
  let comparison: Rules = {};
  function compare(bounds: Rules) {
    comparison = tighten(comparison, bounds);
  }
  let lastSearch: string | undefined;
  async function search(q: Rules, rid?: string) {
    // A model can restate the relative bound. Do not persist it as a
    // permanent restriction on the original line after a read-only search.
    remember({
      ...q,
      ...(comparison.max_price !== undefined ? { max_price: undefined } : {}),
      ...(comparison.max_spice_level !== undefined
        ? { max_spice_level: undefined }
        : {}),
    });
    const active = cart ?? (await view());
    if (comparison.max_price !== undefined) compare({ max_price: q.max_price });
    if (comparison.max_spice_level !== undefined)
      compare({ max_spice_level: q.max_spice_level });
    const base = tighten(tighten(s.rules, comparison), {
      allergens: active.restrictions.allergens,
      budget: active.effective_budget,
    });
    for (const diet of active.restrictions.diets)
      Object.assign(base, tighten(base, { diet }));
    const params = {
      ...q,
      ...base,
      is_open: true,
      limit: Math.min(q.limit ?? 6, 10),
    };
    const key = JSON.stringify([rid, params]);
    if (lastSearch === key) return s.options;
    const rows = rid
      ? [await call("get_menu", { ...params, restaurant_id: rid })]
      : (await call("search_restaurants", params)).items;
    const options = rows.flatMap((r) =>
      ("dishes" in r ? r.dishes : r.items).map((d) => ({
        ...d,
        restaurant: r.name,
        restaurant_id: r.restaurant_id,
      })),
    );
    // Exact targets belong to the conversation. Keep the external MCP
    // schemas unchanged and independently check actual prices before edits.
    s.options = options
      .filter(
        (d) =>
          (s.exact_price === undefined || d.price === s.exact_price) &&
          (s.exact_total === undefined ||
            d.price * (q.quantity ?? 1) === s.exact_total),
      )
      .slice(0, 50);
    lastSearch = key;
    emit("options", s.options);
    return s.options;
  }
  async function check(
    rid: string,
    dish: string,
    quantity: number,
    replacement = false,
  ) {
    const menu = await call("get_menu", {
      ...(replacement ? tighten(s.rules, comparison) : s.rules),
      restaurant_id: rid,
      quantity,
      limit: 50,
    });
    if (
      !menu.items.some(
        (d) =>
          d.dish_id === dish &&
          (s.exact_price === undefined || d.price === s.exact_price),
      )
    )
      throw new SafeError(
        "That choice no longer meets your limits or is unavailable.",
      );
  }
  async function edit(
    kind:
      | "add_to_cart"
      | "update_cart_item"
      | "replace_cart_item"
      | "remove_from_cart",
    data: unknown,
  ) {
    if (editing || uncertain)
      throw new SafeError("Check the current cart before another edit.");
    lastSearch = undefined;
    editing = true;
    try {
      const current = cart ?? (await view());
      const raw = input[kind].parse(data);
      s.pending = undefined;
      if (kind === "add_to_cart" && additions.has(raw.dish_id))
        throw new SafeError(
          "That dish was already added this turn. Check the cart.",
        );
      let result: Cart;
      if (kind !== "remove_from_cart") {
        const args =
          kind === "replace_cart_item"
            ? input.replace_cart_item.parse(raw)
            : input.update_cart_item.parse(raw);
        remember(args.restrictions ?? {});
        const existing = current.items.find((d) => d.dish_id === args.dish_id);
        const selected = s.options.find((d) => d.dish_id === args.dish_id);
        const rid = existing ? current.restaurant_id : selected?.restaurant_id;
        if (!rid)
          throw new SafeError("Choose a dish from a current search first.");
        if (
          kind === "replace_cart_item" &&
          "old_dish_id" in args &&
          !current.items.some((d) => d.dish_id === args.old_dish_id)
        )
          throw new SafeError("Select the original cart item first.");
        const count =
          args.quantity +
          (kind === "add_to_cart" ? (existing?.quantity ?? 0) : 0);
        await check(rid, args.dish_id, count, kind === "replace_cart_item");
        const { diet, budget, allergens } = s.rules;
        const payload = { ...args, restrictions: { diet, budget, allergens } };
        uncertain = true;
        result =
          kind === "replace_cart_item"
            ? await call(kind, input.replace_cart_item.parse(payload))
            : await call(
                kind === "add_to_cart" ? kind : "update_cart_item",
                payload,
              );
      } else {
        uncertain = true;
        result = await call("remove_from_cart", { dish_id: raw.dish_id });
      }
      uncertain = false;
      if (kind === "add_to_cart") additions.add(raw.dish_id);
      cart = result;
      emit("cart", cart);
      return cart;
    } finally {
      editing = false;
    }
  }
  async function preview() {
    const current = await view();
    if (s.exact_total !== undefined && current.total !== s.exact_total)
      throw new SafeError(
        "Cart total must equal ₹" + s.exact_total + " before review.",
      );
    if (!profile.address)
      throw new SafeError("Add a delivery address in Profile before checkout.");
    if (current.restaurant_id)
      for (const d of current.items)
        await check(current.restaurant_id, d.dish_id, d.quantity);
    const { confirmation_id, ...preview } = await call("preview_order", {});
    if (
      preview.cart.cart_id !== current.cart_id ||
      preview.cart.cart_version !== current.cart_version ||
      preview.cart.profile_version !== profile.profile_version ||
      (s.exact_total !== undefined && preview.total !== s.exact_total) ||
      preview.total > (s.rules.budget ?? Infinity) ||
      preview.estimated_delivery_minutes > (s.rules.max_eta ?? Infinity)
    )
      throw new SafeError("Cart or limits changed. Review the cart again.");
    s.pending = {
      handle: randomUUID(),
      stage: "confirm",
      preview,
      sealed: seal(sid, id, confirmation_id),
    };
    emit("preview", publicState(s).pending);
    return {
      total: preview.total,
      expires_at: preview.expires_at,
      waiting_for_human: true,
    };
  }
  async function approve(
    a: Extract<Action, { handle: string }>,
    origin: string,
  ) {
    const pending = s.pending;
    s.pending = undefined;
    if (!pending || pending.handle !== a.handle || pending.stage !== a.kind)
      throw new SafeError("Approval unavailable. Request a fresh preview.");
    if (Date.parse(pending.preview.expires_at) <= Date.now())
      throw new SafeError("Preview expired. Review the cart again.");
    if (pending.preview.cart.profile_version !== profile.profile_version)
      throw new SafeError("PROFILE_CHANGED");
    const confirmation_id = open(sid, id, pending.sealed);
    if (pending.preview.requires_extra_confirmation) {
      if (a.kind === "confirm") {
        s.pending = { ...pending, stage: "extra", handle: randomUUID() };
        emit("approval", publicState(s).pending);
        return "One more approval is required for this high-value order.";
      }
      const url = new URL(
        "/api/orders/approve-extra",
        process.env.MCP_ENDPOINT ?? "http://127.0.0.1:4000/mcp",
      );
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: origin,
          Cookie: "sid=" + sid,
        },
        body: JSON.stringify({ confirmation_id }),
        redirect: "error",
        signal: AbortSignal.timeout(8000),
      });
      await response.body?.cancel();
      if (!response.ok)
        throw new SafeError("Extra approval failed. Review the cart again.");
    }
    uncertain = true;
    const result = await call("place_order", { confirmation_id });
    uncertain = false;
    s.order = result.order_id;
    s.options = [];
    s.rules = {};
    s.exact_total = s.exact_price = undefined;
    emit("placed", result);
    return "Order placed for ₹" + result.total.toLocaleString("en-IN") + ".";
  }
  return {
    view,
    search,
    edit,
    preview,
    approve,
    constrain,
    compare,
    get cart() {
      return cart;
    },
    get uncertain() {
      return uncertain;
    },
  };
}
