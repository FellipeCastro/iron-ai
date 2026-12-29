# 🏋️‍♂️ Iron AI

Um contato inteligênte que organiza os seus treinos. Para quem treina musculação e quer parar de anotar série em planilha, é só mandar mensagem em linguagem natural e o contato registra, calcula a próxima meta, lembra do treino e mostra a evolução. O canal da conversa é o Telegram, e o site Next.js entrega painel, treinos, histórico e gráficos de evolução.

## 🛠️ Stack Tecnológica

### Core & Frontend
- **Framework:** Next.js 16 com React 19
- **Estilização:** Tailwind CSS 4 com design tokens em `app/globals.css`
- **Componentes:** shadcn/ui, ícones Lucide e toasts com Sonner
- **Gráficos:** componentes próprios em SVG (linha, barra, sparkline)
- **Drag and drop:** dnd-kit (edição da rotina)

### IA & Backend
- **LLM:** OpenAI (`gpt-5.4-mini` por padrão, com fallback para `gpt-5.5`) via SDK `openai`
- **Validação:** Zod 4 (Structured Outputs com `responses.parse`)
- **Jobs em background:** Trigger.dev 4 (processamento do bot, lembretes e limpeza agendada)
- **Banco de dados:** Neon (Postgres serverless) com Drizzle ORM
- **Autenticação:** Clerk
- **E-mail:** Resend (API REST, sem SDK)
- **Pagamentos:** Stripe (Checkout, Customer Portal e webhooks)
- **Observabilidade:** Sentry, sem PII, e Vercel Analytics
- **Testes:** Vitest

## ⚡ Módulos do Produto

A plataforma é dividida em módulos, cada um com responsabilidade única:

### 1. Contato de Treino (Telegram)
O registro do treino acontece na conversa.

- **Texto livre:** entende "supino 3x10 20kg", correções e remoção de séries.
- **Mensagens de voz:** áudios de até 60 s são transcritos (`gpt-4o-mini-transcribe`) e seguem o mesmo caminho do texto; a transcrição nunca é devolvida ao usuário, só a intenção interpretada.
- **Confirmação inteligente:** com baixa confiança (< 0,7) ou exercício ambíguo, o contato pergunta com botões e não grava nada antes.
- **Atalho sem LLM:** mensagens simples são resolvidas por regra, sem custo de modelo (`FAST_PATH`).
- **Comandos:** `/treino`, `/terminei`, `/semana` e `/ajuda`.

### 2. Motor de Progressão
Código puro, sem I/O, coberto por testes.

- **Progressão 6→12:** +1 rep a cada treino; ao chegar em 12, sobe a carga e volta para 6.
- **Recordes:** maior carga e melhor série em cada carga.
- **Estagnação:** detecta 3 sessões sem progresso.
- **Rodízio:** define o próximo treino (A→B→C) e fecha sessões paradas há 90 minutos.
- **Log imutável:** correções anulam a série antiga e gravam uma nova; as metas são recalculadas do histórico inteiro.

### 3. Painel Web
- **Dashboard:** próximo treino, metas, recordes e métricas.
- **Rotina:** edição dos dias e exercícios, com catálogo pt-BR de 94 exercícios e aliases.
- **Histórico e gráficos:** evolução por exercício e por grupo muscular.
- **Configurações:** horário do lembrete, dias de treino, incremento de carga e fuso horário.

### 4. Lembretes e Relatórios
- **Lembretes:** enviados no dia e horário de cada usuário, só para quem tem assinatura ativa e nenhuma sessão aberta.
- **Resumos:** gerados ao fechar a sessão.
- **Relatórios:** por exercício e por grupo, em texto no Telegram com link para o site.

### 5. Assinatura
- **Teste grátis de 14 dias** (`TRIAL_DAYS` em `lib/pricing.ts`), nos dois planos: o cartão é cadastrado no Checkout, nada é cobrado no dia e o Stripe cobra o plano sozinho no 15º dia. Um teste por conta: só quem nunca teve assinatura, nem no banco nem no Stripe (`lib/services/trial.ts`, decidido no servidor dentro da trava do checkout). Cancelar durante o teste não cobra nada.
- **Primeira cobrança recusada:** o acesso é cortado na hora, sem os 7 dias de carência das renovações (`hasAccess`). Pagou a fatura em aberto, o acesso volta.
- **Planos:** R$ 14,90/mês ou R$ 139,90/ano (à vista, sem parcelamento e sem fidelidade). Contas que já tiveram assinatura pagam na hora.
- **Painel do Stripe (sem código):** em Billing > Subscriptions, falha de pagamento no fim do teste deixa a assinatura `past_due` com novas tentativas (padrão); ligue o e-mail de aviso antes do fim do teste; no Customer Portal, deixe o cancelamento habilitado (vale também durante o teste).
- **Customer Portal:** cancelamento, troca de plano, cartão e faturas.
- **Controle de risco:** disputa aberta ou reembolso total cancelam a assinatura na hora.

