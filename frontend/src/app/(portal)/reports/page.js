"use client";

import { RequirePermission } from "../../../components/auth/RequirePermission";
import { ReportsView } from "../../../components/reports/ReportsView";

export default function ReportsPage() {
  return (
    <RequirePermission anyOf={["reports.view"]}>
      <ReportsView />
    </RequirePermission>
  );
}
