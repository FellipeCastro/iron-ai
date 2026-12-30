import Image from "next/image";
import Link from "@/components/ui/link";
import iconBlack from "@/public/assets/logo-icon-black.png";
import iconWhite from "@/public/assets/logo-icon-white.png";
import textBlack from "@/public/assets/logo-text-black.png";
import textWhite from "@/public/assets/logo-text-white.png";

// Imported, not referenced by path: the URL carries a hash of the file, so a redrawn logo never comes from an old cache.
const FILES = { black: { icon: iconBlack, text: textBlack }, white: { icon: iconWhite, text: textWhite } };

export function Logo({ className = "", variant = "black" }: { className?: string; variant?: "black" | "white" }) {
  // The black logo is monochrome: inverting it gives the white one on the dark theme.
  const themed = variant === "black" ? "dark:invert" : "";
  const { icon, text } = FILES[variant];
  return (
    <Link href="/" className={`flex items-center gap-[3px] ${className}`} aria-label="Iron AI">
      <Image src={icon} alt="" sizes="40px" className={`h-[26px] w-auto sm:h-[30px] ${themed}`} />
      <Image src={text} alt="Iron AI" sizes="130px" className={`h-[20px] w-auto sm:h-[23px] ${themed}`} />
    </Link>
  );
}