## 🏗️ Arquitetura de IA

Para evitar alucinações e dados corrompidos, o modelo nunca escreve a resposta final nem decide a carga do próximo treino. O fluxo é:

1. **Schema Definition:** as intenções possíveis (registrar série, corrigir, apagar, finalizar) são definidas com Zod, como uma união discriminada.
2. **Generation:** o modelo é forçado a responder no schema via Structured Outputs, com reasoning desligado.
3. **Validation:** a saída é validada com Zod e cruzada com o catálogo de exercícios por nome e alias.
4. **Execution:** o motor determinístico grava a série, recalcula metas e recordes, e a resposta sai de um template pt-BR.

```
Telegram → POST /api/telegram/webhook   valida o secret, aplica os limites (60 msgs/dia, 1.000/mês), enfileira
        → task telegram-handle-update    1 run por update_id (idempotencyKey), 1 por usuário por vez (concurrencyKey)
            → lib/ai/fast-parse.ts        atalho sem LLM para mensagens simples (FAST_PATH)
            → OpenAI responses.parse      Structured Outputs (Zod estrito, lib/ai/schemas.ts): só interpreta
            → lib/engine                  progressão 6→12, recordes, sessão, rodízio
            → lib/telegram/render.ts      toda resposta é template pt-BR
```

### Tarefas agendadas
- **`tick`** (a cada 15 min): fecha sessões paradas há 90 min e envia os lembretes.
- **`release-reservations`** (a cada 15 min): libera reservas de orçamento de IA que ficaram presas (processo que morreu ou liberação que falhou). Roda separada do `tick` para que uma falha em uma não afete a outra.
- **`periodic-reports`** (de hora em hora): no domingo, a partir das 18h no fuso de cada usuário, envia o resumo da semana (segunda a domingo) com séries por grupo muscular, todos os recordes e a variação da carga total em relação à semana anterior. No primeiro domingo do mês envia também o resumo do mês anterior. Só para quem tem acesso ativo; semanas sem treino não geram mensagem.
- **`cart-recovery`** (de hora em hora, no minuto 10): e-mails (Resend) para quem criou conta e nunca assinou, 1h, 24h e 72h após o cadastro, com link para `/assinar`. Etapas perdidas são puladas (quem tem entre 72h e 30 dias de conta recebe só a última); contas com mais de 30 dias, com assinatura em qualquer status, cortesia ou descadastradas não recebem. Cada e-mail traz o descadastro em um clique (`List-Unsubscribe`, rota `/api/email/unsubscribe`).
- **`lifecycle-emails`** (de hora em hora, no minuto 40), para clientes:
  - **Ativação**: assinou (`trialing`/`active`) e não conectou o Telegram. 1h, 24h e 72h após o início da assinatura, com link para o painel. E-mail de serviço: sem descadastro, enviado mesmo para quem se descadastrou do marketing.
  - **Inatividade**: assinante (ou cortesia) com Telegram conectado e sem treino há 7, 14 e 21 dias (contados do último treino, ou do vínculo se nunca treinou), com o próximo treino da rotina e link para o bot. Marketing: respeita o descadastro e traz o link. Treinar de novo encerra a sequência; a próxima pausa recomeça do zero.
  - **Pagamento recusado**: assinatura `past_due`, logo que a renovação falha e de novo após 4 dias (dentro da carência de 7), com link para a fatura em aberto (ou para as configurações). E-mail de serviço. Se as notificações de pagamento recusado do próprio Stripe estiverem ligadas (Settings → Billing → Subscriptions and emails), desligue-as para não duplicar.
- **`purge`** (diário, às 4h de Brasília): apaga o texto bruto das mensagens após 30 dias, tokens do Telegram vencidos (os usados assim que vencem, os demais um dia depois), contadores e logs de lembretes/relatórios com mais de 90 dias, eventos do Stripe após 90 dias (menos os não concluídos que ainda podem ser recuperados) e registros de idempotência após 1 dia.
- **`stripe-event-recovery`** (de hora em hora): reenfileira eventos do Stripe recebidos há mais de 15 minutos e ainda não concluídos.

### Campanha de reativação (`winback-campaign`, manual)
Campanha única para todas as contas (login feito) que nunca assinaram. Não tem cron: cada etapa é disparada no Trigger.dev (ambiente **prod** → Tasks → `winback-campaign` → Test).

| Etapa | E-mail | Datas aceitas | Quem recebe |
|---|---|---|---|
| 1 | Pergunta | 22 a 29/12 | todos os leads; quem já recebeu o último e-mail da recuperação (`cart_3`) lê uma frase a mais |
| 2 | Teste grátis de 14 dias | 4 e 5/1 | todos os leads |
| 3 | Encerramento (lembra do teste grátis) | 7 a 9/1 | todos os leads |

