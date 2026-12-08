# Recuperação de carrinho por e-mail (Resend)

## Contexto
Usuários criam conta no Clerk (o webhook `user.created` grava uma linha em `users`), caem em `/assinar` e saem sem pagar. Hoje não há nenhum envio de e-mail no projeto, e o e-mail não fica no banco: ele vive só no Clerk (ver `ensureCustomer` em [lib/services/billing.ts](lib/services/billing.ts)). O objetivo é uma sequência automática de e-mails via Resend que leva esses leads de volta ao `/assinar`, para de enviar assim que a pessoa assina e respeita o descadastro.

**Decisões adotadas (padrões recomendados, ajustáveis):**
- 3 e-mails: **1h**, **24h** e **72h** após o cadastro.
- Sem cupom (dá para adicionar depois no 3º e-mail).
- Leads antigos: quem tem entre 72h e 30 dias de cadastro recebe **só o 3º e-mail, uma vez**. Mais de 30 dias: ignorado. Isso sai da própria regra (abaixo), sem caso especial.

## Quem é lead
`users` com `complimentary = false`, **sem linha em `subscriptions`** (qualquer status: quem já teve assinatura cancelada é churn, não carrinho), `created_at` entre agora−30d e agora−1h, sem opt-out. Antes de cada envio, conferir de novo com `userHasAccess` ([lib/services/access.ts](lib/services/access.ts)) e a ausência de assinatura, para não mandar e-mail a quem acabou de pagar.

## Regra da sequência (função pura)
`lib/engine/cart-recovery.ts` → `dueStep(ageMs, sentSteps): 1 | 2 | 3 | null`
- Etapa devida = a maior etapa cujo atraso já passou (1h→1, 24h→2, 72h→3); idade > 30d → `null`.
- Envia só se nenhuma etapa ≥ a devida já foi enviada. Etapas perdidas (task parada, lead antigo) são puladas, nunca enviadas em rajada.
- Sem banco, rede ou `Date.now()` (regra de `lib/engine/`). Testes em `tests/engine/cart-recovery.test.ts`.

## Mudanças

### 1. Banco ([db/schema.ts](db/schema.ts) + `npm run db:generate`)
- Nova tabela `email_log` (padrão do `reportLog`): `userId` (FK cascade), `kind` (`"cart_1" | "cart_2" | "cart_3"`), `sentAt`, `resendId` (nullable). PK `(userId, kind)` = claim contra envio duplo. `.enableRLS()`.
- Coluna `users.marketing_opt_out_at timestamp null`.
- Conferir as migrações de grants/RLS (`0011_least_privilege_grants.sql`, `0027_app_runtime_membership.sql`) e replicar os grants para a nova tabela/coluna no mesmo padrão.

### 2. Cliente Resend
- `npm i resend`.
- `lib/email/client.ts`: `sendEmail({ to, subject, html, text, headers, idempotencyKey })` usando `requireEnv("RESEND_API_KEY")` e `EMAIL_FROM` (ex.: `Iron AI <contato@seudominio>`). Passar `idempotencyKey: \`cart-${userId}-${step}\`` (Resend aceita, 24h) — chave de ids internos, nunca e-mail.
- Classe `EmailError` com `isPermanent` (422/endereço inválido) vs transitório (429/5xx), como `TelegramError`.

### 3. Templates pt-BR
`lib/email/templates.ts`: `cartRecoveryEmail(step, { firstName, subscribeUrl, unsubscribeUrl }) → { subject, html, text }`. HTML simples inline (sem react-email), com logo, um CTA para `${siteUrl()}/assinar?utm_source=email&utm_medium=cart_recovery&utm_campaign=step_N`, preços de [lib/pricing.ts](lib/pricing.ts) e rodapé com link de descadastro. Copy:
1. (1h) "Falta um passo para ativar seu Iron AI" — lembrete direto.
2. (24h) benefício: registrar treino em texto livre no Telegram, progressão automática.
3. (72h) último aviso, plano anual em destaque.
Texto sempre de template (nunca LLM), como no resto do produto. Usar a skill `copywriting` ao redigir.

