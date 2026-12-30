import Link from "@/components/ui/link";
import { ArrowLeft, type LucideIcon } from "lucide-react";
import type { DayLetter } from "@/lib/data/types";
import { Badge as UIBadge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

// Building blocks for the (app) pages, in the look of the landing (design/landing-page-example.png). Radius scale:
// rounded-card (20/24px) for panels, rounded-2xl for rows inside them, rounded-xl for icon tiles, rounded-full
// for controls (buttons, fields, toggles), badges and chips. Colors: neutrals, black primary, surface-dark and the brand rose;
// green/red only for status; amber only for records, blue only for days trained.
// Type: page title 26/32px bold (17/26px on an inner page), card title 16/17px bold, row title 14px, secondary text 12-13px,
// metric 20/26px.
// Phones narrower than 360px get tighter cards and no title icon, so titles and badges do not collide.
// Cards are 12px apart on phones and 16px from `sm` up; inside them blocks are separated by space, not by lines.

/** Top of a page. With `back` (inner pages) phones get the round back button and a small centered title. */
export function PageHeader({
  title,
  subtitle,
  back,
  actions,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  back?: { href: string; label: string };
  actions?: React.ReactNode;
}) {
  if (!back) {
    return (
      <div className="flex min-h-10 items-center justify-between gap-3">
        <h1 className="min-w-0 text-[26px] leading-8 font-bold tracking-tight text-balance sm:text-[32px] sm:leading-10">{title}</h1>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
    );
  }
  return (
    <div className="grid min-h-10 grid-cols-[2.5rem_minmax(0,1fr)_2.5rem] items-center gap-3 sm:flex sm:gap-4">
      <Link
        href={back.href}
        aria-label={`Voltar para ${back.label}`}
        title={back.label}
        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-card shadow-panel transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:border"
      >
        <ArrowLeft className="size-4.5" aria-hidden />
      </Link>
      <div className="min-w-0 text-center sm:text-left">
        <h1 className="text-[17px] leading-[22px] font-bold text-balance sm:text-[26px] sm:leading-8 sm:tracking-tight">{title}</h1>
        {subtitle && <p className="mt-0.5 text-[12px] leading-4 text-muted-foreground sm:text-[13px] sm:leading-5">{subtitle}</p>}
      </div>
    </div>
  );
}

/** Panel surface. `interactive` adds the hover lift for cards that are links or open something. */
export const panelClass = "rounded-card border border-transparent bg-card text-card-foreground shadow-panel dark:border-border";
export const panelHoverClass = "transition duration-200 hover:-translate-y-0.5 hover:border-line hover:shadow-panel-hover";
/** Dark panel (surface-dark), like the dashboard's next-workout card. Inside it use white/opacity text and fills. */
export const panelDarkClass = "border-surface-dark bg-surface-dark text-white dark:border-surface-dark";

export function Card({
  className = "",
  interactive = false,
  dark = false,
  children,
}: {
  className?: string;
  interactive?: boolean;
  dark?: boolean;
  children: React.ReactNode;
}) {
  return <section className={cn(panelClass, "p-4 sm:p-6", interactive && panelHoverClass, dark && panelDarkClass, className)}>{children}</section>;
}

// One palette: neutrals + brand rose. good/warn (green/red) are for status only (active, failed, attention);
// record (amber) only for personal records.
export type Tone = "brand" | "neutral" | "dark" | "good" | "warn" | "record";

const tileTones: Record<Tone, string> = {
  brand: "bg-brand/10 text-brand",
  good: "bg-success-bg text-success",
  warn: "bg-danger-bg text-danger",
  neutral: "bg-muted text-strong",
  dark: "bg-surface-dark text-white",
  record: "bg-record-bg text-record-foreground",
};

// The same tones on a dark panel.
const tileTonesOnDark: Record<Tone, string> = {
  brand: "bg-brand/20 text-brand",
  good: "bg-success/25 text-white",
  warn: "bg-danger/30 text-white",
  neutral: "bg-white/10 text-white",
  dark: "bg-white text-surface-dark",
  record: "bg-record/20 text-record",
};

// Badge overrides on a dark panel (the light tints would glare there).
const badgeOnDark: Record<Tone, string> = {
  brand: "border-brand/30 bg-brand/15 text-brand",
  good: "border-success/40 bg-success/25 text-white",
  warn: "border-danger/40 bg-danger/30 text-white",
  neutral: "border-white/10 bg-white/5 text-white/80",
  dark: "border-white/10 bg-white text-surface-dark",
  record: "border-record/30 bg-record/15 text-record",
};

/** A Lucide icon in a tinted rounded square, the marker of a panel or a list row. */
export function IconTile({
  icon: Icon,
  tone = "neutral",
  size = "md",
  dark = false,
  className,
}: {
  icon: LucideIcon;
  tone?: Tone;
  size?: "sm" | "md";
  dark?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-xl",
        size === "sm" ? "size-9 [&>svg]:size-4" : "size-12 [&>svg]:size-5",
        (dark ? tileTonesOnDark : tileTones)[tone],
        className,
      )}
      aria-hidden
    >
      <Icon />
    </span>
  );
}