A etapa 2 leva para `/assinar`, onde o teste grátis do próprio site começa. **O teste grátis precisa estar em produção (site e Trigger.dev) antes de 4/1**; se não estiver, não dispare a etapa 2.

Quem já teve assinatura (mesmo cancelada ou em teste grátis), tem cortesia ou se descadastrou fica fora. Quem está no meio da recuperação automática recebe os dois e-mails.

1. Simule: `{ "step": 1 }`. A saída lista quem receberia (ids internos e da Clerk), sem enviar.
2. Envie: `{ "step": 1, "dryRun": false }`. Repetir não reenvia. Se `failed` for maior que 0, rode de novo depois de 15 minutos e em até 23 horas.
3. Nas etapas 2 e 3, passe quem já respondeu: `"exclude": ["user_..."]` (o id está na Clerk, em Users).

Não há mais cortesia manual: a oferta é o teste grátis do site. Quem já recebeu cortesia antes continua com direito ao teste, porque nunca teve assinatura.

### Voltar a versão do Trigger.dev
**Antes de voltar o Trigger.dev para uma versão sem a `stripe-event-recovery`:** o `purge` antigo apaga todo evento do Stripe com mais de 90 dias, inclusive os não concluídos, e a migração não impede isso. Veja se há algum perto do prazo:

```sql
select * from stripe_events where processed_at is null and work is not null and received_at < now() - interval '80 days';
```

Se houver, conclua-os antes de voltar (corrija a causa e espere a próxima hora) ou exporte essas linhas com `\copy` e insira-as de novo quando a versão nova voltar.

Além das agendadas, há tasks disparadas pelo app: `telegram-handle-update`, `stripe-event`, `clerk-user-created|updated|deleted`, `close-inactive-session` e `rebuild-targets` (recalcula as metas a partir do histórico).

### Controle de custos
- Cada chamada é registrada em `ai_usage` (global) e `ai_usage_user` (por usuário), com o preço do modelo que respondeu.
- Tetos diários global, por usuário e para o modelo de fallback, mais limites de mensagens por dia e por mês.
- Para avaliar outro modelo com mensagens reais: `npm run ai:export-golden`, revise `scripts/golden/golden.json` à mão e rode `npm run ai:eval -- <modelo> --fast`.

## 🚀 Como Rodar Localmente

Há dois caminhos: **com Docker** (só o Docker Desktop instalado; banco local, sem branch do Neon) ou **sem Docker** (Node, ngrok e Stripe CLI instalados na máquina e uma branch do Neon). Nos dois, as contas externas continuam necessárias: Clerk, Stripe, OpenAI, Telegram e Trigger.dev.

### Rodando com Docker

