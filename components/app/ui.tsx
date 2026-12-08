import type { DayLetter } from "@/lib/data/types";
import { Badge as UIBadge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

// Building blocks for the (app) pages, following the landing's visual language.

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-6">
      <div>
        <p className="text-[14px] font-medium tracking-[0.08em] text-brand uppercase">{eyebrow}</p>
        <h1 className="mt-3 text-[32px] leading-[42px] font-semibold tracking-[-0.01em] sm:text-[40px] sm:leading-[50px]">{title}</h1>
        {description && <p className="mt-2 max-w-[600px] text-[17px] text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
    </div>
  );
}

export function Card({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return <section className={cn("rounded-card bg-card p-6 text-card-foreground shadow-card sm:p-8", className)}>{children}</section>;
}

export function CardTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <h2 className="text-[20px] font-bold">{title}</h2>
        {subtitle && <p className="mt-1 text-[14px] text-muted-foreground">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function StatTile({
  label,
  value,
  delta,
  hint,
}: {
  label: string;
  value: string;
  delta?: { text: string; good: boolean | null };
  hint?: string;
}) {
  const deltaColor = delta?.good === true ? "text-success bg-success-bg" : delta?.good === false ? "text-danger bg-danger-bg" : "text-muted-foreground bg-muted";
  return (
    <Card className="sm:p-6">
      <p className="text-[14px] font-medium text-muted-foreground">{label}</p>
      <p className="mt-2 text-[34px] leading-[40px] font-semibold tracking-[-0.01em]">{value}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px]">
        {delta && <span className={cn("rounded-full px-2 py-0.5 font-semibold", deltaColor)}>{delta.text}</span>}
        {hint && <span className="text-subtle">{hint}</span>}
      </div>
    </Card>
  );
}

type BadgeTone = "neutral" | "dark" | "pr" | "warn" | "good" | "blue";

export function Badge({ tone = "neutral", children }: { tone?: BadgeTone; children: React.ReactNode }) {
  return <UIBadge variant={tone}>{children}</UIBadge>;
}

export function DayBadge({ letter, size = "md" }: { letter: DayLetter; size?: "sm" | "md" | "lg" }) {
  const sizes = { sm: "size-8 rounded-[10px] text-[14px]", md: "size-11 rounded-xl text-[18px]", lg: "size-14 rounded-2xl text-[24px]" };
  return (
    <span className={cn("flex shrink-0 items-center justify-center bg-surface-dark font-bold text-white", sizes[size])} aria-label={`Treino ${letter}`}>
      {letter}
    </span>
  );
}

/** @deprecated Use `<Button>` from `@/components/ui/button`. Kept while screens are migrated. */
export const buttonPrimary =
  "inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-6 text-[15px] font-semibold text-primary-foreground transition-opacity hover:opacity-85 disabled:opacity-40";
/** @deprecated Use `<Button variant="outline">`. */
export const buttonSecondary =
  "inline-flex h-11 items-center justify-center gap-2 rounded-full border border-border bg-background px-6 text-[15px] font-medium transition-colors hover:bg-accent disabled:opacity-40";
/** @deprecated Use `<Button variant="destructive">`. */
export const buttonDanger =
  "inline-flex h-11 items-center justify-center gap-2 rounded-full bg-destructive px-6 text-[15px] font-semibold text-destructive-foreground transition-opacity hover:opacity-85 disabled:opacity-40";
/** @deprecated Use `<Input>` from `@/components/ui/input`. */
export const inputBase =
  "h-11 rounded-[12px] border border-input bg-background px-4 text-[16px] outline-none sm:text-[15px] transition-colors focus:border-ring";
