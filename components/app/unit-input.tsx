import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** Number field with its unit inside ("45 kg"). Focusing it selects the value, so typing replaces it. */
export function UnitInput({
  unit,
  kind,
  className,
  wrapperClassName,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "type" | "inputMode"> & {
  unit: string;
  /** Phone keyboard: digits only, or digits with the decimal separator. */
  kind: "integer" | "decimal";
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
          "h-10 pr-11 pl-4 font-semibold max-[22.4rem]:pr-10 max-[22.4rem]:pl-3 tabular-nums",
          className,
        )}
        {...props}
      />
      <span
        aria-hidden
        className={cn("pointer-events-none absolute inset-y-0 right-4 flex max-[22.4rem]:right-2.5 items-center text-[12px]", "text-muted-foreground")}
      >
        {unit}
      </span>
    </span>
  );
}
