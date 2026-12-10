"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, ChevronRight, Home, Menu, X } from "lucide-react";
import { AdminNav } from "@/components/admin/admin-nav";
import { LiveSync } from "@/components/live-sync";
import { SoundCues } from "@/components/sound-cues";
import { AppViewport } from "@/components/employee/app-viewport";
import { CallProvider } from "@/components/calls/call-provider";
import { fillsWindow } from "@/lib/full-window";
import type { AdminBadges } from "@/lib/admin-badges";
import { cn } from "@/lib/utils";
import { EditLock } from "@/components/admin/edit-lock";

// The sidebar layout only works at desktop widths — on a phone (the iOS
// sideload wrapper, or just Safari) a fixed 256px sidebar eats most of the
// screen and crushes the content next to it. Below lg, swap it for a top bar
// + slide-in drawer instead.

/** What the breadcrumb calls each section — the sidebar's own words. */
const PAGE_NAMES: Record<string, string> = {
  tasks: "Tasks",
  reviews: "Reviews",
  analytics: "Analytics",
  alerts: "Activity",
  chat: "Chat",
  employees: "Employees",
  requests: "Requests",
  payroll: "Payroll",
  attendance: "Attendance",
  settings: "Settings",
  projects: "Projects",
};

function pageName(pathname: string) {
  const section = pathname.split("/")[2];
  if (!section) return "Dashboard";
  return PAGE_NAMES[section] ?? "Projects";
}
export function AdminShell({
  children,
  badges,
  version,
  unlockedUntil,
}: {
  children: ReactNode;
  badges?: AdminBadges;
  /** The build this page was drawn by, so a deploy can ask for a reload. */
  version?: string;
  /**
   * When this session's hour of editing runs out (lib/admin-password.ts). The
   * server refuses an edit past it regardless; this is what asks for the
   * password before the manager runs into that.
   */
  unlockedUntil?: number;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  // Forms and lists read better in a narrow column, but the task board is a
  // matrix — it gets the whole window so it fits without sideways scrolling.
  // Style briefs too (2026-12-10: "why don't you make it full width").
  const wide = pathname.startsWith("/admin/tasks") || pathname.startsWith("/admin/briefs");

  // An open conversation and the WhatsApp tab fill the window and scroll
  // inside themselves, the way a messaging app does; every other page scrolls
  // as a page.
  const fill = fillsWindow(pathname);

  // On a phone the counts sit inside the closed menu, so the menu button
  // carries a dot when anything is waiting.
  const waiting = (badges?.reviews ?? 0) + (badges?.alerts ?? 0) + (badges?.chat ?? 0) + (badges?.requests ?? 0) > 0;

  // The sidebar is part of the window, not part of the page: it stays put
  // while the content scrolls, the way a desktop app behaves. The window is
  // the part of the screen you can see (.admin-shell, sized by AppViewport),
  // not 100vh: on an iPhone 100vh runs on under Safari's toolbar and under the
  // keyboard, which is where the message box went the moment you typed.
  return (
    // Calls ring on every page of the admin, and a call keeps going while you move between them.
    <CallProvider side="ADMIN">
      <div className="admin-shell flex overflow-hidden bg-paper">
        {/* Board, badges and review queue stay current on their own — and a
          deploy asks for a reload, because this page is from the build before it. */}
        <LiveSync version={version} />
        {/* One sound for a message, another for everything else. */}
        <SoundCues side="ADMIN" />
        {/* Sizes the frame to what is visible, so the keyboard never covers a message box. */}
        <AppViewport />
        {/* The hour, and the password that renews it. */}
        {unlockedUntil !== undefined && <EditLock unlockedUntil={unlockedUntil} />}
        <aside className="hidden w-64 shrink-0 overflow-y-auto border-r border-rail-line bg-rail lg:block">
          <AdminNav badges={badges} />
        </aside>

        {/* min-w-0 lets this column be narrower than its widest child. Without
          it one wide table stretched the column past the screen, and the right
          side of the page — the menu button with it — was cut off. */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="admin-topbar flex items-center justify-between border-b border-warm-line bg-paper-soft/90 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] lg:hidden">
            <span className="leading-tight">
              <span className="block font-display text-base font-semibold text-bark">NEON</span>
              <span className="block text-[9px] font-semibold uppercase tracking-[0.24em] text-clay-deep">
                Interior Design
              </span>
            </span>
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label={waiting ? "Open menu, something is waiting" : "Open menu"}
              className="relative rounded-lg p-2 text-bark/60 hover:bg-clay-soft/60"
            >
              <Menu size={20} />
              {waiting && (
                <span
                  className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-clay ring-2 ring-paper-soft"
                  aria-hidden
                />
              )}
            </button>
          </div>

          {/* The desktop bar: where you are, what is waiting, and the account you
            are signed in as. The phone keeps its own compact bar above. */}
          <div className="hidden items-center gap-4 border-b border-warm-line bg-paper-soft/80 px-8 py-3 lg:flex">
            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm text-bark/45">
              <Link
                href="/admin"
                aria-label="Dashboard"
                className="rounded-md p-1 transition-colors hover:bg-clay-soft/60 hover:text-bark"
              >
                <Home size={15} strokeWidth={1.75} />
              </Link>
              <ChevronRight size={13} strokeWidth={2} className="text-bark/25" />
              <span>Workspace</span>
              <ChevronRight size={13} strokeWidth={2} className="text-bark/25" />
              <span className="truncate font-medium text-bark">{pageName(pathname)}</span>
            </nav>

            <div className="ml-auto flex shrink-0 items-center gap-2">
              <Link
                href="/admin/alerts"
                aria-label={(badges?.alerts ?? 0) > 0 ? `Activity, ${badges?.alerts} waiting` : "Activity"}
                className="relative rounded-lg p-2 text-bark/50 transition-colors hover:bg-clay-soft/60 hover:text-bark"
              >
                <Bell size={18} strokeWidth={1.75} />
                {(badges?.alerts ?? 0) > 0 && (
                  <span
                    className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-clay ring-2 ring-paper-soft"
                    aria-hidden
                  />
                )}
              </Link>

              <Link
                href="/admin/settings"
                className="flex items-center gap-2.5 rounded-full border border-warm-line bg-card py-1 pl-1 pr-3 transition-colors hover:bg-clay-soft/60"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-clay text-xs font-semibold text-white">
                  N
                </span>
                <span className="text-left leading-tight">
                  <span className="block text-xs font-semibold text-bark">NEON</span>
                  <span className="block text-[11px] text-bark/45">Admin</span>
                </span>
              </Link>
            </div>
          </div>

          <main
            className={cn(
              "flex-1",
              fill
                ? "min-h-0 overflow-hidden"
                : "overflow-y-auto px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6 lg:px-8 lg:pb-10 lg:pt-10"
            )}
          >
            {/* max-w-7xl since the new UI (2026-11-18): at 5xl a desk showed a
              narrow column with a third of the screen empty either side. */}
            <div className={cn("mx-auto", fill ? "h-full" : wide ? "max-w-none" : "max-w-7xl")}>{children}</div>
          </main>
        </div>

        {open && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setOpen(false)}
              className="absolute inset-0 bg-bark/40"
            />
            {/* The panel scrolls, so Sign out at the foot of the list is
              reachable on a short screen. */}
            <div
              className="absolute inset-y-0 left-0 w-72 max-w-[80vw] overflow-y-auto bg-rail pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] shadow-xl"
              onClick={() => setOpen(false)}
            >
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setOpen(false)}
                className="absolute right-3 top-[calc(env(safe-area-inset-top)+0.75rem)] rounded-lg p-2 text-rail-dim hover:bg-rail-soft hover:text-rail-ink"
              >
                <X size={20} />
              </button>
              <AdminNav badges={badges} />
            </div>
          </div>
        )}
      </div>
    </CallProvider>
  );
}
