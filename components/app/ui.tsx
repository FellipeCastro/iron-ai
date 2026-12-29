import Link from "next/link";
import { ChevronLeft, type LucideIcon } from "lucide-react";
import type { DayLetter } from "@/lib/data/types";
import { Badge as UIBadge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

// Building blocks for the (app) pages. Radius scale: rounded-lg (8px) for surfaces (panels, tiles, dialogs), rounded-md
// (6px) for controls (buttons, inputs, badges, tabs); rounded-full only for dots, bars and avatars. Colors: neutrals,
// black primary, surface-dark and the brand rose; green/red only for status; amber only for records, blue only for
// days trained.
// Density: compact on every screen. Page title 22/28px, card title 16px, row title 14px, secondary text 12-13px, metric
// 20/24px. Cards are 12px apart on phones and 16px from `sm` up; inside them the dashed divider sits 12px from each side.

export function PageHeader({
  eyebrow,
  icon: Icon,
  title,
  actions,
}: {
  eyebrow: string;
  icon?: LucideIcon;
  title: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div>
        <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-brand uppercase">
          {Icon && <Icon className="size-3" aria-hidden />}
          {eyebrow}
        </p>
        <h1 className="mt-0.5 text-[22px] leading-tight font-bold tracking-tight text-balance sm:text-[28px]">{title}</h1>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** "Back" link above the title of an inner page, tall enough for a thumb. */
export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="-mt-2 -ml-2 inline-flex h-10 items-center gap-1 rounded-md px-2 text-[13px] font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <ChevronLeft className="size-4" aria-hidden /> {children}
    </Link>
  );
}

/** Panel surface. `interactive` adds the hover lift for cards that are links or open something. */
export const panelClass = "rounded-lg border bg-card text-card-foreground shadow-panel";
export const panelHoverClass = "transition duration-200 hover:-translate-y-1 hover:border-line hover:shadow-panel-hover";
/** Dark panel (surface-dark), like the dashboard's next-workout card. Inside it use white/opacity text and fills. */
export const panelDarkClass = "border-surface-dark bg-surface-dark text-white";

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
  return <section className={cn(panelClass, "p-4 sm:p-5", interactive && panelHoverClass, dark && panelDarkClass, className)}>{children}</section>;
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
        "flex shrink-0 items-center justify-center rounded-lg",
        size === "sm" ? "size-8 rounded-md [&>svg]:size-4" : "size-10 [&>svg]:size-5",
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
      <div className="flex min-w-0 items-center gap-2.5">
        {icon && <IconTile icon={icon} tone={tone} size="sm" dark={dark} />}
        <div className="min-w-0">
          <h2 className="text-[16px] leading-5 font-semibold">{title}</h2>
          {subtitle && <p className={cn("text-[13px] leading-[18px]", dark ? "text-white/60" : "text-muted-foreground")}>{subtitle}</p>}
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
    <div className={cn("flex flex-col items-center rounded-lg border border-dashed border-line bg-card px-5 py-7 text-center sm:py-9", className)}>
      <IconTile icon={icon} />
      <p className="mt-3 text-[15px] font-semibold text-balance">{title}</p>
      {description && <p className="mt-1 max-w-[400px] text-[13px] leading-normal text-pretty text-muted-foreground">{description}</p>}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

/** Small label right above a metric. */
export function Eyebrow({ className, children }: { className?: string; children: React.ReactNode }) {
  return <p className={cn("text-[12px] leading-4 font-medium text-muted-foreground", className)}>{children}</p>;
}

export function StatTile({
  label,
  value,
  delta,
  hint,
  icon,
  tone = "neutral",
  dark = false,
  className,
}: {
  label: string;
  value: string;
  delta?: { text: string; good: boolean | null };
  hint?: string;
  icon?: LucideIcon;
  tone?: Tone;
  dark?: boolean;
  className?: string;
}) {
  const deltaTone = delta?.good === true ? "good" : delta?.good === false ? "warn" : "neutral";
  return (
    // Label, value and footnote read as one block. The footnote sticks to the bottom, so a row of tiles lines up.
    <Card dark={dark} className={cn("flex flex-col p-3 sm:p-4", className)}>
      <div className="flex items-start justify-between gap-2">
        <Eyebrow className={cn("pt-1", dark && "text-white/60")}>{label}</Eyebrow>
        {icon && <IconTile icon={icon} tone={tone} size="sm" dark={dark} className="size-6 [&>svg]:size-3.5" />}
      </div>
      <p className="mt-0.5 mb-1.5 text-[20px] leading-6 font-bold tracking-tight tabular-nums sm:text-[24px] sm:leading-7">{value}</p>
      {(delta || hint) && (
        <div className={cn("mt-auto flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12px]")}>
          {delta && (
            <Badge tone={deltaTone} dark={dark} className="px-1.5">
              {delta.text}
            </Badge>
          )}
          {hint && <span className={dark ? "text-white/50" : "text-subtle"}>{hint}</span>}
        </div>
      )}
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
  const sizes = { sm: "size-8 rounded-md text-[14px]", md: "size-9 rounded-lg text-[16px]", lg: "size-11 rounded-lg text-[20px]" };
  return (
    <span className={cn("flex shrink-0 items-center justify-center font-bold", dark ? "bg-white text-surface-dark" : "bg-surface-dark text-white", sizes[size], className)} aria-label={`Treino ${letter}`}>
      {letter}
    </span>
  );
}
