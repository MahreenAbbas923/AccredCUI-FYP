"use client";

import { AppShell } from "../../components/layout/AppShell";
import { SessionProvider } from "../../lib/session-context";

export default function PortalLayout({ children }) {
  return (
    <SessionProvider>
      <AppShell>{children}</AppShell>
    </SessionProvider>
  );
}
