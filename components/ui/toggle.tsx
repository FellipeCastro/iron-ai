"use client"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Toggle as TogglePrimitive } from "radix-ui"

const toggleVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-full text-sm font-medium whitespace-nowrap transition-[color,box-shadow] outline-none hover:bg-muted hover:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 data-[state=on]:bg-accent data-[state=on]:text-accent-foreground dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        outline:
          "border border-input bg-transparent shadow-xs hover:bg-accent hover:text-accent-foreground",
        // Iron AI selection pill: outlined when off, solid black when on.
        pill:
          "border border-border bg-background text-[13px] font-semibold text-strong hover:bg-accent hover:text-strong data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground",
        // Segmented control item; put the group on a track: <ToggleGroup className="rounded-full bg-muted p-1">.
        segmented:
          "min-h-9 px-2 py-1 text-[13px] text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-white dark:data-[state=on]:bg-white/10 data-[state=on]:text-foreground data-[state=on]:shadow-[0_2px_8px_rgba(0,0,0,0.08)] sm:px-3.5",
        // A row of plain words: the chosen one is black and bold.
        tab: "bg-transparent px-0 text-[14px] text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-transparent data-[state=on]:font-bold data-[state=on]:text-foreground",
      },
      size: {
        xl: "h-10 min-w-10 px-4",
        auto: "h-auto",
        default: "h-9 min-w-9 px-2",
        sm: "h-8 min-w-8 px-1.5",
        lg: "h-10 min-w-10 px-2.5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Toggle({
  className,
  variant,
  size,
  ...props
}: React.ComponentProps<typeof TogglePrimitive.Root> &
  VariantProps<typeof toggleVariants>) {
  return (
    <TogglePrimitive.Root
      data-slot="toggle"
      className={cn(toggleVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Toggle, toggleVariants }
