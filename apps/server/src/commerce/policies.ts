import { z } from "zod";
import {
  commerceCode,
  storedRules,
  restrictions,
} from "../../../../packages/contracts/index.js";
import { total } from "../search.js";
export class Failure extends Error {
  constructor(
    readonly code: z.infer<typeof commerceCode>,
    readonly status = 409,
    readonly details?: Record<string, number | boolean>,
  ) {
    super(code);
  }
}
export function merge(previous: unknown, input?: z.infer<typeof restrictions>) {
  const old = storedRules.parse(previous);
  const budget = Math.min(old.budget ?? Infinity, input?.budget ?? Infinity);
  return {
    diets: [
      ...new Set([...old.diets, ...(input?.diet ? [input.diet] : [])]),
    ].sort(),
    allergens: [
      ...new Set([...old.allergens, ...(input?.allergens ?? [])]),
    ].sort(),
    ...(isFinite(budget) ? { budget } : {}),
  };
}
export const extra = (amount: number) => amount > 2000;
export function checkCost(
  lines: { quantity: number; price: number }[],
  budget: number,
  current: number,
) {
  if (
    lines.some((l) => l.quantity > 50) ||
    lines.reduce((s, l) => s + l.quantity, 0) > 200
  )
    return new Failure("QUANTITY_LIMIT_EXCEEDED", 422);
  let amount;
  try {
    amount = total(lines);
  } catch {
    return new Failure("QUANTITY_LIMIT_EXCEEDED", 422);
  }
  if (amount > budget)
    return new Failure("BUDGET_EXCEEDED", 422, {
      current_total: current,
      proposed_total: amount,
      budget,
      over_budget: amount - budget,
      approval_required: true,
      requires_extra_confirmation: extra(amount),
    });
}
export const phases = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;
export const cancellable = (s: string) => s === "PLACED" || s === "ACCEPTED";
export function due(status: string, elapsed: number, step: number) {
  const index = phases.findIndex((p) => p === status);
  return index < 0
    ? []
    : phases.slice(index + 1, Math.max(0, Math.floor(elapsed / step) + 1));
}

export function effectiveBudget(saved: number, request?: number) {
  return Math.min(saved, request ?? Infinity);
}
export function requireRestaurant(
  id: string,
  rows: { restaurant_id: string }[],
) {
  if (rows.some((d) => d.restaurant_id !== id))
    throw new Failure("CART_RESTAURANT_CONFLICT");
}
export function checkoutItems<T extends { dish_id: string }>(items: T[]) {
  if (!items.length) throw new Failure("CART_EMPTY");
  return [...items].sort((a, b) => a.dish_id.localeCompare(b.dish_id));
}
export function translateConflict(error: unknown): never {
  const cause = error instanceof Error ? error.cause : undefined;
  if (cause instanceof Error && "constraint" in cause) {
    if (cause.constraint === "orders_confirmation_id_unique")
      throw new Failure("CONFIRMATION_ALREADY_USED");
    if (
      cause.constraint === "active_cart" ||
      cause.constraint === "cart_items_cart_id_dish_id_index"
    )
      throw new Failure("CART_CHANGED");
  }
  throw error;
}
