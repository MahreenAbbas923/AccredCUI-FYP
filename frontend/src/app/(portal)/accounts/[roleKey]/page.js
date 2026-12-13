"use client";

import { useParams } from "next/navigation";
import { ManagedRolePage } from "../../../../components/accounts/ManagedRolePage";
import { NotAuthorized } from "../../../../components/ui/States";
import { MANAGED_ROLE_PAGES } from "../../../../lib/managed-roles";
import { findNavigationItem } from "../../../../lib/navigation";
import { useSession } from "../../../../lib/session-context";

export default function ManagedAccountsPage() {
  const { roleKey } = useParams();
  const { session } = useSession();
  const allowed = MANAGED_ROLE_PAGES[roleKey] && findNavigationItem(session.role.code, session.permissions, `/accounts/${roleKey}`);

  return allowed ? <ManagedRolePage key={roleKey} roleKey={roleKey} /> : <NotAuthorized />;
}
