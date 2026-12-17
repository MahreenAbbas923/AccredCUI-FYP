"use client";

import { RequirePermission } from "../../../components/auth/RequirePermission";
import { ReportsView } from "../../../components/reports/ReportsView";

export default function Page() {
  return (
    <RequirePermission anyOf={["reports.view"]}>
      <ReportsView only={["clo-attainment"]} title="CLO Attainment Report" subtitle="Attainment of course learning outcomes" />
    </RequirePermission>
  );
}
