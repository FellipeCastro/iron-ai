CREATE TABLE "deleted_clerk_users" (
	"clerk_id" text PRIMARY KEY NOT NULL,
	"deleted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "deleted_clerk_users" ENABLE ROW LEVEL SECURITY;