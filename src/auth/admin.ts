import { headers } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import { cache } from "react";
import { getAccess, getSession } from "./access";
import { trustedOrigin } from "./server";

export function adminJson(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function adminRequest(request: Request, permission?: string) {
  if (request.method !== "GET" && !trustedOrigin(request)) return adminJson({ message: "Forbidden." }, 403);
  const session = await getSession(request.headers);
  if (!session) return adminJson({ message: "Unauthenticated." }, 401);
  const access = await getAccess(session.user.id);
  if (permission && !access.hasPermission(permission)) return adminJson({ message: "Forbidden." }, 403);
  return { user: session.user, access };
}

const pageViewer = cache(async () => {
  const session = await getSession(await headers());
  if (!session) redirect("/login");
  const access = await getAccess(session.user.id);
  return { user: session.user, access };
});

export async function adminPage(permission?: string) {
  const { user, access } = await pageViewer();
  if (permission && !access.hasPermission(permission)) forbidden();
  return { user, access };
}
