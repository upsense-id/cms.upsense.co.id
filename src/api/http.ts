import { sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

export function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: {
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "no-cache, private",
  } });
}

export function OPTIONS(request: Request) {
  const method = request.headers.get("Access-Control-Request-Method");
  if (!method) {
    return new Response(null, { status: 200, headers: { Allow: "GET,HEAD" } });
  }
  return new Response(null, { status: 204, headers: {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": method.toUpperCase(),
    "Access-Control-Allow-Headers": request.headers.get("Access-Control-Request-Headers") ?? "",
    "Access-Control-Max-Age": "0",
    Vary: "Access-Control-Request-Method, Access-Control-Request-Headers",
  } });
}

export function notFound(model: string) {
  return json({ message: `No query results for model [App\\Models\\${model}].` }, 404);
}

export function searchLike(column: AnyPgColumn, search: string) {
  return sql`unaccent(${column}) ILIKE unaccent(${`%${search}%`})`;
}

export function sameText(column: AnyPgColumn, value: string) {
  return sql`lower(unaccent(${column})) = lower(unaccent(${value}))`;
}

export function apiDate(column: AnyPgColumn) {
  return sql<string | null>`to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
}

export function listParameters(request: Request) {
  const query = new URL(request.url).searchParams;
  // PHP keeps the last scalar value for a repeated query key.
  const get = (key: string) => query.getAll(key).at(-1)?.trim() || null;
  const rawPage = get("page") ?? "1";
  const page = /^\+?(0|[1-9]\d*)$/.test(rawPage) && Number.isSafeInteger(Number(rawPage))
    ? Math.max(1, Number(rawPage)) : 1;
  const rawLimit = get("limit");
  const integer = rawLimit?.match(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i)?.[0];
  const limit = rawLimit === null ? 10 : Math.max(1, Math.min(100, Math.trunc(Number(integer ?? 0))));
  return { page, limit, search: get("search"), get };
}

export async function listResponse<T>(
  params: ReturnType<typeof listParameters>,
  filters: Record<string, string | null>,
  message: string,
  countRows: PromiseLike<{ total: number }[]>,
  getRows: (limit: number, offset: number) => PromiseLike<T[]>,
) {
  const { page, limit, search } = params;
  const [{ total }] = await countRows;
  const offset = (page - 1) * limit;
  const data = offset < total ? await getRows(limit, offset) : [];
  return json({
    success: true,
    message,
    data,
    meta: { page, limit, total, total_pages: Math.max(1, Math.ceil(total / limit)), search, filters },
  });
}
