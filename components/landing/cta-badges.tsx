import Link from "@/components/ui/link";
import { Button } from "@/components/ui/button";
import { SIGN_IN_URL, SIGN_UP_URL } from "@/lib/routes";
import { cn } from "@/lib/utils";

export { SIGN_IN_URL, SIGN_UP_URL } from "@/lib/routes";

type BadgeSize = "sm" | "lg";

// "sm" is the header size (h-11), between the Button sizes "sm" and "default".
const sizes: Record<BadgeSize, string> = {
  sm: "h-10 px-5 text-[14px] sm:h-11 sm:px-5 sm:text-[15px]",
  lg: "",
};

/** `signIn` adds "Entrar" next to the main button, for who already has an account. */
export function CtaBadges({ size = "lg", signIn = false, className = "" }: { size?: BadgeSize; signIn?: boolean; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-3", className)}>
      <Button size="lg" asChild className={cn(sizes[size], signIn && "max-sm:px-5")}>
        <Link href={SIGN_UP_URL}>Começar teste grátis</Link>
      </Button>
      {signIn && (
        <Button variant="outline" size="lg" asChild className={cn(sizes[size], "max-sm:px-5")}>
          <Link href={SIGN_IN_URL}>Entrar</Link>
        </Button>
      )}
    </div>
  );
}
