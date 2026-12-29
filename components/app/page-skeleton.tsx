import { Skeleton } from "@/components/ui/skeleton";

export function PageSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div>
      <Skeleton className="h-3 w-24 rounded-md bg-divider" />
      <Skeleton className="mt-1.5 h-7 w-56 max-w-full sm:h-8 rounded-md bg-divider" />
      <div className="mt-4 grid gap-3 sm:mt-5 sm:gap-4 md:grid-cols-3">
        {Array.from({ length: cards }, (_, i) => (
          <Skeleton key={i} className="h-[180px] rounded-lg border bg-card shadow-panel" />
        ))}
      </div>
    </div>
  );
}
