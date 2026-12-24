import { randomBytes, createHash } from "node:crypto";
import argon2 from "argon2";
import { and, eq, isNull, gt, sql } from "drizzle-orm";
import { z } from "zod";
import { centers, profile, patch, credentials } from "../contracts/index.js";
import { db } from "./client.js";
import { sessions, tokens, users, profiles } from "./schema.js";
export type Identity = typeof profiles.$inferSelect;
export const lifetime =
  z.coerce
    .number()
    .int()
    .min(1)
    .max(8760)
    .parse(process.env.SESSION_HOURS ?? 168) * 3600000;
const bearerLife =
  z.coerce
    .number()
    .int()
    .min(1)
    .max(8760)
    .parse(process.env.TOKEN_HOURS ?? 24) * 3600000;
const digest = (raw: string) => createHash("sha256").update(raw).digest("hex");
type Access = typeof sessions | typeof tokens;
async function issue(
  client: Pick<typeof db, "insert">,
  table: Access,
  user_id: string,
) {
  const raw = randomBytes(32).toString("base64url");
  await client.insert(table).values({
    user_id,
    token_digest: digest(raw),
    expires_at: sql`now() + ${table === sessions ? lifetime : bearerLife}::double precision * interval '1 millisecond'`,
  });
  return raw;
}
export async function createUser(
  p: z.infer<typeof profile>,
  login?: z.infer<typeof credentials>,
) {
  const password_hash = login
    ? await argon2.hash(login.password, { type: argon2.argon2id })
    : null;
  return db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({
        account_type: login ? "web" : "eval",
        email: login?.email,
        password_hash,
      })
      .onConflictDoNothing()
      .returning({ id: users.id });
    if (!user) return null;
    const [latitude, longitude] = centers[p.city];
    await tx.insert(profiles).values({
      user_id: user.id,
      city: p.city,
      diet: p.diet,
      allergens: p.allergens,
      default_budget: p.budget,
      latitude,
      longitude,
    });
    return issue(tx, login ? sessions : tokens, user.id);
  });
}
export async function loginUser({
  email,
  password,
}: z.infer<typeof credentials>) {
  const [user] = await db.select().from(users).where(eq(users.email, email));
  if (!user?.password_hash) {
    await argon2.hash(password);
    return null;
  }
  return (await argon2.verify(user.password_hash, password))
    ? issue(db, sessions, user.id)
    : null;
}
export async function resolveIdentity(raw: string, bearer: boolean) {
  if (!/^[\w-]{43}$/.test(raw)) return null;
  const t = bearer ? tokens : sessions;
  const [row] = await db
    .select({ identity: profiles })
    .from(t)
    .innerJoin(profiles, eq(t.user_id, profiles.user_id))
    .where(
      and(
        eq(t.token_digest, digest(raw)),
        isNull(t.revoked_at),
        gt(t.expires_at, sql`now()`),
      ),
    );
  return row?.identity ?? null;
}
export async function revoke(raw: string, bearer = false) {
  const t = bearer ? tokens : sessions;
  await db
    .update(t)
    .set({ revoked_at: sql`now()` })
    .where(eq(t.token_digest, digest(raw)));
}
// Bearer-only transports must never fall back to session cookies.
export async function authenticateBearer(header: string | undefined) {
  const raw = header?.match(/^Bearer ([\w-]{43})$/i)?.[1];
  return raw ? resolveIdentity(raw, true) : null;
}
export async function updateProfile(id: string, input: z.infer<typeof patch>) {
  // Compare with the latest saved location under lock so two edits cannot
  // combine one city's coordinates with another city's address.
  return db.transaction(async (tx) => {
    const [old] = await tx
      .select()
      .from(profiles)
      .where(eq(profiles.user_id, id))
      .for("update");
    if (!old) throw Error("Profile unavailable");
    const {
      budget,
      city = old.city,
      address,
      latitude,
      longitude,
      ...rest
    } = input;
    const cityChanged = city !== old.city;
    const addressChanged = address !== undefined && address !== old.address;
    const moved =
      latitude !== undefined &&
      (latitude !== old.latitude || longitude !== old.longitude);
    const [lat, lng] =
      cityChanged || addressChanged
        ? centers[city]
        : [old.latitude, old.longitude];
    const [row] = await tx
      .update(profiles)
      .set({
        ...rest,
        city,
        latitude: latitude ?? lat,
        longitude: longitude ?? lng,
        address:
          address !== undefined
            ? address
            : cityChanged || moved
              ? null
              : old.address,
        default_budget: budget,
        profile_version: sql`profile_version+1`,
      })
      .where(eq(profiles.user_id, id))
      .returning();
    return row;
  });
}

export function issueMcp(user: string) {
  return issue(db, tokens, user);
}
export function listMcp(user: string, page: number) {
  const { id, created_at, expires_at, revoked_at } = tokens;
  return db
    .select({ id, created_at, expires_at, revoked_at })
    .from(tokens)
    .where(eq(tokens.user_id, user))
    .orderBy(sql`${created_at} desc`, id)
    .limit(100)
    .offset((page - 1) * 100);
}
export async function revokeMcp(user: string, id: string) {
  return (
    await db
      .update(tokens)
      .set({ revoked_at: sql`now()` })
      .where(
        and(
          eq(tokens.user_id, user),
          eq(tokens.id, id),
          isNull(tokens.revoked_at),
        ),
      )
      .returning({ id: tokens.id })
  ).length;
}

// Ephemeral credentials are distinct from a user's external client keys.
export async function withGenieToken<T>(
  user_id: string,
  work: (token: string) => Promise<T>,
) {
  const token = randomBytes(32).toString("base64url");
  const token_digest = digest(token);
  await db
    .insert(tokens)
    .values({
      user_id,
      token_digest,
      expires_at: sql`now()+interval '3 minutes'`,
    });
  try {
    return await work(token);
  } finally {
    await db
      .delete(tokens)
      .where(
        and(eq(tokens.user_id, user_id), eq(tokens.token_digest, token_digest)),
      );
  }
}
