"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Attempts } from "@/components/game/Attempts";
import { Crown } from "@/components/game/Crown";
import { useGame } from "@/lib/api/GameProvider";
import { FameIcon, HomeIcon, PracticeIcon, ProfileIcon } from "./icons";
import { SignInSheet } from "./SignInSheet";

const items = [
  { href: "/", label: "Home", icon: HomeIcon },
  { href: "/practice", label: "Practice", icon: PracticeIcon },
  { href: "/hall-of-fame", label: "Hall of Fame", icon: FameIcon },
  { href: "/profile", label: "Profile", icon: ProfileIcon },
];

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { home } = useGame();
  const [signIn, setSignIn] = useState(false);
  const focused = path === "/build" || path === "/setup" || path === "/match/preview";
  const data = home.status === "ready" ? home.data : null;

  // A match fills the screen: nothing to wander off to by accident.
  if (path.startsWith("/match/") && path !== "/match/preview") return <main id="main" className="mx-auto max-w-6xl px-4 sm:px-6">{children}</main>;

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-chalk focus:px-4 focus:py-3 focus:text-ground">
        Skip to content
      </a>
      <header className="border-b border-rule">
        <div className="mx-auto grid h-16 max-w-6xl grid-cols-[auto_1fr] items-center gap-6 px-4 sm:px-6 md:grid-cols-[1fr_auto_1fr]">
          <Link href="/" className="flex min-h-11 items-center gap-2 whitespace-nowrap font-display text-2xl font-bold">
            <Crown className="size-5 text-chalk" />
            Cricket Crown
          </Link>
          <nav aria-label="Main" className="hidden md:block">
            <ul className="flex">
              {items.map(({ href, label }) => {
                const on = href === "/" ? path === "/" : path.startsWith(href);
                return (
                  <li key={href}>
                    <Link href={href} aria-current={on ? "page" : undefined} className={`flex h-16 items-center border-b-2 px-4 font-medium ${on ? "border-chalk" : "border-transparent text-muted hover:text-chalk"}`}>
                      {label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <div className="flex min-h-11 items-center justify-end gap-4">
            {data?.attempts.limited && <Attempts left={data.attempts.left} max={data.attempts.max} />}
            {data && !data.viewer && (
              <button type="button" onClick={() => setSignIn(true)} className="hidden min-h-11 font-semibold underline underline-offset-4 md:block">
                Sign in
              </button>
            )}
            {data?.viewer && <span className="hidden max-w-32 truncate font-semibold md:block">{data.viewer.name}</span>}
          </div>
        </div>
      </header>

      <main id="main" className={`mx-auto max-w-6xl px-4 sm:px-6 ${focused ? "" : "pb-32 md:pb-16"}`}>
        {children}
      </main>

      {!focused && <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-rule bg-board pb-[env(safe-area-inset-bottom)] md:hidden">
        <ul className="grid grid-cols-4">
          {items.map(({ href, label, icon: I }) => {
            const on = href === "/" ? path === "/" : path.startsWith(href);
            return (
              <li key={href}>
                <Link href={href} aria-current={on ? "page" : undefined} className={`flex h-16 flex-col items-center justify-center gap-1 border-t-2 text-xs font-medium ${on ? "border-chalk" : "border-transparent text-muted"}`}>
                  <I />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>}

      <SignInSheet open={signIn} onOpenChange={setSignIn} />
    </>
  );
}
