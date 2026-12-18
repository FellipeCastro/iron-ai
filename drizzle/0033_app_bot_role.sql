-- O bot e as tasks por usuário do Trigger.dev rodam como `app_bot` (ver runAsBot em db/client.ts), para que as
-- policies de RLS (0009) valham também fora do site.
-- A role herda os privilégios e as policies da `app_runtime` e soma só o que o bot precisa, sempre nas linhas do próprio
-- usuário. Não amplie a `app_runtime` no lugar disto: ela atende o site, que não pode gravar nestas tabelas.
-- NOLOGIN: ninguém conecta como `app_bot`; a role dona a assume por transação (SET LOCAL ROLE).
-- Roles são do cluster e sobrevivem à recriação do schema: por isso o IF NOT EXISTS.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_bot') THEN
    CREATE ROLE app_bot NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE INHERIT NOREPLICATION NOBYPASSRLS;
  END IF;
END
$$;--> statement-breakpoint
GRANT app_runtime TO app_bot;--> statement-breakpoint
GRANT app_bot TO CURRENT_USER;--> statement-breakpoint

-- applied_updates: marca de que um update do Telegram já gravou séries. Só `finalized_at` muda depois de criada.
GRANT SELECT, INSERT ON "applied_updates" TO app_bot;--> statement-breakpoint
GRANT UPDATE ("finalized_at") ON "applied_updates" TO app_bot;--> statement-breakpoint
CREATE POLICY applied_updates_select_own ON "applied_updates" FOR SELECT TO app_bot USING (user_id = app_user_id());--> statement-breakpoint
CREATE POLICY applied_updates_insert_own ON "applied_updates" FOR INSERT TO app_bot WITH CHECK (user_id = app_user_id());--> statement-breakpoint
CREATE POLICY applied_updates_update_own ON "applied_updates" FOR UPDATE TO app_bot USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());--> statement-breakpoint

-- telegram_links: o bot guarda o passo da conversa. O vínculo (chat_id, user_id) continua sendo do servidor.
GRANT UPDATE ("chat_state") ON "telegram_links" TO app_bot;--> statement-breakpoint
CREATE POLICY telegram_links_update_own ON "telegram_links" FOR UPDATE TO app_bot USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());
