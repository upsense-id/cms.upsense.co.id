import { and, asc, count, desc, eq, or } from "drizzle-orm";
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
      .orderBy(desc(caseStudies.published_at), desc(caseStudies.created_at))
      .limit(limit).offset(offset),
  );
}

export async function detail(slug: string) {
  const db = database();
  const [study] = await db.select({
    ...listFields,
    problem: caseStudies.problem,
    solution: caseStudies.solution,
    seo: {
      keywords: caseStudySeo.keywords,
      meta_title: caseStudySeo.meta_title,
      meta_description: caseStudySeo.meta_description,
    },
    created_at: apiDate(caseStudies.created_at),
    updated_at: apiDate(caseStudies.updated_at),
  }).from(caseStudies).leftJoin(caseStudySeo, eq(caseStudySeo.case_study_id, caseStudies.id))
    .where(and(eq(caseStudies.status, "published"), sameText(caseStudies.slug, slug))).limit(1);

  if (!study) return notFound("CaseStudy");
  const [outcomes, techStack] = await Promise.all([caseStudyOutcomes, caseStudyTechStacks].map((table) =>
    db.select({ content: table.content }).from(table).where(eq(table.case_study_id, study.id)).orderBy(asc(table.sort_order)),
  ));
  return json({
    success: true,
    message: "Case study fetched successfully",
    data: {
      ...study, outcomes: outcomes.map(({ content }) => content), tech_stack: techStack.map(({ content }) => content),
      seo: study.seo ?? { meta_title: null, meta_description: null, keywords: [] },
    },
  });
}