export function CardTitle({
  title,
  subtitle,
  action,
  icon,
  tone = "neutral",
  dark = false,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  icon?: LucideIcon;
  tone?: Tone;
  dark?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        {icon && <IconTile icon={icon} tone={tone} size="sm" dark={dark} className="max-[22.4rem]:hidden" />}
        <div className="min-w-0">
          <h2 className="text-[16px] leading-5 font-bold sm:text-[17px]">{title}</h2>
          {subtitle && <p className={cn("mt-0.5 text-[12px] leading-4 sm:text-[13px]", dark ? "text-white/60" : "text-muted-foreground")}>{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

/** What a list or panel shows while it has nothing: what will appear there and, when there is one, the next step. */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center rounded-card border border-dashed border-line bg-card px-6 py-8 text-center sm:py-10", className)}>
      <IconTile icon={icon} />
      <p className="mt-3 text-[16px] leading-5 font-bold text-balance">{title}</p>
      {description && <p className="mt-1 max-w-[400px] text-[13px] leading-5 text-pretty text-muted-foreground">{description}</p>}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

/** One number with its label below, for a row of two or three. */
export function StatTile({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <Card className={cn("p-3.5 max-[22.4rem]:p-2.5 sm:p-4", className)}>
      <p className="text-[20px] leading-7 font-bold tracking-tight whitespace-nowrap tabular-nums max-[22.4rem]:text-[17px] sm:text-[22px]">{value}</p>
      <p className="text-[12px] leading-4 text-muted-foreground max-[22.4rem]:text-[11px] sm:text-[13px]">{label}</p>
    </Card>
  );
}

type BadgeTone = Tone;

export function Badge({
  tone = "neutral",
  dark = false,
  className,
  children,
}: {
  tone?: BadgeTone;
  /** On a dark panel. */
  dark?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <UIBadge variant={tone} className={cn(dark && badgeOnDark[tone], className)}>
      {children}
    </UIBadge>
  );
}

/** `dark`: on a dark panel the badge turns white so it stands out. */
export function DayBadge({
  letter,
  size = "md",
  dark = false,
  className,
}: {
  letter: DayLetter;
  size?: "sm" | "md" | "lg";
  dark?: boolean;
  className?: string;
}) {
  const sizes = { sm: "size-8 rounded-lg text-[13px]", md: "size-11 rounded-xl text-[17px]", lg: "size-14 rounded-2xl text-[22px]" };
  return (
    <span className={cn("flex shrink-0 items-center justify-center font-bold", dark ? "bg-white text-surface-dark" : "bg-muted", sizes[size], className)} aria-label={`Treino ${letter}`}>
      {letter}
    </span>
  );
}
