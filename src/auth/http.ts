import { z } from "zod";
import { getAccess, getSession, legacyProfile } from "./access";
import { adminRequest } from "./admin";
import { auth } from "./server";

const unauthenticated = { message: "Unauthenticated." };
const invalidCredentials = "Email atau password tidak valid.";
const emailFormat = z.email();

function reply(body: unknown, status = 200, upstream?: Response) {
  const headers = new Headers({ "Cache-Control": "no-cache, private" });
  for (const cookie of upstream?.headers.getSetCookie() ?? []) headers.append("Set-Cookie", cookie);
  const retryAfter = upstream?.headers.get("retry-after");
  if (retryAfter) headers.set("Retry-After", retryAfter);
  return Response.json(body, { status, headers });
}

function validation(errors: Record<string, string[]>) {
  const messages = Object.values(errors).flat();
  const rest = messages.length - 1;
  const suffix = rest === 0 ? "" : " (and " + rest + " more " + (rest === 1 ? "error" : "errors") + ")";
  return reply({ message: messages[0] + suffix, errors }, 422);
}

async function loginBody(request: Request): Promise<Record<string, unknown>> {
  const type = request.headers.get("content-type") ?? "";
  try {
    const value: unknown = type.includes("/json") || type.includes("+json")
      ? await request.json()
      : Object.fromEntries(await request.formData());
    if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch {
    // Laravel treats missing or unreadable input as absent fields.
  }
  return {};
}

function dispatch(request: Request, path: string, body?: object) {
  const url = new URL(path, request.url);
  const headers = new Headers(request.headers);
  headers.delete("content-length");
  headers.delete("content-type");
  if (body) headers.set("Content-Type", "application/json");
  return auth().handler(new Request(url, {
    method: request.method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
}

export async function login(request: Request) {
  const input = await loginBody(request);
  const email = typeof input.email === "string" ? input.email.trim() : input.email;
  const password = input.password;
  const remember = typeof input.remember === "string" ? (input.remember.trim() || null) : input.remember;
  const errors: Record<string, string[]> = {};

  if (email == null || email === "") errors.email = ["The email field is required."];
  else if (!emailFormat.safeParse(email).success) errors.email = ["The email field must be a valid email address."];
  if (password == null || password === "") errors.password = ["The password field is required."];
  else if (typeof password !== "string") errors.password = ["The password field must be a string."];
  if (remember != null && ![true, false, 1, 0, "1", "0"].includes(remember as string | number | boolean)) {
    errors.remember = ["The remember field must be true or false."];
  }
  if (Object.keys(errors).length) return validation(errors);

  const response = await dispatch(request, "/api/auth/sign-in/email", {
    email, password, rememberMe: remember === true || remember === 1 || remember === "1",
  });
  if (response.ok) {
    const { user } = await response.json();
    return reply({ success: true, message: "Login successful.", data: { user: legacyProfile(user) } }, 200, response);
  }
  if (response.status === 401 && (await response.json()).code === "INVALID_EMAIL_OR_PASSWORD") {
    return validation({ email: [invalidCredentials] });
  }
  if (response.status === 403) return reply({ message: "Forbidden." }, 403);
  if (response.status === 429) return reply({ message: "Too Many Attempts." }, 429, response);
  if (response.status === 400) return validation({ email: [invalidCredentials] });
  return reply({ message: "Server Error" }, 500);
}

export async function me(request: Request) {
  const response = await dispatch(request, "/api/auth/get-session");
  if (!response.ok) return reply({ message: "Server Error" }, 500);
  const session = await response.json();
  if (!session?.user) return reply(unauthenticated, 401, response);
  const { roles, permissions } = await getAccess(session.user.id);
  return reply({
    success: true,
    message: "Authenticated user fetched successfully.",
    data: { ...legacyProfile(session.user), roles, permissions },
  }, 200, response);
}

export async function logout(request: Request) {
  if (!await getSession(request.headers)) return reply(unauthenticated, 401);
  const response = await dispatch(request, "/api/auth/sign-out");
  if (response.status === 403) return reply({ message: "Forbidden." }, 403);
  if (!response.ok) return reply({ message: "Server Error" }, 500);
  return reply({ success: true, message: "Logout successful." }, 200, response);
}

const passwordChange = z.object({
  current_password: z.string({ error: "Masukkan password saat ini." }).min(1, "Masukkan password saat ini."),
  password: z.string({ error: "Masukkan password baru." }).refine(
    (value) => Array.from(value).length >= 8 && Buffer.byteLength(value, "utf8") <= 72 && !value.includes("\0"),
    "Gunakan minimal 8 karakter dan maksimal 72 byte untuk password baru.",
  ),
  password_confirmation: z.string({ error: "Ulangi password baru." }).min(1, "Ulangi password baru."),
}).refine(({ password, password_confirmation }) => password === password_confirmation, {
  path: ["password_confirmation"], message: "Konfirmasi harus sama dengan password baru.",
});

export async function changePassword(request: Request) {
  const actor = await adminRequest(request);
  if (actor instanceof Response) return actor;
  const data = passwordChange.safeParse(await loginBody(request));
  if (!data.success) return validation(z.flattenError(data.error).fieldErrors);

  const response = await dispatch(request, "/api/auth/change-password", {
    currentPassword: data.data.current_password,
    newPassword: data.data.password,
    revokeOtherSessions: false,
  });
  if (response.ok) return reply({ message: "Password berhasil diubah." }, 200, response);
  if (response.status === 429) return reply({ message: "Terlalu banyak percobaan. Coba lagi nanti." }, 429, response);
  if (response.status === 401 || response.status === 403) return reply({ message: "Silakan masuk kembali." }, response.status);
  if (response.status === 400) {
    const error = await response.json().catch(() => null);
    if (error?.code === "INVALID_PASSWORD") return validation({ current_password: ["Password lama tidak cocok."] });
    return reply({ message: "Password gagal diubah. Periksa isian dan coba lagi." }, 422);
  }
  return reply({ message: "Password gagal diubah." }, 500);
}
