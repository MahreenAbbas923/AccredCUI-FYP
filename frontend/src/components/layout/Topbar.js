"use client";

import { useState } from "react";
import { initials } from "../../lib/format";
import { Icon } from "../ui/Icon";

export function Topbar({ breadcrumb, session, onLogout, onSwitchRole }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const otherRoles = session.availableRoles.filter((role) => role.code !== session.role.code);

  return (
    <header className="flex h-14 items-center justify-between border-b border-slate-200 bg-white px-6 print:hidden">
      <p className="text-sm text-slate-500">
        {breadcrumb.parent && <span>{breadcrumb.parent} / </span>}
        <span className="font-semibold text-slate-900">{breadcrumb.current}</span>
      </p>

      <div className="flex items-center gap-4">
        {session.semester && (
          <span className="flex items-center gap-2 rounded-md border border-slate-300 px-3 py-1.5 text-xs text-slate-700">
            <Icon name="calendar" />
            {session.semester.name}
          </span>
        )}

        <div className="relative">
          <button type="button" onClick={() => setMenuOpen((open) => !open)} className="flex items-center gap-2.5 border-l border-slate-200 pl-4 text-left">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-light text-xs font-semibold text-brand">{initials(session.user.fullName)}</span>
            <span className="hidden sm:block">
              <span className="block text-sm font-semibold text-slate-900">{session.user.fullName}</span>
              <span className="block text-xs text-slate-500">{session.role.name}</span>
            </span>
            <Icon name="chevronDown" className="h-4 w-4 text-slate-400" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 z-40 mt-2 w-60 rounded-md border border-slate-200 bg-white py-1 text-sm shadow-lg">
              {otherRoles.length > 0 && (
                <>
                  <p className="px-3 py-1.5 text-xs font-semibold uppercase text-slate-400">Switch role</p>
                  {otherRoles.map((role) => (
                    <button
                      key={role.code}
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onSwitchRole(role.code);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-slate-700 hover:bg-slate-50"
                    >
                      <Icon name="swap" />
                      {role.name}
                    </button>
                  ))}
                  <div className="my-1 border-t border-slate-100" />
                </>
              )}
              <button type="button" onClick={onLogout} className="flex w-full items-center gap-2 px-3 py-2 text-left text-red-600 hover:bg-red-50">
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
