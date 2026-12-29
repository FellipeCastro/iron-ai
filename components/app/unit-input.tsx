import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** Number field with its unit inside ("45 kg"). Focusing it selects the value, so typing replaces it. */
export function UnitInput({
  unit,
  kind,
  dark = false,
  className,
  wrapperClassName,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "type" | "inputMode"> & {
  unit: string;
  /** Phone keyboard: digits only, or digits with the decimal separator. */
  kind: "integer" | "decimal";
  /** On a dark card. */
  dark?: boolean;
  wrapperClassName?: string;
}) {
  return (
    <span className={cn("relative block", wrapperClassName)}>
      <Input
        type="text"
        inputMode={kind === "integer" ? "numeric" : "decimal"}
        enterKeyHint="done"
        autoComplete="off"
        onFocus={(e) => e.currentTarget.select()}
        className={cn(
          "pr-11 pl-3 font-semibold tabular-nums",
          dark && "border-white/15 bg-white/5 text-white focus-visible:border-white/40 focus-visible:ring-white/15",
          className,
        )}
        {...props}
      />
      <span
        aria-hidden
        className={cn("pointer-events-none absolute inset-y-0 right-3 flex items-center text-[13px]", dark ? "text-white/60" : "text-muted-foreground")}
      >
        {unit}
      </span>
    </span>
  );
}
