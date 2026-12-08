CREATE TABLE "email_log" (
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resend_id" text,
	CONSTRAINT "email_log_user_id_kind_pk" PRIMARY KEY("user_id","kind")
);
--> statement-breakpoint
ALTER TABLE "email_log" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "marketing_opt_out_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "email_log" ADD CONSTRAINT "email_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
-- email_log é só do servidor (task cart-recovery): sem grant para app_runtime, que não herda acesso (0011).
-- users.marketing_opt_out_at: app_runtime lê (SELECT na tabela), mas não grava (UPDATE só nas colunas da 0011).
