import { createHash, randomBytes, randomInt } from "node:crypto";
import { compare, hash } from "bcryptjs";
import { and, eq, gt, lte, sql } from "drizzle-orm";
import { rateLimits, sessions, users } from "../db/access-schema";
import { database } from "../db/client";

const userFields = { id: users.id, name: users.name, email: users.email };
const persistentAge = 400 * 24 * 60 * 60;
const browserAge = 2 * 60 * 60;
const minute = 60_000;
const dummyHash = "$2b$12$gYS2KFhwTVYidbgC1URg2.oa85/BoA7O8sZGDg9DXdw2okQPdQhe6";
const digest = (value: string) => createHash("sha256").update(value).digest("hex");

function origin() {
  const url = process.env.CMS_URL || process.env.BETTER_AUTH_URL ||
    (process.env.VERCEL_URL ? "https://" + process.env.VERCEL_URL : undefined);
  return url ? new URL(url) : null;
}

export function trustedOrigin(request: Request) {
  const source = request.headers.get("origin");
  const expected = origin();
  return request.headers.get("sec-fetch-site") !== "cross-site" &&
    (source === null || (expected !== null && source === expected.origin));
}

function cookieName() {
  return origin()?.protocol === "http:" ? "cms.session_token" : "__Host-cms.session_token";
}

function sessionCookie(token: string, maxAge?: number) {
  return `${cookieName()}=${token}; Path=/; HttpOnly; SameSite=Lax` +
    (cookieName().startsWith("__Host-") ? "; Secure" : "") +
    (maxAge === undefined ? "" : `; Max-Age=${maxAge}`);
}

function sessionHash(headers: Headers) {
  const name = cookieName() + "=";
  const token = headers.get("cookie")?.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(name))?.slice(name.length);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? digest(token) : null;
}

export async function getSession(headers: Headers) {
  const tokenHash = sessionHash(headers);
  if (!tokenHash) return null;
  const [user] = await database().select(userFields).from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, Date.now())));
  return user ? { user: { ...user, id: String(user.id) } } : null;
}

export async function retryAfter(request: Request, bucket: string) {
  const now = Date.now();
  const ip = (process.env.VERCEL ? request.headers.get("x-vercel-forwarded-for") :
    request.headers.get("x-forwarded-for"))?.split(",")[0]?.trim() || "unknown";
  const db = database();
  if (randomInt(100) === 0) {
    await db.delete(rateLimits).where(lte(rateLimits.expiresAt, now));
    await db.delete(sessions).where(lte(sessions.expiresAt, now));
  }

  return db.transaction(async (tx) => {
    for (const [key, limit] of [[digest("ip:" + ip), 50], [digest("id:" + bucket), 10]] as const) {
      await tx.insert(rateLimits).values({ key, attempts: 0, expiresAt: now + minute })
        .onDuplicateKeyUpdate({ set: { key } });
      const [row] = await tx.select().from(rateLimits).where(eq(rateLimits.key, key)).for("update");
      if (row.expiresAt > now && row.attempts >= limit) return Math.ceil((row.expiresAt - now) / 1000);
      await tx.update(rateLimits).set(row.expiresAt > now
        ? { attempts: row.attempts + 1 }
        : { attempts: 1, expiresAt: now + minute }).where(eq(rateLimits.key, key));
    }
    return 0;
  });
}

function verify(password: string, stored: string) {
  return compare(password, stored.replace(/^\$2y\$/, "$2b$"));
}

export async function signIn(email: string, password: string, remember: boolean) {
  const db = database();
  const [user] = await db.select({ ...userFields, password: users.password }).from(users).where(eq(users.email, email));
  const valid = await verify(password, user?.password ?? dummyHash);
  if (!user || !valid) return null;
  const token = randomBytes(32).toString("base64url");
  await db.insert(sessions).values({
    tokenHash: digest(token), userId: user.id, expiresAt: Date.now() + (remember ? persistentAge : browserAge) * 1000,
  });
  return { user: { id: user.id, name: user.name, email: user.email }, cookie: sessionCookie(token, remember ? persistentAge : undefined) };
}

export async function signOut(headers: Headers) {
  const tokenHash = sessionHash(headers);
  if (tokenHash) await database().delete(sessions).where(eq(sessions.tokenHash, tokenHash));
  return sessionCookie("", 0);
}

export async function updatePassword(id: string, currentPassword: string, password: string) {
  const db = database();
  const whereUser = eq(users.id, Number(id));
  const [user] = await db.select({ password: users.password }).from(users).where(whereUser);
  if (!user || !await verify(currentPassword, user.password)) return false;
  const digest = (await hash(password, 12)).replace(/^\$2b\$/, "$2y$");
  const [result] = await db.update(users).set({ password: digest })
    .where(and(whereUser, sql`binary ${users.password} = ${user.password}`));
  return result.affectedRows > 0;
}
