import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const RADIUS = 45;

/** A ring filled up to `progress` (0 to 1) around an icon. */
export function Ring({ icon: Icon, progress, label, record = false, className }: { icon: LucideIcon; progress: number; label: string; record?: boolean; className?: string }) {
  const filled = Math.min(1, Math.max(0, progress));
  return (
    <div className={cn("relative shrink-0", className)}>
      <svg viewBox="0 0 100 100" role="img" aria-label={label} className={cn("size-full -rotate-90", record ? "text-record" : "text-foreground")}>
        <circle cx={50} cy={50} r={RADIUS} fill="none" stroke="var(--muted)" strokeWidth={6} />
        {filled > 0 && (
          <circle
            cx={50}
            cy={50}
            r={RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth={6}
            strokeLinecap={filled < 1 ? "round" : "butt"}
            pathLength={100}
            strokeDasharray={`${filled * 100} 100`}
          />
        )}
      </svg>
      <span className="absolute inset-0 m-auto flex size-10 items-center justify-center rounded-full bg-muted sm:size-11" aria-hidden>
        <Icon className="size-4.5 sm:size-5" />
      </span>
    </div>
  );
}
