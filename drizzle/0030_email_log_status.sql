ALTER TABLE "email_log" ADD COLUMN "status" text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "email_log" ADD COLUMN "attempted_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
-- Linhas anteriores à coluna: com resend_id foram enviadas; sem ele foram puladas (não há como saber se havia envio em curso).
UPDATE "email_log" SET "status" = CASE WHEN "resend_id" IS NOT NULL THEN 'sent' ELSE 'skipped' END;
