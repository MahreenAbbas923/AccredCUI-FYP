"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { prefetchPageData } from "../../lib/prefetch";
import { Icon } from "../ui/Icon";
import { BrandMark } from "./BrandMark";

export function Sidebar({ sections, roleCode, roleName, scopeName }) {
  const pathname = usePathname();

  return (
    <aside className="flex w-64 shrink-0 flex-col bg-brand text-white print:hidden">
      <div className="flex items-center gap-3 border-b border-white/10 px-4 py-4">
        <BrandMark size={40} />
        <div>
          <p className="text-lg font-bold leading-tight">AccredCUI</p>
          <p className="text-[11px] text-white/70">COMSATS University Islamabad</p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto py-3">
        {sections.map((section) => (
          <div key={section.title} className="mb-3">
            <p className="px-4 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/50">{section.title}</p>
            {section.items.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onMouseEnter={() => prefetchPageData(item.href, roleCode)}
                  onFocus={() => prefetchPageData(item.href, roleCode)}
                  className={`flex items-center gap-3 border-l-4 px-4 py-2 text-sm transition-colors ${
                    active ? "border-white bg-white/15 font-semibold" : "border-transparent text-white/85 hover:bg-white/10"
                  }`}
                >
                  <Icon name={item.icon} />
                  {item.label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 px-4 py-3 text-xs">
        <p className="font-semibold">{roleName}</p>
        <p className="text-white/70">{scopeName}</p>
      </div>
    </aside>
  );
}
