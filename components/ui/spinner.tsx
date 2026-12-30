import { Loader2Icon } from "lucide-react"
import { cn } from "@/lib/utils"

/** The one spinner of the app: an action or a small block is running. Decorative: say what is loading in text or `aria-busy`. */
function Spinner({ className, ...props }: React.ComponentProps<typeof Loader2Icon>) {
  return <Loader2Icon data-slot="spinner" className={cn("size-4 animate-spin", className)} aria-hidden {...props} />
}

export { Spinner }
