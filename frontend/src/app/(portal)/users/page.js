"use client";

import { AllAccountsTable } from "../../../components/accounts/AllAccountsTable";
import { RequirePermission } from "../../../components/auth/RequirePermission";
import { Card } from "../../../components/ui/Card";
import { PageHeader } from "../../../components/ui/PageHeader";

function UserDirectory() {
  return (
    <>
      <PageHeader title="User Directory" subtitle="Search accounts within your organizational scope." />
      <Card title="Users" bodyClassName="">
        <AllAccountsTable />
      </Card>
    </>
  );
}

export default function UsersPage() {
  return (
    <RequirePermission anyOf={["users.view.all", "users.view.faculty", "users.view.department"]}>
      <UserDirectory />
    </RequirePermission>
  );
}
