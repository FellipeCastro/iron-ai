import { Logo } from "@/components/brand/logo";
import { Skeleton } from "@/components/ui/skeleton";
import { WEEKDAYS } from "@/lib/format";
import { EXERCISES_URL, HISTORY_URL, ROUTINE_URL } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { Card, PageHeader, panelClass, panelDarkClass } from "./ui";

// One skeleton per page, with the blocks of the real page in the same place and size, so nothing jumps when the data
// arrives. A page that changes its layout changes its skeleton here.

const times = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Hidden from screen readers and out of reach (`inert`): they only hear that the page is loading. */
function Loading({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <p role="status" className="sr-only">
        Carregando…
      </p>
      <div aria-hidden inert>
        {children}
      </div>
    </div>
  );
}

const Bar = ({ className }: { className?: string }) => <Skeleton className={cn("h-3 rounded-full", className)} />;

/** A white pill or circle straight on the page background. */
const Pill = ({ className }: { className?: string }) => <Skeleton className={cn("rounded-full bg-card shadow-panel dark:bg-divider", className)} />;

function TitleBars() {
  return (
    <div className="grid gap-2">
      <Bar className="h-4 w-32" />
      <Bar className="w-44" />
    </div>
  );
}

function Tiles() {
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-3">
      {times(3).map((i) => (
        <Card key={i} className="p-3.5 max-[22.4rem]:p-2.5 sm:p-4">
          <Bar className="my-1 h-5 w-12" />
          <Bar className="mt-2 w-16 max-w-full" />
        </Card>
      ))}
    </div>
  );
}

/** A list row: letter tile and three lines. */
function SessionRow() {
  return (
    <div className={cn(panelClass, "flex items-center gap-3 p-2.5 pr-3.5")}>
      <Skeleton className="size-15 shrink-0 rounded-2xl max-[22.4rem]:size-12" />
      <div className="grid min-w-0 flex-1 gap-2">
        <Bar className="w-3/5" />
        <Bar className="w-1/4" />
        <Bar className="h-2.5 w-2/5" />
      </div>
    </div>
  );
}

const Chart = () => <Skeleton className="mt-4 h-[180px] rounded-2xl sm:h-[220px]" />;

