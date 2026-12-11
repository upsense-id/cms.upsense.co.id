import { compare, hash } from "bcryptjs";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { database } from "../db/client";
import { accounts, rateLimit, sessions, users, verification } from "../db/access-schema";

function createAuth() {
  const baseURL = process.env.BETTER_AUTH_URL ?? (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined);
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!baseURL || !secret || secret.length < 32) {
    throw new Error("Set BETTER_AUTH_URL and a BETTER_AUTH_SECRET with at least 32 characters.");
  }

  return betterAuth({
    baseURL,
    secret,
    database: drizzleAdapter(database(), {
      provider: "pg",
      schema: { user: users, account: accounts, session: sessions, verification, rateLimit },
      transaction: true,
    }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      password: {
        hash: (password) => hash(password, 12),
        verify: ({ hash, password }) => compare(password, hash.replace(/^\$2y\$/, "$2b$")),
      },
    },
    user: {
      additionalFields: { legacyEmail: { type: "string", required: false, input: false } },
    },
    session: { expiresIn: 400 * 24 * 60 * 60, updateAge: 24 * 60 * 60 },
    databaseHooks: {
      session: { create: { before: async (session, context) => context?.body?.rememberMe === false
        ? { data: { ...session, expiresAt: new Date(Date.now() + 120 * 60 * 1000) } }
        : undefined } },
    },
    advanced: { cookiePrefix: "cms" },
    rateLimit: { enabled: true, storage: "database" },
  });
}

let instance: ReturnType<typeof createAuth> | undefined;

export function auth() {
  instance ??= createAuth();
  return instance;
}
