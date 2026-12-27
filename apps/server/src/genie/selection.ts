import type { Option } from "./state.js";

// Only accept an affirmative, single serving delegation with fully understood
// modifiers. Named dishes, venues, cuisine, quantities and conditions stay in
// the ordinary conversation path. A search result alone never grants consent.
export function delegatedMeal(text: string) {
  const request = text.toLowerCase().replaceAll("’", "'").trim();
  if (!/^(?:please\s+)?(?:order|get me|bring me|prepare)\s+/.test(request))
    return false;
  const body = request.replace(
    /^(?:please\s+)?(?:order|get me|bring me|prepare)\s+/,
    "",
  );
  if (
    !/\b(something|anything|meal|dish|lunch|dinner|breakfast|food)\b/.test(
      body,
    ) ||
    !/\b(spicy|jain|veg|vegetarian|under|below|within|up to|exactly)\b/.test(
      body,
    )
  )
    return false;
  const eta =
    /\b(?:that arrives |delivered )?(?:within|in)\s+\d+\s+minutes?\b/g;
  const cost =
    /\b(?:for )?(?:under|below|up to|exactly)\s*(?:₹|rs\.?|inr)?\s*\d+\b(?:\s+rupees?)?/g;
  if ((body.match(eta)?.length ?? 0) > 1 || (body.match(cost)?.length ?? 0) > 1)
    return false;
  return !body
    .replace(eta, " ")
    .replace(cost, " ")
    .replace(
      /\b(?:no|without|avoid|exclude)\s+(?:peanuts?|dairy|gluten|soy|eggs?|shellfish)\b/g,
      " ",
    )
    .replace(
      /\b(?:a|an|any|one|something|anything|meal|dish|lunch|dinner|breakfast|food|spicy|jain|veg|vegetarian|i'm|i am|please)\b/g,
      " ",
    )
    .replace(/[\s,!.]/g, "");
}

// Compare only the eligible MCP shortlist, never the unfiltered catalogue.
export function bestMatch(options: Option[]) {
  return [...options].sort(
    (a, b) =>
      b.rating - a.rating ||
      a.estimated_delivery_minutes - b.estimated_delivery_minutes ||
      a.price - b.price ||
      a.dish_id.localeCompare(b.dish_id),
  )[0];
}