### 4. Descadastro
- `lib/email/unsubscribe.ts`: token = HMAC-SHA256(`userId`) com `EMAIL_UNSUBSCRIBE_SECRET`; `verify` com `timingSafeEqual`.
- `app/api/email/unsubscribe/route.ts`:
  - `POST` (one-click RFC 8058, exigido por Gmail/Yahoo) → seta `marketing_opt_out_at`, 200.
  - `GET` → página simples "Você não receberá mais esses e-mails" (ou redireciona para uma página estática) e também grava.
- Headers em todo envio: `List-Unsubscribe: <https://.../api/email/unsubscribe?u=...&t=...>` e `List-Unsubscribe-Post: List-Unsubscribe=One-Click`.
- Rota pública: [proxy.ts](proxy.ts) não bloqueia (cada rota se protege), então basta não chamar `auth.protect()`.

### 5. Task agendada `trigger/cart-recovery.ts`
Carregar a skill `trigger-authoring-tasks` antes. Modelo: [trigger/reports.ts](trigger/reports.ts).
- `schedules.task({ id: "cart-recovery", cron: "10 * * * *", machine: "micro", maxDuration: 300 })`.
- Query dos leads (left join `subscriptions` onde `subscriptions.userId is null`) + `email_log` enviados.
- Para cada lead com `dueStep` ≠ null:
  1. Rechecar acesso/assinatura.
  2. Claim: `insert email_log ... onConflictDoNothing().returning()`; se vazio, pula.
  3. Buscar e-mail/nome no Clerk. Para reduzir chamadas, `clerk.users.getUserList({ userId: [...ids], limit: 100 })` em lote antes do laço. Usar `createClerkClient({ secretKey })` de `@clerk/backend` (a task roda fora do Next; conferir se o pacote já vem com `@clerk/nextjs`). Usuário inexistente no Clerk → mantém o claim e pula.
  4. `sendEmail`; salvar `resendId`.
  5. Falha transitória → apaga o claim (retenta na próxima hora). Permanente → mantém o claim.
  6. Respeitar o limite do Resend (2 req/s no plano padrão): pausa ~600ms entre envios.
- Logs só com `user_id`, `step` e contadores — **sem e-mail nem nome** (regra de Sentry sem PII).
- Retornar `{ sent, skipped, failed }`, como `reports`.

### 6. Documentação e conformidade
- README: novas variáveis `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_UNSUBSCRIBE_SECRET` (também no Trigger.dev prod e na Vercel); descrever a task `cart-recovery` junto de `tick`/`periodic-reports`; passo de verificar o domínio no Resend (SPF/DKIM/DMARC).
- AGENTS.md: linha da task no mapa do projeto.
- [app/(legal)/privacidade/page.tsx](app/(legal)/privacidade/page.tsx): informar que o e-mail é usado para lembretes de conclusão do cadastro, com opção de descadastro, e citar o Resend como operador.

## Arquivos
Novos: `lib/engine/cart-recovery.ts`, `lib/email/{client,templates,unsubscribe}.ts`, `trigger/cart-recovery.ts`, `app/api/email/unsubscribe/route.ts`, `drizzle/0028_*.sql`, `tests/engine/cart-recovery.test.ts`, `tests/integration/17-cart-recovery.test.ts`.
Alterados: `db/schema.ts`, `package.json`, `README.md`, `AGENTS.md`, página de privacidade, possivelmente `tests/integration/helpers/mocks.ts` (mock do Resend).

## Verificação
1. `npm run lint && npm run typecheck && npm test` e `npm run db:check`.
2. Teste unitário de `dueStep`: idades 30min/2h/25h/80h/31d, etapas já enviadas, etapas puladas.
3. Teste de integração `17-cart-recovery` (padrão de `16-crons`, `runTask` com `payload.timestamp`, Resend mockado): lead novo recebe etapa 1; rodar de novo não reenvia; quem tem assinatura ou `complimentary` não recebe; opt-out não recebe; lead de 10 dias recebe só a etapa 3; erro transitório libera o claim; POST de descadastro com token inválido → 400, válido → grava.
4. Manual: `npm run trigger:dev`, criar conta de teste sem pagar, disparar a task pelo dashboard do Trigger.dev com timestamp ajustado e conferir o e-mail recebido, o link para `/assinar` e o botão "Cancelar inscrição" do Gmail.
