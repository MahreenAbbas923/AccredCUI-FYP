"use client";

import { RequirePermission } from "../../../components/auth/RequirePermission";
import { ReportsView } from "../../../components/reports/ReportsView";

export default function Page() {
  return (
    <RequirePermission anyOf={["reports.view"]}>
      <ReportsView only={["faculty"]} title="Faculty Performance" subtitle="Course folder performance of each faculty member" />
    </RequirePermission>
  );
}
