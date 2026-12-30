import * as React from "react"
import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-12 w-full min-w-0 appearance-none rounded-full border border-transparent bg-field px-5 py-1 text-[16px] transition-[color,box-shadow,border-color] outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-[14px] placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
        // iOS zooms the page when a focused field has less than 16px of text: only a mouse gets the smaller size.
        "sm:pointer-fine:text-[14px]",
        "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/15",
        // Fields focused behind the sticky header or the bottom nav scroll clear of them.
        "scroll-mt-24 scroll-mb-32",
        "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    />
  )
}

export { Input }
