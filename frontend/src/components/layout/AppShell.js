"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { findNavigationItem, navigationFor } from "../../lib/navigation";
import { useSession } from "../../lib/session-context";
import { LoadingState } from "../ui/States";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";

const EXTRA_TITLES = { "/profile": "Profile" };

export function AppShell({ children }) {
  const pathname = usePathname();
  const { session, logout, switchRole } = useSession();
  // Only used on small screens, where the sidebar slides in over the page.
  const [menuOpen, setMenuOpen] = useState(false);

  if (!session) {
    return <LoadingState label="Loading your workspace…" />;
  }

  const sections = navigationFor(session.role.code, session.permissions);
  const match = findNavigationItem(session.role.code, session.permissions, pathname);
  const scope = session.assignments[0]?.scope;

  return (
    <div className="flex min-h-screen">
      <Sidebar
        sections={sections}
        roleCode={session.role.code}
        roleName={session.role.name}
        scopeName={scope?.name ?? "COMSATS University Islamabad"}
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          breadcrumb={{ parent: match?.section.title ?? "Account", current: match?.item.label ?? EXTRA_TITLES[pathname] ?? "AccredCUI" }}
          session={session}
          onLogout={logout}
          onSwitchRole={switchRole}
          onOpenMenu={() => setMenuOpen(true)}
        />
        <main className="mx-auto w-full max-w-[1600px] flex-1 space-y-4 p-4 sm:px-5 print:max-w-none print:p-0">{children}</main>
      </div>
    </div>
  );
}
