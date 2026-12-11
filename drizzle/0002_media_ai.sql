CREATE TABLE "ai_configs" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"name" varchar(255) NOT NULL,
	"baseUrl" varchar(255) NOT NULL,
	"encryptedKey" text NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_configs_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "media_redirects" (
	"path" text PRIMARY KEY NOT NULL,
	"blobUrl" text NOT NULL,
	"checksum" varchar(64)
);
