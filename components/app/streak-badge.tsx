"use client";

import { Flame } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { plural } from "@/lib/format";

/** The streak at the top of the dashboard. Phones show only the number, so a tap says what it counts. */
export function StreakBadge({ streak }: { streak: number }) {
  const label = plural(streak, "semana seguida", "semanas seguidas");
  return (
    <Dialog>
      <DialogTrigger
        // `after` makes the tap area 44px tall on phones, around the 36px pill.
        className="relative inline-flex h-9 cursor-pointer items-center gap-1 rounded-full bg-card px-3 text-[14px] font-bold tabular-nums shadow-panel outline-none after:absolute after:-inset-1 focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:border sm:h-11 sm:px-4"
      >
        <Flame className="size-4 text-brand" aria-hidden />
        {streak}
        <span className="font-medium max-sm:sr-only"> {label}</span>
      </DialogTrigger>
      <DialogContent showCloseButton={false} className="max-w-[300px] sm:max-w-[320px]">
        <DialogHeader className="items-center">
          <Flame className="mt-1 mb-1 size-12 text-brand" aria-hidden />
          <DialogTitle>
            {streak} {label}
          </DialogTitle>
          <DialogDescription>Pelo menos um treino por semana.</DialogDescription>
        </DialogHeader>
        <DialogClose asChild>
          <Button size="lg" className="h-12 w-full sm:h-12">
            Fechar
          </Button>
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
