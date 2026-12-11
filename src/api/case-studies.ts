import { and, count, eq, or, sql } from "drizzle-orm";
import { database } from "../db/client";
import { caseStudies, caseStudyOutcomes, caseStudySeo, caseStudyTechStacks } from "../db/schema";
import { apiDate, json, listParameters, listResponse, notFound, sameText, searchLike } from "./http";

const listFields = {
  id: caseStudies.id,
  slug: caseStudies.slug,
  title: caseStudies.title,
  category: caseStudies.category,
  summary: caseStudies.summary,
  hero_image: caseStudies.hero_image,
  published_at: apiDate(caseStudies.published_at),
  status: caseStudies.status,
};

export async function list(request: Request) {
  const db = database();
  const params = listParameters(request);
  const { search } = params;
  const category = params.get("category");
  const where = and(
    eq(caseStudies.status, "published"),
    search ? or(...[caseStudies.title, caseStudies.summary, caseStudies.problem, caseStudies.solution]
      .map((column) => searchLike(column, search))) : undefined,
    category === null ? undefined : sameText(caseStudies.category, category),
  );
  return listResponse(
    params, { category }, "Case studies fetched successfully",
    db.select({ total: count() }).from(caseStudies).where(where),
    (limit, offset) => db.select(listFields).from(caseStudies).where(where)
      .orderBy(sql`${caseStudies.published_at} desc nulls last`, sql`${caseStudies.created_at} desc nulls last`)
      .limit(limit).offset(offset),
  );
}

export async function detail(slug: string) {
  const [study] = await database().select({
    ...listFields,
    problem: caseStudies.problem,
    solution: caseStudies.solution,
    outcomes: sql<string[]>`coalesce((
      select jsonb_agg(${caseStudyOutcomes.content} order by ${caseStudyOutcomes.sort_order})
      from ${caseStudyOutcomes} where ${caseStudyOutcomes.case_study_id} = ${caseStudies.id}
    ), '[]'::jsonb)`,
    tech_stack: sql<string[]>`coalesce((
      select jsonb_agg(${caseStudyTechStacks.content} order by ${caseStudyTechStacks.sort_order})
      from ${caseStudyTechStacks} where ${caseStudyTechStacks.case_study_id} = ${caseStudies.id}
    ), '[]'::jsonb)`,
    seo: {
      meta_title: caseStudySeo.meta_title,
      meta_description: caseStudySeo.meta_description,
      keywords: caseStudySeo.keywords,
    },
    created_at: apiDate(caseStudies.created_at),
    updated_at: apiDate(caseStudies.updated_at),
  }).from(caseStudies).leftJoin(caseStudySeo, eq(caseStudySeo.case_study_id, caseStudies.id))
    .where(and(eq(caseStudies.status, "published"), sameText(caseStudies.slug, slug))).limit(1);

  if (!study) return notFound("CaseStudy");
  return json({
    success: true,
    message: "Case study fetched successfully",
    data: { ...study, seo: study.seo ?? { meta_title: null, meta_description: null, keywords: [] } },
  });
}
