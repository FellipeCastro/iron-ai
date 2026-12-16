import type { LucideIcon } from "lucide-react";
import type { DayLetter } from "@/lib/data/types";
import { Badge as UIBadge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

// Building blocks for the (app) pages. Radius scale: rounded-lg (8px) for surfaces (panels, tiles, dialogs), rounded-md
// (6px) for controls (buttons, inputs, badges, tabs); rounded-full only for dots, bars and avatars. Colors: neutrals,
// black primary, surface-dark and the brand rose; green/red only for status; amber only for records, blue only for
// days trained.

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
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="inline-flex items-center gap-1.5 text-[13px] font-semibold tracking-wider text-brand uppercase">
          {Icon && <Icon className="size-3.5" aria-hidden />}
          {eyebrow}
        </p>
        <h1 className="mt-3 text-[28px] leading-[1.15] font-bold tracking-tight sm:mt-4 sm:text-[40px]">{title}</h1>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
    </div>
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
  return <section className={cn(panelClass, "p-5 sm:p-6", interactive && panelHoverClass, dark && panelDarkClass, className)}>{children}</section>;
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
    <div className="flex items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3">
        {icon && <IconTile icon={icon} tone={tone} dark={dark} />}
        <div className={cn("min-w-0", icon && "pt-0.5")}>
          <h2 className="text-[18px] leading-6 font-semibold">{title}</h2>
          {subtitle && <p className={cn("mt-1 text-[14px]", dark ? "text-white/60" : "text-muted-foreground")}>{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

/** Small uppercase label above a metric. */
export function Eyebrow({ className, children }: { className?: string; children: React.ReactNode }) {
  return <p className={cn("text-[12px] font-semibold tracking-wider text-muted-foreground uppercase", className)}>{children}</p>;
}

export function StatTile({
  label,
  value,
  delta,
  hint,
  icon,
  tone = "neutral",
  dark = false,
}: {
  label: string;
  value: string;
  delta?: { text: string; good: boolean | null };
  hint?: string;
  icon?: LucideIcon;
  tone?: Tone;
  dark?: boolean;
}) {
  const deltaTone = delta?.good === true ? "good" : delta?.good === false ? "warn" : "neutral";
  return (
    <Card dark={dark}>
      <div className="flex items-start justify-between gap-3">
        <Eyebrow className={cn("pt-1", dark && "text-white/60")}>{label}</Eyebrow>
        {icon && <IconTile icon={icon} tone={tone} size="sm" dark={dark} />}
      </div>
      <p className="mt-3 text-[28px] leading-9 font-bold tracking-tight sm:text-[32px] sm:leading-10">{value}</p>
      {(delta || hint) && (
        <div className={cn("mt-3 flex flex-wrap items-center gap-2 border-t border-dashed pt-3 text-[13px]", dark && "border-white/15")}>
          {delta && (
            <Badge tone={deltaTone} dark={dark}>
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
  const sizes = { sm: "size-8 rounded-md text-[14px]", md: "size-10 rounded-lg text-[17px]", lg: "size-14 rounded-lg text-[24px]" };
  return (
    <span className={cn("flex shrink-0 items-center justify-center font-bold", dark ? "bg-white text-surface-dark" : "bg-surface-dark text-white", sizes[size], className)} aria-label={`Treino ${letter}`}>
      {letter}
    </span>
  );
}
