-- O app web assume a role `app_runtime` por transação (SET LOCAL ROLE, ver runAsUser em db/client.ts), para que as
-- policies de RLS (0009) valham nas requisições do usuário. Para isso, a role que roda as migrations (a mesma da
-- DATABASE_URL do app) precisa ser membro de `app_runtime`. Repetir o GRANT só gera um aviso.
GRANT app_runtime TO CURRENT_USER;
