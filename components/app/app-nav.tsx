"use client";

import Link from "@/components/ui/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { APP_NAV, DASHBOARD_URL, EXERCISES_URL, ROUTINE_URL, SETTINGS_URL } from "@/lib/routes";
import { BarsIcon, DumbbellIcon, GearIcon, HomeIcon } from "./icons";

const NAV_ICON = {
  [DASHBOARD_URL]: HomeIcon,
  [ROUTINE_URL]: DumbbellIcon,
  [EXERCISES_URL]: BarsIcon,
  [SETTINGS_URL]: GearIcon,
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
            className={`rounded-full px-3 py-2 text-[15px] font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 ${
              active ? "font-semibold" : "text-subtle hover:text-foreground"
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
              className={`flex h-14 flex-col items-center justify-center gap-1 rounded-2xl text-[11px] font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset ${
                active ? "font-semibold text-foreground" : "text-faint active:text-foreground"
              }`}
            >
              <Icon className="size-[22px]" strokeWidth={active ? 2.4 : 1.8} />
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
      className="fixed inset-x-0 bottom-0 z-40 border-t border-hairline bg-background/80 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl backdrop-saturate-150 lg:hidden"
    >
      <Suspense fallback={<TabLinks pathname={null} />}>
        <ActiveTabs />
      </Suspense>
    </nav>
  );
}
