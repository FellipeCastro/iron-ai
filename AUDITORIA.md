# Auditoria do Iron AI

Data: 2026-12-18. Commit auditado: `ca25240`. Nenhum arquivo do projeto foi alterado; este relatório é o único arquivo novo.

**Resumo:** não encontrei nenhum achado de risco alto. Preço, acesso e limites são decididos no servidor, o RLS está ligado em todas as tabelas e o checkout aguenta cliques simultâneos. Os problemas reais estão no que acontece quando o processamento de um evento de pagamento falha e em como você é avisado.

## Os 5 achados de maior risco

| # | Achado | Risco | Onde | Etapa |
|---|---|---|---|---|
| 1 | **Os alertas de disputa, reembolso, fraude e cobrança dupla chegam ao Sentry sem nenhum id.** Eles mandam os ids em `extra`, e o filtro de privacidade apaga `extra` de todo evento. Você sabe que houve uma disputa, mas não de quem. Confirmado executando o filtro real, sem enviar nada. | Médio | [trigger/stripe-events.ts:122](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/trigger/stripe-events.ts#L122), [lib/sentry.ts:40](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/lib/sentry.ts#L40) | 4 |
| 2 | **Evento do Stripe que falha 8 vezes não é recuperado sozinho.** O Stripe já recebeu 200 e não reenvia. Nada procura eventos com `processed_at` vazio, e a limpeza de 90 dias apaga também os não processados. Depende de você ver o erro e repetir a execução à mão. | Médio | [trigger/stripe-events.ts:50](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/trigger/stripe-events.ts#L50), [trigger/purge.ts:35](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/trigger/purge.ts#L35) | 4 |
| 3 | **Bot, crons, webhooks e cobrança usam a role dona do banco, que ignora o RLS.** Nesses caminhos, um `where user_id` esquecido expõe dados de outro usuário sem segunda barreira. Não achei nenhum esquecido. | Médio | [db/client.ts:14](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/db/client.ts#L14), [db/client.ts:21](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/db/client.ts#L21) | 2 |
| 4 | **"Adicionar série" no site não tem chave de idempotência.** Se a resposta se perder e o usuário tentar de novo, a série é gravada duas vezes, o que altera recordes e metas. | Médio | [app/(app)/actions.ts:202](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/app/%28app%29/actions.ts#L202), [site-edits.ts:70](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/lib/services/workout/site-edits.ts#L70) | 3 |
| 5 | **Erro cru do banco pode aparecer para o usuário ao salvar a rotina.** A action devolve `err.message`, e o Drizzle põe nela o SQL e os parâmetros da consulta. | Médio | [app/(app)/actions.ts:123](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/app/%28app%29/actions.ts#L123) | 2 |

## Etapa 1: testes

**Ferramenta:** Vitest, com uma configuração para unitários e outra para integração.
**Comando para rodar tudo:** `npm run test:all`.
**Banco separado:** sim. A suíte lê só o `.env.test`, que aponta para uma branch própria do Neon, diferente da do `.env` e da do CI. Ela aborta se os hosts coincidirem.

| Suíte | Resultado |
|---|---|
| Unitários (`npm test`) | 221 passaram, 0 falharam, 1 pulado (só roda quando o CI exige credenciais do Stripe) |
| Integração (`npm run test:integration`) | **350 passaram, 61 falharam** (411 testes, 19 arquivos, 15min35s). As falhas vieram de uma colisão no banco de teste, explicada abaixo |
| Lint, typecheck e `db:check` | sem erros (7 avisos de lint) |

A suíte de integração recria o schema e aplica as migrations **no banco de teste** a cada execução. Nenhuma migration rodou em outro banco. Antes de rodar, conferi que ali só havia 1 usuário, sobra de um teste anterior.

**Por que 61 falharam:** outra execução da mesma suíte, de outra sessão neste computador, usou o banco ao mesmo tempo e recriou o schema. Os indícios: as falhas formam um bloco contínuo de cerca de 45 s em 5 arquivos (`03`, `07`, `11`, `16`, `17`), os erros são de tabelas e colunas inexistentes que as migrations criam, e os 7 arquivos executados depois passaram. Tentei repetir os 5 arquivos e a preparação do banco falhou do mesmo jeito, com outra execução ativa. Por isso, o resultado real desses 61 testes está como **não verificado**.

### Cobertura dos fluxos críticos

"Rota de verdade" significa que o teste chama o handler ou a action real, com banco Postgres real. Stripe, Clerk, OpenAI, Telegram, Resend e Trigger.dev são sempre simulados.

| Fluxo | Rota de verdade | Só mock | Sem teste |
|---|---|---|---|
| Cadastro | Webhook do Clerk e criação do usuário (`01-cadastro`) | | Tela de cadastro |
| Login | | Sessão do Clerk simulada (`route-auth`, `02-acesso`) | Tela de login e sessão real |
| Checkout | `startCheckoutAction` e `/assinar/sucesso` (`03`, `13`, `14`) | | Tela de planos e pagamento real em modo teste |
| Assinatura | Bloqueio de acesso, carência, portal e exclusão (`02`, `04`, `05`) | | |
| Webhook do Stripe | Assinatura, duplicidade, ordem e disputa (`04`, `14`) | | |
| Webhook do Telegram | Segredo, limites e reenvio (`07`, `13`) | | |
| Descadastro de e-mail | GET e POST (`17`) | | |

| Achado | Risco | Arquivo e linha | Correção sugerida |
|---|---|---|---|
| Nenhum teste passa pelo navegador: cadastro → pagamento → painel não é verificado de ponta a ponta | Médio | [mocks.ts:23](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/tests/integration/helpers/mocks.ts#L23) | Um teste com Playwright, usando Clerk e Stripe em modo teste |
| O Sentry é simulado, por isso os testes de alerta passam mesmo com o achado 1 | Médio | [setup.ts:25](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/tests/integration/setup.ts#L25) | Testar o alerta passando pelo `scrub` real |
| Nada impede duas execuções simultâneas da suíte de integração: cada uma apaga o schema da outra e gera falhas falsas | Médio | [global-setup.ts](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/tests/integration/global-setup.ts) | Uma trava no banco (tabela fora do schema `public`) que faça a segunda execução abortar com uma mensagem clara |
| `.env.test` guarda, em comentário, a URL com senha de outro banco de teste (o do CI). Não está no Git, mas **apareceu na saída desta sessão** porque minha máscara não cobriu linhas comentadas | Baixo | `.env.test` | Apagar a linha e trocar a senha dessa branch no Neon e no secret `TEST_DATABASE_URL` |

## Etapa 2: confiança no cliente

**Regras só no front:** nenhuma encontrada.

- **Preço:** o cliente envia só `monthly` ou `annual`; o servidor escolhe o price ID ([billing.ts:226](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/lib/services/billing.ts#L226)). Os valores em [lib/pricing.ts](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/lib/pricing.ts) são de exibição, e um teste os compara com o Stripe.
- **Plano e permissão:** toda action que altera treino confere a assinatura no servidor ([actions.ts:38](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/app/%28app%29/actions.ts#L38)).
- **Admin e cupom:** não existem no app. O acesso gratuito (`complimentary`) só muda pelo servidor ou por script.

### Variáveis que chegam ao navegador

Procurei os valores reais do `.env` nos 194 arquivos dos bundles locais. Só estas três aparecem:

| Variável | Classificação |
|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Pública por design |
| `NEXT_PUBLIC_SENTRY_DSN` | Pública por design (só envia erros) |
| `NEXT_PUBLIC_SITE_URL` | Pública por design |

`NEXT_PUBLIC_SENTRY_ENVIRONMENT` também é pública. `GOOGLE_ANALYTICS_ID` e `GOOGLE_SITE_VERIFICATION` vão no HTML e são públicas. Nenhuma chave secreta foi encontrada no front.

### RLS e policies

Não há Supabase. O banco é Neon e o navegador não fala com ele. O RLS está ligado em todas as tabelas (o teste `09-rls` confere). Não há `USING (true)` nem `WITH CHECK (true)`. As policies comparam com `app_user_id()`, o equivalente ao `auth.uid()`: o id do usuário que o servidor define em cada transação. Sem esse id, nenhuma linha aparece.

| Tabela | O que a policy permite, em português |
|---|---|
| `users` | Ler e editar só a própria linha, e só fuso, lembrete, dias de treino e incremento de carga |
| `subscriptions`, `messages`, `reminder_log`, `report_log`, `usage_counters`, `ai_usage_user` | Só ler as próprias linhas |
| `telegram_links` | Ler e apagar o próprio vínculo |
| `link_tokens` | Ler e criar só para si |
| `routines`, `sessions`, `set_targets` | Ler e alterar só o que é seu |
| `routine_days`, `routine_exercises`, `set_entries` | Ler e alterar só se a rotina ou sessão "mãe" for sua |
| `exercises` | Ler o catálogo global e os próprios; alterar só os próprios |
| `set_position_removals` | Ler e criar só para si |
| Demais (`ai_usage`, `ai_reservations`, `applied_updates`, `stripe_events`, `idempotent_requests`, `checkout_slots`, `duplicate_cleanups`, `deleted_clerk_users`, `email_log`) | Nenhuma policy: acesso negado ao usuário, só o servidor usa |

| Achado | Risco | Arquivo e linha | Correção sugerida |
|---|---|---|---|
| Bot, crons, webhooks e cobrança ignoram o RLS | Médio | [db/client.ts:21](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/db/client.ts#L21) | Envolver o processamento do bot em `runAsUser`; separar a role de migrations da role do app |
| `saveRoutineAction` devolve a mensagem de qualquer erro, inclusive do banco | Médio | [actions.ts:123](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/app/%28app%29/actions.ts#L123) | Mostrar só erros conhecidos (`StaleRoutineError`, validação); para o resto, texto genérico e Sentry |
| As policies não conferem se o `exercise_id` gravado é do catálogo ou do próprio usuário; hoje só o código confere | Baixo | [0009_rls_policies.sql:36](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/drizzle/0009_rls_policies.sql#L36), [:39](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/drizzle/0009_rls_policies.sql#L39) | Incluir essa condição no `WITH CHECK` |
| Lembretes e relatórios conferem só o status, sem carência nem fim do período: quem perdeu o acesso ainda pode recebê-los | Baixo | [tick.ts:83](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/trigger/tick.ts#L83), [reports.ts:30](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/trigger/reports.ts#L30) | Reusar `hasAccess` |
| As Server Actions não têm limite de requisições; checkout e link do Telegram podem ser chamados em sequência | Baixo | [actions.ts:260](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/app/%28app%29/actions.ts#L260), [:292](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/app/%28app%29/actions.ts#L292) | Limite por usuário |

## Etapa 3: race condition

Não existem estoque, cupom, saldo, vaga ou convite. Os recursos limitados do app são estes:

| Recurso | Se 2 requisições iguais chegarem juntas | Proteção no banco |
|---|---|---|
| Checkout | Uma espera a outra; só 1 sessão pagável fica aberta | Sim: linha por usuário em `checkout_slots`, mais a chave do Stripe |
| Cliente Stripe | O primeiro id salvo vence | Sim: `UPDATE ... WHERE stripe_customer_id IS NULL` e coluna única |
| Assinatura local | A leitura mais antiga não sobrescreve a mais nova | Sim: gravação condicionada à versão lida e id único |
| Limite de mensagens | Conta 1 vez; o teto não é ultrapassado | Sim: lock na transação e `update_id` único |
| Orçamento de IA | Só passa o que cabe no teto | Sim: `FOR UPDATE` e reserva no mesmo comando |
| Orçamento do modelo reserva | O teto pode passar por no máximo 1 estimativa (US$ 0,02) | Sim: `UPDATE` atômico |
| Token do Telegram | Só 1 usa | Sim: `UPDATE ... WHERE used_at IS NULL` e chat único |
| Sessão de treino aberta | No máximo 1 por usuário | Sim: índice único parcial |
| Versão da rotina | A segunda é recusada | Sim: `unique (user_id, version)` |
| Correção da mesma série | Só uma vale | Sim: índice único em `supersedes_id` |
| Séries pelo bot, mesma mensagem | Grava 1 vez | Sim: `applied_updates` |
| Lembretes, relatórios e e-mails | Envia 1 vez | Sim: chave primária gravada antes do envio |
| **Adicionar série pelo site** | **Grava 2 séries** | **Não há como reconhecer a repetição** |

**Lock em memória, Redis ou cache:** não há. O app usa dois outros mecanismos:

- **Prazo de 30 s no banco** (`checkout_slots` e `idempotent_requests`). Expirar não cria cobrança dupla, porque a chave do Stripe continua a mesma.
- **Fila do Trigger.dev**, 1 execução por usuário ([handle-message.ts:10](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/trigger/handle-message.ts#L10)). O banco sozinho evita sessão aberta duplicada e a mesma mensagem gravada duas vezes, mas não posições de série repetidas.

| Achado | Risco | Arquivo e linha | Correção sugerida |
|---|---|---|---|
| Adicionar série pelo site sem idempotência | Médio | [site-edits.ts:70](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/lib/services/workout/site-edits.ts#L70) | Enviar um UUID por tentativa e gravá-lo em coluna única |
| Mensagens diferentes do mesmo usuário só são serializadas pela fila: o bot lê as séries e grava depois, sem lock. Sem a fila, duas séries podem receber a mesma posição | Médio | [logging.ts:72](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/lib/services/workout/logging.ts#L72), [:92](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/lib/services/workout/logging.ts#L92) | Travar a linha da sessão e calcular a posição no `INSERT`, como `addSetToSession` já faz |
| Apagar uma série enquanto ela é corrigida: a tela diz "removida", mas a versão corrigida continua | Baixo | [corrections.ts:92](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/lib/services/workout/corrections.ts#L92) | Adicionar `voided_at IS NULL` e tratar 0 linhas como "não encontrada" |
| Renomear exercício é gravado antes de conferir a versão da rotina: se o salvamento for recusado, o nome já mudou | Baixo | [actions.ts:92](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/app/%28app%29/actions.ts#L92) | Conferir a versão antes ou gravar tudo no mesmo lote |
| Excluir a conta com um checkout sendo aberto em outra aba pode deixar um cliente Stripe sem usuário; se ele pagar, o app só registra um aviso | Baixo | [account.ts:22](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/lib/services/account.ts#L22), [subscription-sync.ts:34](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/lib/subscription-sync.ts#L34) | Reler o `stripe_customer_id` na exclusão e alertar sobre assinatura sem dono |

## Etapa 4: idempotência

### Webhooks recebidos

| Webhook | Assinatura | Registro com ID único | Mesmo evento 2 vezes |
|---|---|---|---|
| Stripe | Sim, sobre o corpo bruto ([route.ts:24](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/app/api/webhooks/stripe/route.ts#L24)) | Sim, `stripe_events` | Se já foi processado, responde 200 sem efeito. Se não terminou, volta para a fila sem duplicar |
| Clerk | Sim, `verifyWebhook` | Não no banco; só a chave do Trigger.dev | Sem efeito: `clerk_id` é único e contas apagadas ficam marcadas |
| Telegram | Não assina o corpo; envia um segredo no cabeçalho, comparado em tempo constante | Sim, `messages.update_id` | Não grava nem conta de novo |

### Chamadas ao Stripe

| Chamada | Idempotency key |
|---|---|
| Criar cliente, abrir checkout, cancelar assinatura, reembolsar | Sim |
| Apagar cliente, expirar checkout | Não; repetir não causa novo efeito, e o código trata o caso "já feito" |
| Abrir o portal | Não; só gera outro link |

| Achado | Risco | Arquivo e linha | Correção sugerida |
|---|---|---|---|
| Alertas de pagamento chegam sem ids | Médio | [stripe-events.ts:122](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/trigger/stripe-events.ts#L122), [sentry.ts:40](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/lib/sentry.ts#L40) | Enviar os ids em `tags`, ou liberar no `scrub` uma lista fixa de campos de `extra` |
| Evento do Stripe que esgota as tentativas não é recuperado | Médio | [stripe-events.ts:50](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/trigger/stripe-events.ts#L50) | Cron que reenfileira eventos sem `processed_at`, guardando antes o conteúdo necessário em `stripe_events`; não apagar os pendentes na limpeza |
| Se o bot falhar logo depois de fechar o treino, a nova tentativa responde "não há treino" e o resumo se perde | Baixo | [intents.ts:322](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/lib/bot/intents.ts#L322) | Na nova tentativa, reenviar o resumo da sessão com `summary_sent_at` vazio |
| Lembrete ou relatório repete se o Telegram entregar mas a resposta se perder | Baixo | [tick.ts:117](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/trigger/tick.ts#L117), [reports.ts:58](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/trigger/reports.ts#L58) | Só liberar nova tentativa quando o Telegram recusar de fato |
| O cartão de assinatura abre checkout sem a chave por tentativa; a trava por usuário ainda evita cobrança dupla | Baixo | [billing-card.tsx:116](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/components/app/billing-card.tsx#L116) | Usar a mesma chave do `PlanPicker` |

## Etapa 5: separação de responsabilidades

As telas não acessam banco nem serviços externos: passam por `lib/data` e pelas actions. Arquivos mais longos, sem contar testes:

| Arquivo | Linhas | Mistura? |
|---|---|---|
| [db/schema.ts](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/db/schema.ts) | 580 | Não, só tabelas |
| [app/page.tsx](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/app/page.tsx) | 489 | Não, só a landing page |
| [lib/telegram/render.ts](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/lib/telegram/render.ts) | 395 | Não, só textos |
| [app/(app)/actions.ts](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/app/%28app%29/actions.ts) | 367 | Um pouco: 13 actions de treino, conta e cobrança; a exclusão de conta chama o Clerk direto |
| [privacidade](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/app/%28legal%29/privacidade/page.tsx) e [termos](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/app/%28legal%29/termos/page.tsx) | 354 e 341 | Não, só texto |
| [routine-editor.tsx](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/components/app/routine-editor.tsx) | 350 | Não; as regras estão em `lib/routine-editor.ts` |
| [lib/services/billing.ts](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/lib/services/billing.ts) | 328 | Sim: regra, trava no banco, Stripe e Clerk |
| [lib/bot/intents.ts](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/lib/bot/intents.ts) | 328 | Um pouco: decide e monta respostas; o banco fica nos serviços |
| [lib/bot/handle-update.ts](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/lib/bot/handle-update.ts) | 286 | **Sim, o caso mais forte** |

| Achado | Risco | Arquivo e linha | Correção sugerida |
|---|---|---|---|
| **Candidato nº 1:** `handleUpdate` é uma função de cerca de 200 linhas que faz duplicidade, vínculo, acesso, áudio, IA, validação, gravação e envio | Médio | [handle-update.ts:57](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/lib/bot/handle-update.ts#L57) | Dividir em etapas: reivindicar, autorizar, obter texto, interpretar, executar, entregar. Os testes `08` e `15` já protegem a mudança |
| `billing.ts` junta a trava do checkout com as chamadas ao Stripe | Baixo | [billing.ts:79](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/lib/services/billing.ts#L79) | Mover a trava para um módulo próprio. É dinheiro e está bem testado: deixe para depois |
| `package.json.bak` antigo está no Git | Baixo | [package.json.bak](https://github.com/FellipeCastro/iron-ai/blob/ca252404cf0b02c4c688e98cda21de5b6f834c53/package.json.bak) | Remover |

## Fora do roteiro

`npm audit` aponta 5 avisos em dependências indiretas: 1 crítico (`vite`, no servidor de desenvolvimento exposto à rede), 2 altos (`ws` e `engine.io-client`), 1 moderado (`semver`) e 1 baixo (`minimatch`). Não analisei se são exploráveis neste app. Rode `npm audit fix` em uma branch e repita os testes.

## Não verificado

| Item | Motivo |
|---|---|
| Banco de produção: policies aplicadas, role usada e se a Data API do Neon está ligada | Não acessei produção. Um comentário em `ci.yml` diz que o app usa a role dona |
| Se o `.env` local aponta para produção | O host é diferente do de teste, mas nada no projeto diz qual é o de produção. As chaves locais são de teste |
| Variáveis na Vercel, no Trigger.dev e no GitHub | Sem acesso nesta auditoria |
| Eventos, novas tentativas e portal no painel do Stripe | Sem acesso ao painel |
| Regras de alerta do Sentry | Sem acesso ao painel |
| Bundle de produção | Só examinei os bundles locais em `.next` |
| 61 testes de integração dos arquivos `03`, `07`, `11`, `16` e `17` | Colisão com outra execução no mesmo banco. Repetir com `npm run test:integration -- 03-checkout 07-telegram 11-rls-policies 16-crons 17-cart-recovery` quando nenhuma outra estiver ativa |
| Última execução do CI | `gh` não está instalado |

## Qual prompt rodar primeiro

**O de idempotência (etapa 4).** Não tenho o texto dos seus 5 prompts; estou supondo que há um para cada etapa.

Os dois achados de maior risco estão nessa etapa, e ambos envolvem dinheiro. A base já está pronta, então as correções são pequenas: devolver os ids aos alertas e recuperar eventos pendentes. Peça isso de forma explícita, porque um prompt genérico tende a recriar a tabela de eventos e as chaves que já existem.

Ordem sugerida depois: race condition, confiança no cliente, testes e, por último, separação de responsabilidades.