export function DashboardSkeleton() {
  return (
    <Loading>
      <PageHeader
        title={
          <>
            <Logo className="lg:hidden" />
            <span className="max-lg:sr-only">Visão geral</span>
          </>
        }
        actions={<Pill className="h-9 w-20 sm:h-11 sm:w-40" />}
      />
      <div className="mt-4 grid grid-cols-7 sm:mt-6">
        {WEEKDAYS.map((d) => (
          <div key={d.iso} className="flex h-[58px] flex-col items-center gap-1.5 sm:h-[66px]">
            <Pill className="size-8 sm:size-10" />
            <Pill className="h-2.5 w-4" />
          </div>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:mt-6 sm:gap-4">
        {times(2).map((i) => (
          <Card key={i} className="p-4 sm:p-5">
            <Bar className="my-1 h-5 w-14" />
            <Bar className="mt-2 w-24 max-w-full" />
            <Skeleton className="mx-auto mt-3 size-22 rounded-full sm:size-24" />
          </Card>
        ))}
      </div>
      <div className={cn(panelClass, panelDarkClass, "mt-3 h-[82px] animate-pulse motion-reduce:animate-none sm:mt-4 sm:h-[90px]")} />
      <Pill className="mt-8 mb-4 h-4 w-36" />
      <div className="grid gap-2.5">
        {times(3).map((i) => (
          <SessionRow key={i} />
        ))}
      </div>
    </Loading>
  );
}

export function ExercisesSkeleton() {
  return (
    <Loading>
      <PageHeader title="Evolução" />
      <Pill className="mt-4 h-12 sm:mt-6" />
      <div className="mt-1 flex h-10 items-center gap-5 overflow-hidden">
        {times(5).map((i) => (
          <Pill key={i} className="h-3 w-14 shrink-0" />
        ))}
      </div>
      <div className="mt-8 grid gap-2">
        {times(7).map((i) => (
          <div key={i} className={cn(panelClass, "flex h-16 items-center justify-between gap-3 rounded-2xl px-3.5 sm:px-4")}>
            <div className="grid flex-1 gap-2">
              <Bar className="w-1/2" />
              <Bar className="h-2.5 w-1/4" />
            </div>
            <Bar className="w-12" />
          </div>
        ))}
      </div>
    </Loading>
  );
}

export function ExerciseSkeleton() {
  return (
    <Loading>
      <PageHeader back={{ href: EXERCISES_URL, label: "Evolução" }} title={<Pill className="mx-auto h-5 w-40 sm:mx-0 sm:h-7 sm:w-64" />} />
      <Card className="mt-4 grid grid-cols-2 sm:mt-6">
        {times(2).map((i) => (
          <div key={i} className="flex flex-col items-center gap-2">
            <Bar className="w-20" />
            <Bar className="h-6 w-16" />
            <Bar className="h-2.5 w-10" />
          </div>
        ))}
      </Card>
      <Pill className="mt-3 h-11 sm:mt-4" />
      <Card className="mt-3 sm:mt-4">
        <Bar className="h-4 w-20" />
        <Chart />
      </Card>
      <Card className="mt-3 grid gap-5 sm:mt-4">
        <Bar className="h-4 w-32" />
        {times(4).map((i) => (
          <div key={i} className="flex flex-col gap-3 sm:flex-row sm:gap-8">
            <Bar className="w-12" />
            <Bar className="h-5 w-56" />
          </div>
        ))}
      </Card>
    </Loading>
  );
}

export function HistorySkeleton() {
  return (
    <Loading>
      <PageHeader back={{ href: ROUTINE_URL, label: "Treinos" }} title="Histórico" />
      <div className="mt-4 grid gap-3 sm:mt-6 sm:gap-4">
        <Tiles />
        <Card>
          <TitleBars />
          <Skeleton className="mt-3 h-[164px] rounded-2xl" />
        </Card>
      </div>
      <Pill className="mt-5 mb-3 h-4 w-40 sm:mt-6" />
      <div className="grid gap-2.5">
        {times(4).map((i) => (
          <SessionRow key={i} />
        ))}
      </div>
    </Loading>
  );
}

export function SessionSkeleton() {
  return (
    <Loading>
      <PageHeader back={{ href: HISTORY_URL, label: "Histórico" }} title={<Pill className="mx-auto h-5 w-40 sm:mx-0 sm:h-7 sm:w-64" />} />
      <div className="mt-4 sm:mt-6">
        <Tiles />
      </div>
      <Pill className="mt-16 h-12" />
      <div className="mt-3 grid gap-3 sm:mt-4 sm:gap-4">
        {times(2).map((i) => (
          <Card key={i} className="grid gap-2 p-3 sm:p-4">
            <div className="flex h-10 items-center justify-between">
              <TitleBars />
              <Bar className="size-4" />
            </div>
            {times(3).map((row) => (
              <Skeleton key={row} className="h-10 rounded-full" />
            ))}
            <Pill className="mt-1 h-10 sm:w-40" />
          </Card>
        ))}
      </div>
    </Loading>
  );
}

export function RoutineSkeleton() {
  return (
    <Loading>
      <PageHeader title="Treinos" actions={<Pill className="h-9 w-28" />} />
      <div className="mt-4 flex h-[60px] gap-4 sm:mt-6">
        {times(4).map((i) => (
          <Pill key={i} className="size-10" />
        ))}
      </div>
      <Pill className="mt-5 mb-4 h-5 w-40" />
      <Pill className="h-12" />
      <div className="mt-3 grid gap-3 sm:gap-4">
        {times(3).map((i) => (
          <Card key={i}>
            <div className="flex items-center justify-between">
              <TitleBars />
              <Bar className="size-4" />
            </div>
            <Skeleton className="mt-3 h-30 rounded-xl" />
            <Pill className="mt-3 h-10 sm:w-40" />
          </Card>
        ))}
      </div>
    </Loading>
  );
}

/** The profile card of Configurações, also while Clerk loads the user. */
export function ProfileSkeleton() {
  return (
    <div className={cn(panelClass, "flex items-center gap-4 p-4 sm:px-6 sm:py-5")} aria-hidden>
      <AvatarSkeleton className="size-14" />
      <div className="grid min-w-0 gap-2.5 py-1">
        <Bar className="h-4 w-36" />
        <Bar className="w-48 max-w-full" />
        <Bar className="w-20" />
      </div>
    </div>
  );
}

/** Rows per group: Conta, Treino, Geral, Suporte, and the last one, without a title. */
const SETTINGS_GROUPS = [{ rows: 2 }, { rows: 4 }, { rows: 1 }, { rows: 3 }, { rows: 2, untitled: true }];

export function SettingsSkeleton() {
  return (
    <Loading>
      <PageHeader title="Configurações" />
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-5 sm:mt-6 sm:gap-6">
        <ProfileSkeleton />
        {SETTINGS_GROUPS.map(({ rows, untitled }, i) => (
          <div key={i}>
            {!untitled && <Bar className="mx-1 mt-1 mb-3 w-16" />}
            <div className={cn(panelClass, "divide-y divide-divider overflow-hidden")}>
              {times(rows).map((row) => (
                <div key={row} className="flex min-h-13 items-center gap-3 px-4 sm:min-h-15 sm:px-6">
                  <Skeleton className="size-5 rounded-md" />
                  <Bar className="w-28" />
                  <Bar className="ml-auto w-14" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Loading>
  );
}

/** /assinar: the line under the title, the two plans and the button. */
export function PlansSkeleton() {
  return (
    <Loading>
      <Bar className="mx-auto mt-3 mb-8 w-56 sm:mb-11" />
      <div className="grid gap-4 md:grid-cols-2">
        {times(2).map((i) => (
          <Card key={i} className="p-5 sm:p-6">
            <Bar className="my-1 h-4 w-20" />
            <Bar className="mt-4 h-7 w-32" />
            <Bar className="mt-4 mb-1 w-48 max-w-full" />
          </Card>
        ))}
      </div>
      <Skeleton className="mx-auto mt-6 h-12 rounded-full sm:h-14 sm:w-56" />
    </Loading>
  );
}

/** Clerk's sign-in and sign-up form, which only appears after its script loads. */
export function AuthSkeleton() {
  return (
    <div className="w-full max-w-[400px]">
      <Loading>
        <Card className="grid min-h-[520px] content-start gap-4 p-6 sm:p-8">
          <Bar className="mx-auto h-5 w-40" />
          <Bar className="mx-auto w-56 max-w-full" />
          <Skeleton className="mt-3 h-11 rounded-full" />
          <Bar className="mt-3 w-24" />
          <Skeleton className="h-12 rounded-full" />
          <Skeleton className="mt-2 h-12 rounded-full" />
        </Card>
      </Loading>
    </div>
  );
}

/** The profile photo, while Clerk loads. */
export const AvatarSkeleton = ({ className }: { className?: string }) => <Skeleton className={cn("size-9 shrink-0 rounded-full", className)} aria-hidden />;
