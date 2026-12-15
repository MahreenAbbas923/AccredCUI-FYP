"use client";

import { useState } from "react";
import { initials } from "../../lib/format";
import { Icon } from "../ui/Icon";

export function Topbar({ breadcrumb, session, onLogout, onSwitchRole, onOpenMenu }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const otherRoles = session.availableRoles.filter((role) => role.code !== session.role.code);

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:px-5 print:hidden">
      <div className="flex min-w-0 items-center gap-2">
        <button type="button" onClick={onOpenMenu} className="-ml-1 rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" aria-label="Open navigation">
          <Icon name="menu" className="h-5 w-5" />
        </button>
        <p className="truncate text-sm text-slate-500">
          {breadcrumb.parent && <span className="hidden sm:inline">{breadcrumb.parent} / </span>}
          <span className="font-semibold text-slate-900">{breadcrumb.current}</span>
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-3 sm:gap-4">
        {session.semester && (
          <span className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-brand/15 bg-brand-light px-2.5 text-xs font-semibold text-brand">
            <Icon name="calendar" className="h-4 w-4 text-brand" />
            {session.semester.name}
          </span>
        )}

        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            className="flex items-center gap-2.5 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand to-navy text-[11px] font-bold text-white">{initials(session.user.fullName)}</span>
            <span className="hidden sm:block">
              <span className="block text-sm font-semibold leading-tight text-slate-900">{session.user.fullName}</span>
              <span className="block text-[11px] leading-4 text-slate-500">{session.role.name}</span>
            </span>
            <Icon name="chevronDown" className="h-4 w-4 text-slate-400" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 z-40 mt-2 w-60 rounded-xl border border-slate-200 bg-white p-1.5 text-sm shadow-pop">
              {otherRoles.length > 0 && (
                <>
                  <p className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Switch role</p>
                  {otherRoles.map((role) => (
                    <button
                      key={role.code}
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onSwitchRole(role.code);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-slate-700 hover:bg-brand-light hover:text-brand"
                    >
                      <Icon name="swap" />
                      {role.name}
                    </button>
                  ))}
                  <div className="my-1.5 border-t border-slate-100" />
                </>
              )}
              <button type="button" onClick={onLogout} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-red-600 hover:bg-red-50">
                <Icon name="logout" />
                Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
