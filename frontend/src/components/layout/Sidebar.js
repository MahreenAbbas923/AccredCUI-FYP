"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { prefetchPageData } from "../../lib/prefetch";
import { Icon } from "../ui/Icon";
import { BrandMark } from "./BrandMark";

export function Sidebar({ sections, roleCode, roleName, scopeName, open, onClose }) {
  const pathname = usePathname();

  return (
    <>
      {open && <div className="fixed inset-0 z-40 bg-navy-dark/50 lg:hidden print:hidden" onClick={onClose} aria-hidden="true" />}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex h-screen w-60 shrink-0 flex-col bg-gradient-to-b from-navy to-navy-dark text-white lg:visible lg:sticky lg:top-0 lg:z-auto lg:translate-x-0 print:hidden ${
          open ? "translate-x-0" : "invisible -translate-x-full"
        }`}
      >
        <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-white/10 px-4">
          <BrandMark size={36} />
          <div className="min-w-0">
            <p className="text-base font-bold leading-tight tracking-tight">AccredCUI</p>
            <p className="whitespace-nowrap text-[10.5px] leading-snug text-white/70">COMSATS University Islamabad</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-2 py-3 [scrollbar-color:rgba(255,255,255,0.25)_transparent] [scrollbar-width:thin]">
          {sections.map((section) => (
            <div key={section.title} className="mb-3 last:mb-0">
              <p className="px-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-white/55">{section.title}</p>
              <div className="space-y-0.5">
                {section.items.map((item) => {
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={onClose}
                      onMouseEnter={() => prefetchPageData(item.href, roleCode)}
                      onFocus={() => prefetchPageData(item.href, roleCode)}
                      className={`flex items-center gap-2.5 rounded-lg border-l-[3px] whitespace-nowrap py-[7px] pl-2 pr-1 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
                        active ? "border-white bg-brand font-semibold text-white shadow-[0_4px_12px_rgba(0,0,0,0.22)]" : "border-transparent text-white/85 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      <Icon name={item.icon} className="h-[17px] w-[17px] shrink-0" />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="m-2.5 rounded-lg bg-white/[0.07] px-3 py-2 text-xs">
          <p className="font-semibold">{roleName}</p>
          <p className="text-[11px] text-white/65">{scopeName}</p>
        </div>
      </aside>
    </>
  );
}
