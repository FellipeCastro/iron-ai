-- Banco local (docker compose e CI). Roda uma vez, quando o volume do Postgres é criado
-- (/docker-entrypoint-initdb.d). O CI sobe o mesmo compose, com um volume novo a cada execução.
--
-- Imita o Neon: a role dona dos bancos NÃO é superusuário (como o `neondb_owner`). Assim o RLS, os GRANTs e o
-- `GRANT ... TO CURRENT_USER` das migrações (0027, 0033) se comportam como em produção. Com CREATEROLE, a role
-- cria `app_runtime`/`app_bot` e, como criadora, recebe o ADMIN OPTION que esses GRANTs exigem (Postgres 16+).
-- O superusuário `postgres` fica só para o proxy HTTP do Neon, que lê `pg_authid` para autenticar.
--
-- Senha fixa e pública de propósito: o banco só existe na máquina de quem roda e no runner do CI.
--
-- scram_iterations = 1: o proxy confere a senha a cada consulta HTTP, e as 4096 iterações padrão somavam uns 25 ms em
-- cada uma. O número fica gravado no hash da senha e só pesa contra força bruta, que não importa numa senha pública.
SET scram_iterations = 1;
CREATE ROLE iron_owner LOGIN CREATEROLE CREATEDB PASSWORD 'iron';
RESET scram_iterations;

-- Dois bancos no mesmo servidor: o de desenvolvimento e o da suíte de integração (que apaga tudo a cada execução).
-- Cada um é acessado por um hostname próprio (db.localtest.me e test.localtest.me), o que mantém as travas de
-- tests/integration/env.ts funcionando sem mudança.
CREATE DATABASE iron_dev OWNER iron_owner;
CREATE DATABASE iron_test OWNER iron_owner;

-- Tabela que o proxy do Neon consulta (lista de IPs liberados; vazia = todos), no banco `postgres`, fora dos bancos
-- do app. O próprio proxy tenta criá-la ao subir, mas no CI ele pode subir antes do Postgres aceitar conexões.
CREATE SCHEMA IF NOT EXISTS neon_control_plane;
CREATE TABLE IF NOT EXISTS neon_control_plane.endpoints (endpoint_id VARCHAR(255) PRIMARY KEY, allowed_ips VARCHAR(255));
