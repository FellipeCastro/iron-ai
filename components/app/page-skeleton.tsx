import { Skeleton } from "@/components/ui/skeleton";

export function PageSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div>
      <Skeleton className="h-4 w-28 rounded-md bg-divider" />
      <Skeleton className="mt-3 h-9 w-72 sm:mt-4 sm:h-11 max-w-full rounded-md bg-divider" />
      <div className="mt-8 grid gap-6 md:grid-cols-3">
        {Array.from({ length: cards }, (_, i) => (
          <Skeleton key={i} className="h-[236px] rounded-lg border bg-card shadow-panel" />
        ))}
      </div>
    </div>
  );
}
