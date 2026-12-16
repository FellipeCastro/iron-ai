<!-- TRIGGER.DEV SKILLS START -->
## Trigger.dev agent skills

This project has Trigger.dev agent skills installed in `.claude/skills/`. Before writing or changing Trigger.dev code (background tasks, scheduled tasks, realtime, or chat.agent AI agents), load the most relevant skill: `trigger-authoring-chat-agent`.
<!-- TRIGGER.DEV SKILLS END -->

## UI: shadcn/ui and design tokens

- Build UI from `components/ui/*` (shadcn/ui, style new-york, customized to the Iron AI look) and the app blocks in `components/app/ui.tsx` (`PageHeader`, `Card`, `CardTitle`, `StatTile`, `Badge`, `DayBadge`). Merge classes with `cn()` from `@/lib/utils`.
- Colors come from the tokens in `app/globals.css` (`text-muted-foreground`, `bg-surface-dark`, `text-brand`, `border-divider`...), never hex classes like `text-[#5b5b66]`. A new color that repeats gets a token there. One-off decorative colors (landing illustrations, chart palette) may stay inline. Exception: `lib/clerk-appearance.ts` keeps literal hex, because Clerk sets its own `--accent` and `--border` variables on its elements and would shadow our tokens.
- `rounded-sm/md/lg/xl` use Tailwind's default scale (`rounded-xl` = 12px). Do not add shadcn's `--radius-*` remap to `@theme`: it silently resizes every existing corner.
- Iron AI variants: `Button` (`default`, `outline`, `destructive`, `ghost`, `inverse`; sizes `compact`, `sm`, `default`, `lg`, `icon*`), `Badge` (`neutral`, `dark`, `brand`, `warn`, `good`), `Toggle`/`ToggleGroup` (`pill`, `segmented`). App panels use `Card`/`panelClass` from `components/app/ui.tsx` (`rounded-lg`, `shadow-panel`).
- Corners are squared and consistent: `rounded-md` (6px) for controls (buttons, inputs, selects, toggles, badges, tabs), `rounded-lg` (8px) for surfaces (cards, dialogs, popovers, icon tiles). `rounded-full` only for dots, progress bars, avatars, radios and switches. No arbitrary `rounded-[Npx]`.
- One palette: neutrals, black `primary`, `surface-dark` and the `brand` rose (highlights, records, chart data). `success`/`danger` (`good`/`warn` tones) only for status. Card-title icons are neutral. Do not add other hues (blue, amber, orange) to the app.
- Dark cards (`dark` prop on `Card`, `CardTitle`, `StatTile`, `IconTile`, `Badge`, `DayBadge`; `panelDarkClass`) mark the protagonist of each page: the next workout and the weekly calories chart on the dashboard, Rodízio in Treinos, Frequência in Histórico, the session summary in a session, the four stats on an exercise. Configurações has none. Everything else stays white; long lists are not all dark. Inside a dark card use `text-white/60` (secondary), `bg-white/5 border-white/10` (rows, chips), `border-white/15` (dashed dividers) and `Button variant="inverse"`.
- Toasts: `toast.success()` / `toast.error()` from `sonner` (the `<Toaster />` is in the root layout). Destructive confirmations: `ConfirmDialog` (`components/app/confirm-dialog.tsx`).
- Adding a component: `npx shadcn@latest add <name>`. Check that it imports `cn` from `@/lib/utils` (the CLI once imported it from an npm package named `cn`) and does not add `next-themes`, `postcss.config` or rewrite `globals.css`: Tailwind v4 runs through the turbopack loader in `next.config.ts`, and there is no dark mode yet.
