import { ChevronRight, type LucideIcon } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { panelClass } from "./ui";

/** White card with one row per setting and its name above it. `title` is read out only when `hiddenTitle` is set. */
export function SettingsGroup({ title, hiddenTitle = false, children }: { title: string; hiddenTitle?: boolean; children: React.ReactNode }) {
  return (
    <section>
      <h2 className={cn("mb-2 px-1 text-[13px] leading-5 font-medium text-strong", hiddenTitle && "sr-only")}>{title}</h2>
      <div className={cn(panelClass, "divide-y divide-divider overflow-hidden")}>{children}</div>
    </section>
  );
}

/** The whole row is the control: put it on the button, link or dialog/menu trigger around `SettingsRow`. */
export const settingsRowClass =
  "flex min-h-13 w-full items-center gap-3 px-4 py-3 text-left transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-50 data-[state=open]:bg-accent sm:min-h-15 sm:px-6";

/** Inside of a row: icon and name on the left, current value and arrow on the right. */
export function SettingsRow({
  icon: Icon,
  label,
  value,
  loading = false,
  danger = false,
}: {
  icon: LucideIcon;
  label: string;
  value?: string;
  loading?: boolean;
  danger?: boolean;
}) {
  return (
    <>
      <Icon className={cn("size-5 shrink-0", danger ? "text-danger" : "text-strong")} strokeWidth={1.75} aria-hidden />
      <span className={cn("shrink-0 text-[14px] leading-5 font-medium", danger && "text-danger")}>{label}</span>
      <span className="ml-auto min-w-0 truncate text-[13px] leading-5 text-muted-foreground">{value}</span>
      {loading ? <Spinner className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
    </>
  );
}
