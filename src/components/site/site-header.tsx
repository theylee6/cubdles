"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { Wordmark } from "@/components/brand";
import { buttonClasses } from "@/components/ui/button";
import { publicEnv } from "@/lib/env";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/how-it-works", label: "How it works" },
  { href: "/safety", label: "Safety" },
  {
    href: "/pricing",
    label: publicEnv.NEXT_PUBLIC_MONETISATION_ENABLED
      ? "Membership"
      : "Free to use",
  },
  { href: "/about", label: "About" },
];

export function SiteHeader() {
  const pathname = usePathname();
  // The menu belongs to the page it was opened on, so navigating closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  // The home page opens on an evening scene, so its header is dark too.
  const night = pathname === "/";

  return (
    <header
      className={cn(
        "sticky top-0 z-40 backdrop-blur-md",
        night
          ? "bg-night/90 text-cream-text"
          : "border-b border-oat/60 bg-cream/85",
      )}
    >
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:rounded-full focus:bg-cocoa focus:px-4 focus:py-2 focus:text-cream"
      >
        Skip to content
      </a>
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-5 sm:px-8">
        <Link href="/" aria-label="Cubdles home" className="rounded-lg">
          <Wordmark tone={night ? "night" : "day"} />
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={pathname === item.href ? "page" : undefined}
              className={cn(
                "rounded-full px-4 py-2 text-[15px] transition-colors",
                night
                  ? "text-cream-text/80 hover:bg-night-2 hover:text-cream-text"
                  : "text-mocha hover:bg-linen hover:text-cocoa",
                pathname === item.href && (night ? "text-cream-text" : "text-cocoa"),
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <Link
            href="/login"
            className={buttonClasses(
              "ghost",
              "sm",
              night ? "text-cream-text hover:bg-night-2" : undefined,
            )}
          >
            Log in
          </Link>
          <Link
            href="/join"
            className={buttonClasses(
              "primary",
              "sm",
              night
                ? "bg-amber text-night shadow-[0_6px_18px_rgb(242_166_90/0.35)] hover:bg-amber-soft"
                : undefined,
            )}
          >
            Join Cubdles
          </Link>
        </div>

        <button
          type="button"
          className={cn(
            "inline-flex size-11 items-center justify-center rounded-full md:hidden",
            night ? "text-cream-text hover:bg-night-2" : "text-cocoa hover:bg-linen",
          )}
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpenOn(open ? null : pathname)}
        >
          {open ? (
            <X className="size-5" strokeWidth={1.5} />
          ) : (
            <Menu className="size-5" strokeWidth={1.5} />
          )}
        </button>
      </div>

      <div
        id="mobile-nav"
        hidden={!open}
        className="border-t border-oat/60 bg-cream md:hidden"
      >
        <nav aria-label="Main mobile" className="flex flex-col gap-1 px-5 py-4">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-2xl px-4 py-3 text-lg text-cocoa hover:bg-linen"
            >
              {item.label}
            </Link>
          ))}
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Link href="/login" className={buttonClasses("secondary", "md")}>
              Log in
            </Link>
            <Link href="/join" className={buttonClasses("primary", "md")}>
              Join
            </Link>
          </div>
        </nav>
      </div>
    </header>
  );
}
