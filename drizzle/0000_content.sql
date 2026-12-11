CREATE EXTENSION IF NOT EXISTS unaccent;
--> statement-breakpoint
CREATE TABLE "blog_post_seo" (
	"id" varchar(191) PRIMARY KEY NOT NULL,
	"blog_post_id" varchar(191) NOT NULL,
	"meta_title" text,
	"meta_description" text,
	"keywords" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "blog_post_seo_blog_post_id_unique" UNIQUE("blog_post_id")
);
--> statement-breakpoint
CREATE TABLE "blog_post_tags" (
	"id" varchar(191) PRIMARY KEY NOT NULL,
	"blog_post_id" varchar(191) NOT NULL,
	"tag" varchar(255) NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "blog_posts" (
	"id" varchar(191) PRIMARY KEY NOT NULL,
	"slug" varchar(191) NOT NULL,
	"title" text NOT NULL,
	"excerpt" text NOT NULL,
	"content" text NOT NULL,
	"ai_workspace" text,
	"cover_image" text NOT NULL,
	"author_name" varchar(255) NOT NULL,
	"published_at" timestamp(6) with time zone,
	"status" varchar(50) DEFAULT 'draft' NOT NULL,
	"featured" boolean DEFAULT false NOT NULL,
	"created_at" timestamp(6) with time zone,
	"updated_at" timestamp(6) with time zone,
	CONSTRAINT "blog_posts_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "case_studies" (
	"id" varchar(191) PRIMARY KEY NOT NULL,
	"slug" varchar(191) NOT NULL,
	"title" text NOT NULL,
	"category" varchar(255) NOT NULL,
	"category_id" bigint,
	"summary" text NOT NULL,
	"hero_image" text NOT NULL,
	"published_at" timestamp(6) with time zone,
	"status" varchar(50) DEFAULT 'draft' NOT NULL,
	"problem" text NOT NULL,
	"solution" text NOT NULL,
	"created_at" timestamp(6) with time zone,
	"updated_at" timestamp(6) with time zone,
	CONSTRAINT "case_studies_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "case_study_outcomes" (
	"id" varchar(191) PRIMARY KEY NOT NULL,
	"case_study_id" varchar(191) NOT NULL,
	"content" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "case_study_seo" (
	"id" varchar(191) PRIMARY KEY NOT NULL,
	"case_study_id" varchar(191) NOT NULL,
	"meta_title" text,
	"meta_description" text,
	"keywords" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "case_study_seo_case_study_id_unique" UNIQUE("case_study_id")
);
--> statement-breakpoint
CREATE TABLE "case_study_tech_stacks" (
	"id" varchar(191) PRIMARY KEY NOT NULL,
	"case_study_id" varchar(191) NOT NULL,
	"content" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"name" varchar(255) NOT NULL,
	"slug" varchar(255) NOT NULL,
	"type" varchar(50) NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp(6) with time zone,
	"updated_at" timestamp(6) with time zone,
	CONSTRAINT "categories_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "service_seo" (
	"id" varchar(191) PRIMARY KEY NOT NULL,
	"service_id" varchar(191) NOT NULL,
	"keywords" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "service_seo_service_id_unique" UNIQUE("service_id")
);
--> statement-breakpoint
CREATE TABLE "services" (
	"id" varchar(191) PRIMARY KEY NOT NULL,
	"category" varchar(255) NOT NULL,
	"category_id" bigint,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"icon" varchar(255) NOT NULL,
	"color" varchar(100) NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp(6) with time zone,
	"updated_at" timestamp(6) with time zone
);
--> statement-breakpoint
ALTER TABLE "blog_post_seo" ADD CONSTRAINT "blog_post_seo_blog_post_id_blog_posts_id_fk" FOREIGN KEY ("blog_post_id") REFERENCES "public"."blog_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blog_post_tags" ADD CONSTRAINT "blog_post_tags_blog_post_id_blog_posts_id_fk" FOREIGN KEY ("blog_post_id") REFERENCES "public"."blog_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_studies" ADD CONSTRAINT "case_studies_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_study_outcomes" ADD CONSTRAINT "case_study_outcomes_case_study_id_case_studies_id_fk" FOREIGN KEY ("case_study_id") REFERENCES "public"."case_studies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_study_seo" ADD CONSTRAINT "case_study_seo_case_study_id_case_studies_id_fk" FOREIGN KEY ("case_study_id") REFERENCES "public"."case_studies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_study_tech_stacks" ADD CONSTRAINT "case_study_tech_stacks_case_study_id_case_studies_id_fk" FOREIGN KEY ("case_study_id") REFERENCES "public"."case_studies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_seo" ADD CONSTRAINT "service_seo_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "blog_post_tags_blog_post_id_index" ON "blog_post_tags" USING btree ("blog_post_id");--> statement-breakpoint
CREATE INDEX "blog_posts_status_published_at_index" ON "blog_posts" USING btree ("status","published_at");--> statement-breakpoint
CREATE INDEX "case_studies_status_published_at_index" ON "case_studies" USING btree ("status","published_at");--> statement-breakpoint
CREATE INDEX "case_study_outcomes_case_study_id_index" ON "case_study_outcomes" USING btree ("case_study_id");--> statement-breakpoint
CREATE INDEX "case_study_tech_stacks_case_study_id_index" ON "case_study_tech_stacks" USING btree ("case_study_id");--> statement-breakpoint
CREATE INDEX "services_is_active_sort_order_index" ON "services" USING btree ("is_active","sort_order");
