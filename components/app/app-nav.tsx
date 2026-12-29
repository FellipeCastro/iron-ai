"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { APP_NAV, DASHBOARD_URL, EXERCISES_URL, ROUTINE_URL, SETTINGS_URL } from "@/lib/routes";
import { HomeIcon, ListIcon, SlidersIcon, TrendIcon } from "./icons";

const NAV_ICON = {
  [DASHBOARD_URL]: HomeIcon,
  [ROUTINE_URL]: ListIcon,
  [EXERCISES_URL]: TrendIcon,
  [SETTINGS_URL]: SlidersIcon,
} as const;

const isActive = (pathname: string | null, match: readonly string[]) =>
  !!pathname && match.some((href) => pathname === href || pathname.startsWith(`${href}/`));

function NavLinks({ pathname, className }: { pathname: string | null; className: string }) {
  return (
    <nav className={`flex items-center gap-1 ${className}`}>
      {APP_NAV.map((item) => {
        const active = isActive(pathname, item.match);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`rounded-md px-3.5 py-2 text-[14px] font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 ${
              active ? "text-brand" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function ActiveNav({ className }: { className: string }) {
  return <NavLinks pathname={usePathname()} className={className} />;
}

// The pathname is request data, so the active pill streams in; the static links render immediately.
export function AppNav({ className = "" }: { className?: string }) {
  return (
    <Suspense fallback={<NavLinks pathname={null} className={className} />}>
      <ActiveNav className={className} />
    </Suspense>
  );
}

function TabLinks({ pathname }: { pathname: string | null }) {
  return (
    <ul className="mx-auto grid max-w-[520px] grid-cols-4">
      {APP_NAV.map((item) => {
        const active = isActive(pathname, item.match);
        const Icon = NAV_ICON[item.href as keyof typeof NAV_ICON];
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex h-14 flex-col items-center justify-center gap-0.5 rounded-md text-[11px] font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset ${
                active ? "text-brand" : "text-subtle active:text-foreground"
              }`}
            >
              <span className={`flex h-6 w-11 items-center justify-center rounded-md transition-colors ${active ? "bg-brand/10" : ""}`}>
                <Icon className="size-5" />
              </span>
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function ActiveTabs() {
  return <TabLinks pathname={usePathname()} />;
}

/** Thumb-reach tab bar for phones; the top nav takes over from `lg`. */
export function BottomNav() {
  return (
    <nav
      aria-label="Navegação principal"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
    >
      <Suspense fallback={<TabLinks pathname={null} />}>
        <ActiveTabs />
      </Suspense>
    </nav>
  );
}
