import { Router } from "express";
import { z } from "zod";
import * as schema from "../../../../packages/contracts/index.js";
import { cartService } from "./cart.js";
import { approveExtra, placeOrder, previewOrder } from "./checkout.js";
import { trackOrder, cancelOrder, listOrders } from "./orders.js";
import { Failure } from "./policies.js";
const empty = z.strictObject({});
export function commerce(origin: string) {
  const router = Router();
  function route(
    method: "get" | "post" | "patch" | "delete",
    path: string,
    run: (user: string, input: unknown, id: string) => Promise<unknown>,
  ) {
    router[method](path, async (req, res) => {
      const user = res.locals.identity?.user_id;
      if (!user) throw new Failure("AUTH_REQUIRED", 401);
      if (
        path === "/orders/approve-extra" &&
        (req.headers.authorization !== undefined ||
          req.headers.origin !== origin)
      )
        throw new Failure("APPROVAL_REQUIRED", 403);
      if (method !== "get") empty.parse(req.query);
      else empty.optional().parse(req.body);
      res.json(
        await run(
          user,
          method === "get" ? req.query : req.body,
          z.string().parse(req.params.id ?? ""),
        ),
      );
    });
  }
  route("get", "/cart", (u, b) => {
    empty.parse(b);
    return cartService(u);
  });
  for (const kind of ["add", "switch"] as const)
    route("post", kind === "add" ? "/cart/items" : "/cart/switch", (u, b) =>
      cartService(u, { kind, input: schema.add.parse(b) }),
    );
  route("patch", "/cart/items/:id", (u, b, id) =>
    cartService(u, {
      kind: "set",
      input: { ...schema.edit.parse(b), dish_id: schema.dishId.parse(id) },
    }),
  );
  route("delete", "/cart/items/:id", (u, b, id) => {
    empty.parse(b);
    return cartService(u, { kind: "remove", id: schema.dishId.parse(id) });
  });
  route("post", "/cart/replace", (u, b) =>
    cartService(u, { kind: "replace", input: schema.replace.parse(b) }),
  );
  route("post", "/cart/clear", (u, b) => {
    empty.parse(b);
    return cartService(u, { kind: "clear" });
  });
  route("post", "/orders/preview", (u, b) => {
    empty.parse(b);
    return previewOrder(u);
  });
  route("post", "/orders/place", (u, b) =>
    placeOrder(u, schema.place.parse(b).confirmation_id),
  );
  route("post", "/orders/approve-extra", (u, b) =>
    approveExtra(u, schema.place.parse(b).confirmation_id),
  );
  route("get", "/orders", (u, b) =>
    listOrders(u, schema.historyQuery.parse(b)),
  );
  for (const path of ["/orders/:id", "/orders/:id/track"])
    route("get", path, (u, b, id) => {
      empty.parse(b);
      return trackOrder(u, schema.orderId.parse(id));
    });
  route("post", "/orders/:id/cancel", (u, b, id) => {
    empty.parse(b);
    return cancelOrder(u, schema.orderId.parse(id));
  });
  return router;
}
