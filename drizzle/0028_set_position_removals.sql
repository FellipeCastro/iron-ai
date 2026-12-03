CREATE TABLE "set_position_removals" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "set_position_removals_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"user_id" uuid NOT NULL,
	"exercise_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "set_position_removals_position_check" CHECK ("set_position_removals"."position" >= 1)
);
--> statement-breakpoint
ALTER TABLE "set_position_removals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "set_position_removals" ADD CONSTRAINT "set_position_removals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "set_position_removals" ADD CONSTRAINT "set_position_removals_exercise_id_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercises"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "set_position_removals_user_exercise_idx" ON "set_position_removals" USING btree ("user_id","exercise_id");--> statement-breakpoint
-- O site grava a remoção (runAsUser) e o servidor a lê ao recalcular metas. Só leitura e inserção, só nas próprias linhas.
CREATE POLICY set_position_removals_select_own ON "set_position_removals" FOR SELECT TO app_runtime USING (user_id = app_user_id());--> statement-breakpoint
CREATE POLICY set_position_removals_insert_own ON "set_position_removals" FOR INSERT TO app_runtime WITH CHECK (user_id = app_user_id());--> statement-breakpoint
GRANT SELECT, INSERT ON "set_position_removals" TO app_runtime;
