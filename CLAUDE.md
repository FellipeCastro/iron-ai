<!-- TRIGGER.DEV SKILLS START -->
## Trigger.dev agent skills

This project has Trigger.dev agent skills installed in `.claude/skills/`. Before writing or changing Trigger.dev code (background tasks, scheduled tasks, realtime, or chat.agent AI agents), load the most relevant skill: `trigger-authoring-chat-agent`.
<!-- TRIGGER.DEV SKILLS END -->

## Princípios inegociáveis

Valem para toda mudança, mesmo que o pedido não os cite. **Antes de alterar código, leia a seção "Princípios inegociáveis" do `AGENTS.md`**: ela tem as regras completas e os testes que servem de modelo. Se um pedido obrigar a quebrar um princípio, pare e pergunte.

1. **Testes de integração:** nunca altere, apague ou pule teste existente para fazê-lo passar; corrija o código. Se o comportamento mudou de propósito, peça aprovação antes de editar o teste. Regra nova ou alterada no servidor leva teste novo em `tests/integration/`.
2. **Confiança no cliente:** nunca confie no que vem do navegador, do Telegram ou da LLM. O servidor valida com Zod, identifica o usuário, confere a assinatura e o dono do registro, e decide preço e limites.
3. **Race condition:** todo "ler, decidir, gravar" é protegido no banco (não no front, em memória ou só na fila) e testado com 2 chamadas simultâneas.
4. **Idempotência:** repetir uma ação, webhook, task ou chamada ao Stripe não duplica o efeito, e isso é testado executando 2 vezes.
5. **Separação de responsabilidades:** tela exibe, action/rota valida e delega, `lib/services` tem regra e banco, `lib/engine` é puro. Refatoração não se mistura com funcionalidade.

Antes de concluir, rode `npm run lint && npm run typecheck && npm test` e, se mexeu em servidor, bot, tasks ou banco, `npm run test:integration`. Informe quantos passaram e falharam e o que não foi verificado.

## UI: shadcn/ui and design tokens

- Build UI from `components/ui/*` (shadcn/ui, style new-york, customized to the Iron AI look) and the app blocks in `components/app/ui.tsx` (`PageHeader`, `Card`, `CardTitle`, `StatTile`, `Badge`, `DayBadge`). Merge classes with `cn()` from `@/lib/utils`.
- Colors come from the tokens in `app/globals.css` (`text-muted-foreground`, `bg-surface-dark`, `text-brand`, `border-divider`...), never hex classes like `text-[#5b5b66]`. A new color that repeats gets a token there. One-off decorative colors (landing illustrations, chart palette) may stay inline. In `lib/clerk-appearance.ts` never use `--accent` or `--border`: Clerk redefines them on its elements. Use the copies `--clerk-hover` and `--clerk-line`.
- Light and dark themes: every token has a value in `:root` and, when it must change, in `.dark` (`app/globals.css`). A new token needs both, and new UI is checked in both. `bg-white`, `text-black` and light hex only with a `dark:` variant, except inside dark cards (they stay dark in both themes; white chips there use `text-surface-dark`). The theme code is in `lib/theme.ts` and `components/theme/`; the choice is kept in `localStorage`, and the default follows the device. Only the logged-in app follows the theme (`THEMED_PATHS` in `lib/theme.ts`, `ThemeToggle` in `app/(app)/layout.tsx`); public pages (landing, sign-in/up, legal, `/assinar`, 404) are always light and have no toggle, so their UI only needs checking in light.
- `rounded-sm/md/lg/xl` use Tailwind's default scale (`rounded-xl` = 12px). Do not add shadcn's `--radius-*` remap to `@theme`: it silently resizes every existing corner.
- Iron AI variants: `Button` (`default`, `outline`, `destructive`, `ghost`, `inverse`; sizes `compact`, `sm`, `default`, `lg`, `icon*`), `Badge` (`neutral`, `dark`, `brand`, `warn`, `good`), `Toggle`/`ToggleGroup` (`pill`, `segmented`). App panels use `Card`/`panelClass` from `components/app/ui.tsx` (`rounded-lg`, `shadow-panel`).
- Corners are squared and consistent: `rounded-md` (6px) for controls (buttons, inputs, selects, toggles, badges, tabs), `rounded-lg` (8px) for surfaces (cards, dialogs, popovers, icon tiles). `rounded-full` only for dots, progress bars, avatars, radios and switches. No arbitrary `rounded-[Npx]`.
- One palette: neutrals, black `primary`, `surface-dark` and the `brand` rose (highlights, chart data). `success`/`danger` (`good`/`warn` tones) only for status, progress (loads up) and destructive actions/errors (trash icons, error text: `text-danger`, never `text-brand`). Card-title icons are neutral.
- Two accents, each with one fixed meaning and nothing else: `record` amber (`record` tone on `Badge`/`IconTile`/`StatTile`; `text-record-foreground`/`bg-record-bg` on white, `text-record` on dark) for personal records (trophies, PR sets, the Recorde stat, record points on charts via `LinePoint.record`), and `activity` blue (`bg-activity`/`text-activity`) for days/workouts done (frequency calendar, weekly progress bars, last-trained marker). Add a new accent only for a new fixed meaning, and keep the count small; no other hues (orange, purple...).
- Dark cards (`dark` prop on `Card`, `CardTitle`, `StatTile`, `IconTile`, `Badge`, `DayBadge`; `panelDarkClass`) mark the protagonist of each page: the next workout and the weekly calories chart on the dashboard, Rodízio in Treinos, Frequência in Histórico, the session summary in a session, the four stats on an exercise. Configurações has none. Everything else uses `bg-card`; long lists are not all dark. Inside a dark card use `text-white/60` (secondary), `bg-white/5 border-white/10` (rows, chips), `border-white/15` (dashed dividers) and `Button variant="inverse"`.
- Toasts: `toast.success()` / `toast.error()` from `sonner` (the `<Toaster />` is in the root layout). Destructive confirmations: `ConfirmDialog` (`components/app/confirm-dialog.tsx`).
- Adding a component: `npx shadcn@latest add <name>`. Check that it imports `cn` from `@/lib/utils` (the CLI once imported it from an npm package named `cn`) and does not add `next-themes`, `postcss.config` or rewrite `globals.css`: Tailwind v4 runs through the turbopack loader in `next.config.ts`, and the theme is our own (`lib/theme.ts`).
