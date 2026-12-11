import { and, asc, count, eq, or } from "drizzle-orm";
import { database } from "../db/client";
import { services, serviceSeo } from "../db/schema";
import { apiDate, listParameters, listResponse, sameText, searchLike } from "./http";

export async function list(request: Request) {
  const db = database();
  const params = listParameters(request);
  const { search } = params;
  const category = params.get("category");
  const where = and(
    eq(services.is_active, true),
    search ? or(searchLike(services.title, search), searchLike(services.description, search)) : undefined,
    category === null ? undefined : sameText(services.category, category),
  );
  return listResponse(
    params, { category }, "Services fetched successfully",
    db.select({ total: count() }).from(services).where(where),
    async (limit, offset) => (await db.select({
      id: services.id,
      category: services.category,
      title: services.title,
      description: services.description,
      icon: services.icon,
      color: services.color,
      sort_order: services.sort_order,
      is_active: services.is_active,
      seo: { keywords: serviceSeo.keywords },
      created_at: apiDate(services.created_at),
      updated_at: apiDate(services.updated_at),
    }).from(services).leftJoin(serviceSeo, eq(serviceSeo.service_id, services.id))
      .where(where).orderBy(asc(services.sort_order), asc(services.title))
      .limit(limit).offset(offset)).map((row) => ({ ...row, seo: row.seo ?? { keywords: [] } })),
  );
}
