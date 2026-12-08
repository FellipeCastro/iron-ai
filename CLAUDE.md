<!-- TRIGGER.DEV SKILLS START -->
## Trigger.dev agent skills

This project has Trigger.dev agent skills installed in `.claude/skills/`. Before writing or changing Trigger.dev code (background tasks, scheduled tasks, realtime, or chat.agent AI agents), load the most relevant skill: `trigger-authoring-chat-agent`.
<!-- TRIGGER.DEV SKILLS END -->

## UI: shadcn/ui and design tokens

- Build UI from `components/ui/*` (shadcn/ui, style new-york, customized to the Iron AI look) and the app blocks in `components/app/ui.tsx` (`PageHeader`, `Card`, `CardTitle`, `StatTile`, `Badge`, `DayBadge`). Merge classes with `cn()` from `@/lib/utils`.
- Colors come from the tokens in `app/globals.css` (`text-muted-foreground`, `bg-surface-dark`, `text-brand`, `border-divider`...), never hex classes like `text-[#5b5b66]`. A new color that repeats gets a token there. One-off decorative colors (landing illustrations, chart palette) may stay inline. Exception: `lib/clerk-appearance.ts` keeps literal hex, because Clerk sets its own `--accent` and `--border` variables on its elements and would shadow our tokens.
- `rounded-sm/md/lg/xl` use Tailwind's default scale (`rounded-xl` = 12px). Do not add shadcn's `--radius-*` remap to `@theme`: it silently resizes every existing corner.
- Iron AI variants: `Button` (`default`, `outline`, `destructive`, `ghost`, `inverse`; sizes `compact`, `sm`, `default`, `lg`, `icon*`), `Badge` (`neutral`, `dark`, `pr`, `warn`, `good`, `blue`), `Toggle`/`ToggleGroup` (`pill`, `segmented`). Cards use `rounded-card` and `shadow-card`.
- Toasts: `toast.success()` / `toast.error()` from `sonner` (the `<Toaster />` is in the root layout). Destructive confirmations: `ConfirmDialog` (`components/app/confirm-dialog.tsx`).
- Adding a component: `npx shadcn@latest add <name>`. Check that it imports `cn` from `@/lib/utils` (the CLI once imported it from an npm package named `cn`) and does not add `next-themes`, `postcss.config` or rewrite `globals.css`: Tailwind v4 runs through the turbopack loader in `next.config.ts`, and there is no dark mode yet.
