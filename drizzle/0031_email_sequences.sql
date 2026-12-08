ALTER TABLE "email_log" ADD COLUMN "ref" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "email_log" DROP CONSTRAINT "email_log_user_id_kind_pk";--> statement-breakpoint
ALTER TABLE "email_log" ADD CONSTRAINT "email_log_user_id_kind_ref_pk" PRIMARY KEY("user_id","kind","ref");--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "started_at" timestamp with time zone;
-- email_log.ref: episódio da sequência ('' = uma vez por usuário, como o cart recovery já existente).
-- subscriptions.started_at: preenchido pelo syncSubscription; linhas antigas ficam nulas até o próximo evento da assinatura.
