CREATE TABLE "menu_role" (
	"menuId" bigint NOT NULL,
	"roleId" bigint NOT NULL,
	CONSTRAINT "menu_role_menuId_roleId_pk" PRIMARY KEY("menuId","roleId")
);
--> statement-breakpoint
CREATE TABLE "menus" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"parentId" bigint,
	"permissionId" bigint,
	"title" text NOT NULL,
	"slug" text NOT NULL,
	"route" text,
	"url" text,
	"icon" text,
	"sortOrder" integer DEFAULT 0 NOT NULL,
	"isActive" boolean DEFAULT true NOT NULL,
	CONSTRAINT "menus_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "menu_role" ADD CONSTRAINT "menu_role_menuId_menus_id_fk" FOREIGN KEY ("menuId") REFERENCES "public"."menus"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_role" ADD CONSTRAINT "menu_role_roleId_roles_id_fk" FOREIGN KEY ("roleId") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menus" ADD CONSTRAINT "menus_parentId_menus_id_fk" FOREIGN KEY ("parentId") REFERENCES "public"."menus"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menus" ADD CONSTRAINT "menus_permissionId_permissions_id_fk" FOREIGN KEY ("permissionId") REFERENCES "public"."permissions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "menus_parentId_sortOrder_index" ON "menus" USING btree ("parentId","sortOrder");