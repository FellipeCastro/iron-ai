import { Skeleton } from "@/components/ui/skeleton";

export function PageSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div>
      <Skeleton className="h-4 w-20 rounded-full bg-divider" />
      <Skeleton className="mt-4 h-11 w-72 max-w-full rounded-full bg-divider" />
      <div className="mt-12 grid gap-6 md:grid-cols-3">
        {Array.from({ length: cards }, (_, i) => (
          <Skeleton key={i} className="h-[236px] rounded-card bg-card shadow-card" />
        ))}
      </div>
    </div>
  );
}
