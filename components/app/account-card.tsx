"use client";

import { UserButton } from "@clerk/nextjs";
import { CircleUser } from "lucide-react";
import { Suspense } from "react";
import { THEME_OPTIONS } from "@/components/theme/theme-toggle";
import { useTheme } from "@/components/theme/use-theme";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { parseTheme } from "@/lib/theme";
import { AvatarSkeleton } from "./page-skeleton";
import { Card, CardTitle } from "./ui";

/** Profile, sign-out and theme for the screens without the top header (below `lg`), where these controls live. */
export function AccountCard({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  return (
    <Card className={className}>
      <CardTitle
        title="Perfil e aparência"
        subtitle="Toque na foto para ver o perfil ou sair"
        icon={CircleUser}
        action={
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary">
            {/* The gray circle behind it is the fallback: if Clerk's button fails on the server, the page still renders. */}
            <Suspense fallback={<AvatarSkeleton className="size-10" />}>
              <UserButton fallback={<AvatarSkeleton className="size-10" />} appearance={{ elements: { userButtonTrigger: "size-10", userButtonAvatarBox: "size-10" } }} />
            </Suspense>
          </span>
        }
      />
      <div className="mt-4">
        <p id="theme-label" className="text-[13px] font-semibold">
          Tema
        </p>
        <ToggleGroup
          type="single"
          variant="segmented"
          size="auto"
          spacing={1}
          aria-labelledby="theme-label"
          value={theme}
          // Radix emits "" when the active option is tapped again; one option must stay selected.
          onValueChange={(value) => value && setTheme(parseTheme(value))}
          className="mt-2 w-full rounded-full bg-muted p-1"
        >
          {THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
            <ToggleGroupItem key={value} value={value} className="flex-1 gap-1.5 max-[359px]:px-1 max-[359px]:[&>svg]:hidden">
              <Icon aria-hidden /> {label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
    </Card>
  );
}
