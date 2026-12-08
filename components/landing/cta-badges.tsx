import Link from "next/link";
import { Button } from "@/components/ui/button";
import { SIGN_IN_URL, SIGN_UP_URL } from "@/lib/routes";
import { cn } from "@/lib/utils";

export { SIGN_IN_URL, SIGN_UP_URL } from "@/lib/routes";

type BadgeSize = "sm" | "lg";

// "sm" is the header size (h-10), between the Button sizes "sm" and "default".
const sizes: Record<BadgeSize, string> = {
  sm: "h-10 px-5 text-[15px] font-semibold",
  lg: "",
};

export function CtaBadges({ size = "lg", className = "" }: { size?: BadgeSize; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-3", className)}>
      <Button size="lg" asChild className={sizes[size]}>
        <Link href={SIGN_UP_URL}>Assinar agora</Link>
      </Button>
      <Button variant="outline" size="lg" asChild className={cn("border-line hover:bg-background hover:opacity-85", sizes[size])}>
        <Link href={SIGN_IN_URL}>Entrar</Link>
      </Button>
    </div>
  );
}
