import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Spinner } from "@/components/ui/spinner"
import { Slot } from "radix-ui"

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-full text-[14px] font-semibold whitespace-nowrap transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        // Iron AI look: black pill with a fade on hover (was `buttonPrimary`).
        default: "bg-primary font-bold text-primary-foreground hover:opacity-85",
        // Was `buttonDanger`.
        destructive:
          "bg-destructive font-bold text-destructive-foreground hover:opacity-85 focus-visible:ring-destructive/20",
        // Was `buttonSecondary`.
        outline:
          "border border-border bg-background font-semibold hover:bg-accent hover:text-accent-foreground",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        ghost:
          "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
        // White pill for dark surfaces (e.g. the dashboard's next-workout card).
        inverse: "bg-white font-bold text-surface-dark hover:opacity-85",
      },
      size: {
        default: "h-11 px-5 text-[14px]",
        xs: "h-7 gap-1 px-3 text-xs [&_svg:not([class*='size-'])]:size-3",
        sm: "h-9 gap-1.5 px-4 text-[13px]",
        // Inline edit forms (history): small pill with 13px text.
        compact: "h-9 gap-1.5 px-4 text-[13px] [&_svg:not([class*='size-'])]:size-3.5",
        // The main action of a page or dialog.
        lg: "h-12 px-7 text-[15px] font-bold sm:h-14 sm:px-8 sm:text-[17px]",
        icon: "size-10",
        "icon-xs": "size-7 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-9",
        "icon-lg": "size-12",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  loading = false,
  disabled,
  children,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
    /** The action is running: shows a spinner (in place of the icon, on icon buttons) and blocks new clicks. Not for `asChild`. */
    loading?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }), loading && "disabled:opacity-70")}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {/* Slot takes a single child, so the spinner is only for real buttons. */}
      {asChild ? (
        children
      ) : (
        <>
          {loading && <Spinner />}
          {!(loading && size?.startsWith("icon")) && children}
        </>
      )}
    </Comp>
  )
}

export { Button, buttonVariants }