Requer o [Docker Desktop](https://www.docker.com/products/docker-desktop/) (no Windows, com o backend WSL 2). O `docker-compose.yml` sobe:

| Serviço | O que faz |
|---|---|
| `postgres` | Postgres 17 com dois bancos: `iron_dev` (host `db.localtest.me`) e `iron_test` (host `test.localtest.me`, usado pelos testes de integração). A role dona (`iron_owner`) não é superusuário, como no Neon (`docker/postgres/init.sql`). |
| `neon-proxy` | Proxy HTTP compatível com o Neon na porta 4444. O driver `neon-http` não fala o protocolo do Postgres; `db/neon-local.ts` manda as consultas de hosts `*.localtest.me` para esse proxy. Hosts de produção não mudam. |
| `migrate` | Roda `npm run db:setup` (migrações e catálogo) a cada `up` e termina. |
| `app` | `npm run dev` em http://localhost:3000, com hot reload. |
| `trigger`, `stripe`, `ngrok` | Só com `--profile full`: worker do Trigger.dev, Stripe CLI e túnel do ngrok. |

```bash
cp .env.example .env              # preencha as chaves do Clerk e as demais
docker compose up                 # banco + migrações + app em http://localhost:3000
docker compose --profile full up  # + Trigger.dev, Stripe CLI e ngrok
docker compose run --rm app npm run telegram:webhook -- https://<seu-dominio>.ngrok-free.app   # o mesmo NGROK_DOMAIN do .env
docker compose run --rm app npm run db:seed-demo -- <clerk_user_id>
docker compose run --rm app npm run test:integration   # testes de integração no banco iron_test
docker compose down -v            # para tudo e apaga também o banco local
```

- **Banco:** os containers sempre usam o Postgres local, mesmo que o `.env` aponte para o Neon. O `localtest.me` é um domínio público que resolve qualquer subdomínio para `127.0.0.1`, e as portas 5432 e 4444 ficam publicadas no `localhost`: com o compose no ar, os comandos `npm` rodados fora do Docker também alcançam o banco local pela mesma URL (`DATABASE_URL` do `.env.example`). Sem internet, adicione `127.0.0.1 db.localtest.me test.localtest.me` ao arquivo `hosts`.
- **`--profile full`:** preencha também `TRIGGER_ACCESS_TOKEN` (Trigger.dev → Account → Personal Access Tokens; o login pelo navegador não funciona dentro do container), `NGROK_AUTHTOKEN` e `NGROK_DOMAIN` (o domínio fixo grátis, sem `https://`; veja [ngrok](#ngrok)). O segredo do Stripe aparece em `docker compose logs stripe`: copie o `whsec_...` para `STRIPE_WEBHOOK_SECRET` e reinicie o app (`docker compose restart app`). O inspetor do ngrok fica em http://localhost:4040. Os webhooks do Clerk e do Telegram são configurados como no passo 6 abaixo, usando o domínio do ngrok.
- **Dependências:** o `node_modules` dos containers fica num volume próprio (binários de Linux). Quando o `package-lock.json` muda, o `npm ci` roda sozinho no próximo `up`. Se mudar o `Dockerfile.dev`, rode `docker compose build`.
- **Hot reload:** a pasta do projeto é montada no container e o Next usa polling (`NEXT_POLL_INTERVAL_MS`), porque o Docker Desktop não repassa os eventos de arquivo do Windows/macOS. Se ficar lento, o caminho sem Docker é mais rápido.

### Sem Docker: pré-requisitos

Além do **Node.js** (22 ou mais recente, veja `.nvmrc`) e do **Git**, o ambiente local usa duas ferramentas de linha de comando que **não** vêm com o `npm install`: o **ngrok** (túnel público para os webhooks do Clerk e do Telegram) e o **Stripe CLI** (encaminha os webhooks do Stripe). Se o terminal mostrar `'ngrok' não é reconhecido como um comando interno...` ou o mesmo erro com `stripe`, a ferramenta não está instalada ou o terminal foi aberto antes da instalação.

#### ngrok

1. **Crie uma conta grátis** em [dashboard.ngrok.com/signup](https://dashboard.ngrok.com/signup).
2. **Instale:**
   ```bash
   # Windows (Microsoft Store, versão sempre atualizada)
   winget install ngrok -s msstore

   # macOS
   brew install ngrok

   # Linux: veja https://ngrok.com/download
   ```
   Sem winget, baixe o `.zip` em [ngrok.com/download](https://ngrok.com/download), extraia o `ngrok.exe` numa pasta (ex.: `C:\tools\ngrok`) e adicione essa pasta ao `PATH` (Iniciar → "Editar as variáveis de ambiente do sistema" → Variáveis de Ambiente → `Path` → Novo).
3. **Feche e abra o terminal de novo** para ele enxergar o novo `PATH`, e confira:
   ```bash
   ngrok version
   ```
4. **Conecte o ngrok à sua conta** com o authtoken de [dashboard.ngrok.com/get-started/your-authtoken](https://dashboard.ngrok.com/get-started/your-authtoken) (só precisa fazer uma vez):
   ```bash
   ngrok config add-authtoken <seu-authtoken>
   ```
5. **(Recomendado) Use o domínio fixo grátis.** Em [dashboard.ngrok.com/domains](https://dashboard.ngrok.com/domains) a conta grátis tem um domínio estático (ex.: `nome-aleatorio.ngrok-free.app`). Com ele a URL não muda entre execuções, então os webhooks do Clerk e do Telegram só precisam ser configurados uma vez:
   ```bash
   ngrok http 3000 --url=https://<seu-dominio>.ngrok-free.app
   ```
   Sem o domínio fixo, `ngrok http 3000` gera uma URL nova a cada execução.

   Se aparecer erro de versão antiga do agente, rode `ngrok update`.

#### Stripe CLI

1. **Instale:**
   ```bash
   # Windows
   winget install Stripe.StripeCli

   # macOS
   brew install stripe/stripe-cli/stripe

   # Linux: veja https://docs.stripe.com/stripe-cli
   ```
   Sem winget, baixe o `stripe_X.X.X_windows_x86_64.zip` em [github.com/stripe/stripe-cli/releases/latest](https://github.com/stripe/stripe-cli/releases/latest), extraia o `stripe.exe` numa pasta (ex.: `C:\tools\stripe`) e adicione essa pasta ao `PATH`, como no ngrok.
2. **Feche e abra o terminal de novo** e confira:
   ```bash
   stripe version
   ```
3. **Faça login** na conta Stripe onde estão os preços do Iron AI:
   ```bash
   stripe login
   ```
   O comando mostra um código de pareamento e abre o navegador. Confirme que o código é o mesmo e autorize. O login vale por 90 dias. Quando expirar, o `stripe listen` responde com 401 "Expired API Key" e basta rodar `stripe login` de novo.

### Sem Docker: passo a passo

1. **Clone o repositório:**
   ```bash
   git clone https://github.com/FellipeCastro/iron-ai.git
   cd iron-ai
   ```

2. **Instale as dependências e autorize o CLI do Trigger.dev:**
   ```bash
   npm install
   npx trigger.dev@latest login   # abre o navegador para autorizar o CLI
   ```

3. **Configure as variáveis de ambiente.** Crie um arquivo `.env` na raiz (o modelo completo, com comentários, está em `.env.example`: `cp .env.example .env`):
   ```bash
   NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=   # Clerk Dashboard → API Keys
   CLERK_SECRET_KEY=                    # Clerk Dashboard → API Keys
   CLERK_WEBHOOK_SIGNING_SECRET=        # Clerk Dashboard → Webhooks → endpoint → Signing Secret
   DATABASE_URL=                        # Neon → Connection string
   # DATABASE_URL_OWNER=                # (opcional) role dona, só para migrations/drizzle-kit; ver drizzle/0008_app_runtime_role.sql
   TRIGGER_SECRET_KEY=                  # Trigger.dev → API Keys → Development (tr_dev_...)

   NEXT_PUBLIC_SITE_URL=http://localhost:3000   # links enviados pelo bot
   TELEGRAM_BOT_TOKEN=                  # @BotFather → /newbot (use um bot para dev e outro para prod)
   TELEGRAM_BOT_USERNAME=               # nome do bot sem @, para o link t.me/<bot>?start=<token>
   TELEGRAM_WEBHOOK_SECRET=             # 16–256 chars [A-Za-z0-9_-]; ex.: openssl rand -hex 32
   OPENAI_API_KEY=                      # platform.openai.com → API keys

   STRIPE_SECRET_KEY=                   # Stripe → Developers → API keys (sk_test_... em dev; prefira uma chave restrita rk_...)
   STRIPE_WEBHOOK_SECRET=               # whsec_... do `stripe listen` (dev) ou do endpoint de webhook (prod)
   STRIPE_PRICE_MONTHLY=                # price_... do plano mensal (R$ 14,90/mês)
   STRIPE_PRICE_ANNUAL=                 # price_... do plano anual (R$ 139,90/ano, à vista)

   RESEND_API_KEY=                      # Resend → API Keys (permissão "Sending access" basta)
   EMAIL_FROM="Iron AI <contato@seudominio.com>"   # remetente num domínio verificado no Resend
   EMAIL_UNSUBSCRIBE_SECRET=            # assina os links de descadastro; ex.: openssl rand -hex 32
   ```

   <details>
   <summary>Variáveis opcionais</summary>

   ```bash
   OPENAI_PARSER_MODEL=gpt-5.4-mini     # modelo do parser (precisa de Structured Outputs)
   OPENAI_FALLBACK_MODEL=gpt-5.5        # usado se o principal estiver fora do ar
   OPENAI_TRANSCRIBE_MODEL=gpt-4o-mini-transcribe   # transcrição das mensagens de voz
   OPENAI_DAILY_BUDGET_USD=5            # teto global de gasto/dia; acima disso o bot pausa a leitura
   OPENAI_USER_DAILY_BUDGET_USD=0.25    # teto de gasto/dia por usuário
   OPENAI_FALLBACK_DAILY_BUDGET_USD=1   # quanto do teto global o fallback (~7x mais caro) pode gastar/dia
   DAILY_MESSAGE_LIMIT=60               # mensagens de texto por usuário/dia
   MONTHLY_MESSAGE_LIMIT=1000           # mensagens de texto por usuário/mês
   FAST_PATH=shadow                     # atalho sem LLM: off | shadow (compara com o modelo) | on
   OPENAI_PRICE_INPUT_USD_PER_MTOK=1    # estimativa para modelos fora de lib/ai/pricing.ts
   OPENAI_PRICE_CACHED_INPUT_USD_PER_MTOK=0.1
   OPENAI_PRICE_OUTPUT_USD_PER_MTOK=6
   NEXT_PUBLIC_SENTRY_DSN=              # Sentry (sem PII); vazio = desligado
   NEXT_PUBLIC_SENTRY_ENVIRONMENT=      # ex.: production / preview; padrão = NODE_ENV
   SENTRY_AUTH_TOKEN=                   # só no build (Vercel/CI) para enviar source maps
   EMAIL_REPLY_TO=                      # caixa que recebe as respostas aos e-mails (padrão: o próprio EMAIL_FROM)
   EMAIL_SEND_INTERVAL_MS=600           # pausa entre e-mails automáticos (limite do Resend: 2 req/s)
   GOOGLE_ANALYTICS_ID=                 # G-...; vazio = Google Analytics desligado
   GOOGLE_SITE_VERIFICATION=            # token de verificação do Google Search Console
   APP_COMMIT_SHA=                      # só no build: commit devolvido por /api/health (o CI define; padrão VERCEL_GIT_COMMIT_SHA ou "dev")
   NEXT_POLL_INTERVAL_MS=               # liga o polling do hot reload (o docker-compose.yml define; fora do Docker, deixe vazio)
   TRIGGER_ACCESS_TOKEN=                # só no Docker (--profile full) e no deploy do CI: token do CLI do Trigger.dev
   NGROK_AUTHTOKEN=                     # só no Docker (--profile full)
   NGROK_DOMAIN=                        # só no Docker (--profile full): domínio fixo do ngrok, sem https://
   ```
   </details>

4. **Prepare o banco** (migrações + catálogo de exercícios):
   ```bash
   npm run db:setup
   ```

5. **Execute o projeto.** Abra **4 terminais** na raiz, um para cada processo:
   ```bash
   # Terminal 1 — site Next.js (http://localhost:3000)
   npm run dev

   # Terminal 2 — worker do Trigger.dev (executa as tasks em ./trigger)
   npm run trigger:dev

   # Terminal 3 — túnel público para os webhooks do Clerk e do Telegram
   ngrok http 3000 # ou `ngrok http 3000 --url=https://<seu-dominio>.ngrok-free.app`

   # Terminal 4 — encaminha os webhooks do Stripe para o site local
   stripe listen --all-snapshot --forward-to localhost:3000/api/webhooks/stripe
   ```

   O `npm run trigger:dev` roda `npx trigger.dev@4.9.0 dev` com `NODE_OPTIONS=--no-experimental-webstorage`. A versão do CLI deve ser a mesma de `@trigger.dev/sdk` no `package.json`. O ngrok e o Stripe CLI precisam estar instalados antes (veja [Sem Docker: pré-requisitos](#sem-docker-pré-requisitos)).

6. **Aponte os webhooks para o ambiente local:**
   - **Stripe:** o `stripe listen` imprime um segredo `whsec_...`. Coloque em `STRIPE_WEBHOOK_SECRET` e reinicie o `npm run dev`. Esse segredo é sempre o mesmo para a mesma conta e máquina, então só precisa ser copiado uma vez.
   - **Clerk:** no Clerk Dashboard → Webhooks, use `https://<url-do-ngrok>/api/webhooks/clerk` com os eventos `user.created`, `user.updated` e `user.deleted`.
   - **Telegram:** aponte o bot de **dev** para o túnel (repita sempre que a URL do ngrok mudar):
     ```bash
     npm run telegram:webhook -- https://<url-do-ngrok>
     ```
     Com o domínio fixo do ngrok, isso e o webhook do Clerk só precisam ser feitos uma vez.

7. **(Opcional) Popule uma conta de demonstração.** Depois de criar sua conta no site, dê a ela acesso completo, uma rotina de exemplo e ~5 semanas de histórico (o script recusa contas que já têm rotina ou treinos):
   ```bash
   npm run db:seed-demo -- <clerk_user_id>
   ```

### Build de produção local
```bash
npm run build
npm start
```

### Trigger.dev em produção
No Trigger.dev Cloud (ambiente **prod**), cadastre as variáveis usadas pelas tasks: `DATABASE_URL`, `OPENAI_API_KEY`, `TELEGRAM_BOT_TOKEN`, `STRIPE_SECRET_KEY` (chave `live`, usada pela task `stripe-event`), `CLERK_SECRET_KEY`, `RESEND_API_KEY`, `EMAIL_FROM` e `EMAIL_UNSUBSCRIBE_SECRET` (tasks `cart-recovery` e `lifecycle-emails`; o segredo de descadastro tem de ser o mesmo da Vercel, que valida os links), `NEXT_PUBLIC_SITE_URL`, as opcionais da OpenAI e `NEXT_PUBLIC_SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_ENVIRONMENT`. Em dev, o `trigger.dev dev` lê o `.env` local.

### Resend (e-mails de recuperação de carrinho e de ciclo de vida)
No Resend, adicione e verifique o domínio do remetente (Domains → Add Domain) publicando no DNS os registros SPF e DKIM que ele mostra, e crie um registro DMARC (ex.: `_dmarc` TXT `v=DMARC1; p=none; rua=mailto:<seu-email>`). Sem domínio verificado o Resend só entrega para o e-mail da própria conta. Cadastre `RESEND_API_KEY`, `EMAIL_FROM` e `EMAIL_UNSUBSCRIBE_SECRET` na Vercel (a rota de descadastro valida o link) e no Trigger.dev prod (a task envia). Para testar em dev, defina `NEXT_PUBLIC_SITE_URL` com a URL de um túnel HTTPS público para o app local (o "Cancelar inscrição" do Gmail faz um `POST` nela) antes de rodar `npm run trigger:dev`, crie uma conta sem pagar e dispare `cart-recovery` pelo dashboard do Trigger.dev com um `timestamp` 1h depois do cadastro.

### Stripe
Crie no produto do Iron AI um preço recorrente mensal de R$ 14,90 e um anual de R$ 139,90 (em teste e em `live`) e copie os IDs `price_...` para `STRIPE_PRICE_MONTHLY` e `STRIPE_PRICE_ANNUAL`. Os valores em `lib/pricing.ts` precisam bater com os do Stripe (o teste `tests/stripe-prices.test.ts` confere quando `STRIPE_SECRET_KEY` está definida). Ative o Customer Portal no Dashboard. Em dev, teste com o cartão `4242 4242 4242 4242`.

Em produção, crie o endpoint `https://<dominio>/api/webhooks/stripe` com os eventos `customer.subscription.created|updated|deleted`, `checkout.session.completed`, `invoice.paid`, `invoice.payment_failed`, `charge.dispute.created`, `charge.refunded` e `radar.early_fraud_warning.created`. Use as chaves `live` e cadastre as variáveis `STRIPE_*` no host do site.

## 🎨 UI e Design System

A interface usa shadcn/ui (`components/ui/*`) customizado para o visual do Iron AI, mais os blocos do app em `components/app/ui.tsx` (`PageHeader`, `Card`, `StatTile`, `Badge`...).

- **Cores** vêm dos tokens de `app/globals.css` (`text-muted-foreground`, `bg-surface-dark`, `text-brand`...), nunca de classes com hex. Em `lib/clerk-appearance.ts`, use `--clerk-line` e `--clerk-hover` no lugar de `--border` e `--accent`, que o Clerk redefine.
- **Tema claro e escuro:** os valores ficam em `:root` e `.dark` no `globals.css`. O padrão segue o aparelho, e a escolha feita no menu do cabeçalho (no celular, em Configurações) fica no `localStorage` (`lib/theme.ts`, `components/theme/`).
- **Feedback:** toasts com `toast.success()` / `toast.error()` do Sonner e confirmações destrutivas com `ConfirmDialog` (`components/app/confirm-dialog.tsx`).
- **Novo componente:** `npx shadcn@latest add <nome>`. Confira se ele importa `cn` de `@/lib/utils` e se não adicionou `next-themes`, `postcss.config` nem reescreveu o `globals.css` (o Tailwind 4 roda pelo loader do Turbopack em `next.config.ts` e o tema é próprio, em `lib/theme.ts`).

As convenções completas (variantes de `Button`, `Badge`, `Toggle`, raios de borda) estão no `CLAUDE.md`.

## 🗄️ Banco de Dados (Drizzle)

```bash
npm run db:setup      # migrate + seed (primeira execução)
npm run db:generate   # gera migração a partir de db/schema.ts
npm run db:migrate    # aplica migrações pendentes
npm run db:check      # confere a consistência das migrações (roda no CI)
npm run db:push       # aplica o schema direto, sem gerar migração (só para protótipos)
npm run db:seed       # (re)popula o catálogo de exercícios
npm run db:seed-demo -- <clerk_user_id>   # conta de demonstração com histórico
npm run db:studio     # abre o Drizzle Studio
```

Se o login quebrar com erro de coluna inexistente, as migrações novas não foram aplicadas: rode `npm run db:migrate`.

## ✅ Testes e Checagens

```bash
npm run lint
npm run typecheck
npm test                   # vitest (unitários): motor de progressão, sessão, recordes, lembretes
npm run test:integration   # banco real + serviços externos simulados (usa o .env.test)
npm run test:all           # unitários + integração
npm run test:e2e           # navegador, com Clerk e Stripe em modo teste (uma vez antes: npx playwright install chromium)
```

**O padrão local é o Postgres do Docker**, não o Neon: `docker compose up -d postgres neon-proxy` basta (não precisa do app no ar). Nele, até 4 arquivos de teste rodam ao mesmo tempo, cada worker num banco próprio (`iron_test_w1`, `iron_test_w2`...), copiado do `iron_test` migrado e apagado no fim (`tests/integration/worker-db.ts`). Uma branch do Neon serve só para uma checagem pontual: lá a suíte roda em série e leva uns 25 minutos, e o CI já confere o Neon no push na `main`.

Se o volume do Postgres foi criado antes de o `docker/postgres/init.sql` definir `scram_iterations`, rode uma vez o comando abaixo (ou recrie o banco com `docker compose down -v`). Sem ele tudo funciona, mas cada consulta local fica umas 2 vezes mais lenta:

```bash
docker compose exec postgres psql -U postgres -c "SET scram_iterations = 1" -c "ALTER ROLE iron_owner PASSWORD 'iron'"
```

Os testes de integração leem só o `.env.test` (nunca o `.env`) e recriam o schema e fazem `TRUNCATE` nas tabelas a cada execução. O modelo pronto para o Docker está em `.env.test.example` (`cp .env.test.example .env.test`); com ele, rode `docker compose run --rm app npm run test:integration` (ou `npm run test:integration` no host, com o compose no ar). Em `.env.test`:

- `DATABASE_URL`: o banco `iron_test` do compose (`postgres://iron_owner:iron@test.localtest.me:5432/iron_test`). Sem Docker, ou para a checagem pontual, uma branch **descartável do Neon só para execuções locais**, separada da branch usada pelo CI (duas suítes no mesmo banco apagam os dados uma da outra no meio da execução).
- `TEST_DB_HOST`: o host de `DATABASE_URL` (`test.localtest.me` no Docker). A suíte aborta se não for o host de `DATABASE_URL` ou se for o de algum banco em `.env*` (por isso o banco de dev usa outro host, `db.localtest.me`).
- `CI_TEST_DB_HOST`: o host da branch de teste do Neon usada pelo job `integration-neon` do CI (o mesmo do secret `TEST_DATABASE_URL`). Obrigatório fora do CI: a suíte aborta sem ele ou se `DATABASE_URL` apontar para esse host. Sem acesso a essa branch, use o placeholder do `.env.test.example`.
- Só uma execução por vez usa cada banco: a segunda para antes de apagar qualquer coisa e avisa. Se uma execução for interrompida, a trava expira em até 1 minuto (`tests/integration/lock.ts`).
- As demais variáveis exigidas pelo app, com valores falsos (Stripe, Clerk, OpenAI e Telegram são simulados): `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `CLERK_WEBHOOK_SIGNING_SECRET`, `TRIGGER_SECRET_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_ANNUAL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET` e `OPENAI_API_KEY`. A lista completa, com valores de exemplo, está em `.env.test.example`.

O teste no navegador (`e2e/`) usa o mesmo banco do `.env.test` (apagado a cada execução, com a mesma trava) e, do `.env`, só as chaves de **modo teste** do Clerk e do Stripe e os 2 preços; com chave de produção ele para antes de começar. Ele sobe o app na porta 3100, então feche antes o `npm run dev` deste projeto. As contas que cria no Clerk e no Stripe são apagadas no fim de cada teste. Os webhooks não são cobertos: o pagamento entra no app pela volta do checkout. Fica fora do CI.

O CI (`.github/workflows/ci.yml`) roda lint, typecheck, `db:check`, testes unitários, build e testes de integração em cada push na `main` e em cada PR. Os testes de integração (`integration`) usam um Postgres descartável criado para cada execução, atrás do mesmo proxy do Neon do compose: não precisam de secrets (rodam também em PRs de forks) e PRs simultâneos não esperam uns pelos outros. No push na `main`, o job `integration-neon` roda a mesma suíte no Neon de verdade (branch de teste do CI, uma execução por vez) antes de qualquer passo de produção.

### Deploy (CD)

No push na `main`, depois dos testes: `migrate-prod` (migrações no Neon) → `deploy-vercel` → `deploy-trigger`.

- **Environment `production`** (Settings → Environments): restrito à branch `main`, sem revisores (o deploy segue automático). Os secrets de produção ficam nele, não no repositório: `DATABASE_URL_OWNER`, `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` e `TRIGGER_ACCESS_TOKEN`. Também nele, a variável `PRODUCTION_URL` (ex.: `https://seu-dominio.com`). Continuam no repositório: `TEST_DATABASE_URL` (job `integration-neon`) e `STRIPE_TEST_SECRET_KEY` (job `check`).
- **Smoke test e rollback:** o build roda com `APP_COMMIT_SHA` = commit do push. Depois do `vercel deploy --prod`, `scripts/smoke-health.mjs` chama `PRODUCTION_URL/api/health` até 10 vezes, esperando `ok: true` e esse `sha`. Se não confirmar, o job volta a produção para o deployment anterior (`vercel rollback`, registrado antes do deploy) e falha, e o `deploy-trigger` não roda. O rollback automático só existe se o deployment anterior foi registrado: se esse passo falhar (por exemplo, o `vercel inspect` falha), o job só avisa e o deploy segue; se o smoke test falhar depois, a produção fica no deploy novo e é preciso voltar à mão para o deployment anterior (`vercel rollback <deployment>` ou pelo painel da Vercel). O mesmo vale se o job for interrompido entre a publicação e o fim do smoke test. O rollback não desfaz migrações: elas precisam ser compatíveis com o código anterior.
- **`/api/health`** é público: devolve `{ ok: true, sha }` (200) ou `{ ok: false }` (503, erro no Sentry). Só faz `select 1`.
- As actions são fixadas pelo SHA do commit (tag no comentário) e o CLI da Vercel numa versão exata (`vercel@69.8.0`), como o do Trigger.dev. Para atualizar, troque de propósito.

### Avaliação do parser de IA
```bash
npm run ai:export-golden             # exporta mensagens reais para scripts/golden/golden.json
npm run ai:eval -- <modelo> --fast   # avalia um modelo contra o golden set (revise o JSON antes)
```

## 🤝 Contribuição

Pull requests são bem-vindos. Para mudanças maiores, por favor abra uma issue primeiro para discutir o que você gostaria de mudar.
