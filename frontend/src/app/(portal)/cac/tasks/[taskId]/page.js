"use client";

import { useParams } from "next/navigation";
import { RequirePermission } from "../../../../../components/auth/RequirePermission";
import { TaskWorkspace } from "../../../../../components/cdf/TaskWorkspace";

export default function TaskReviewPage() {
  const { taskId } = useParams();
  return (
    <RequirePermission anyOf={["cac_tasks.manage", "cac_tasks.view"]}>
      <TaskWorkspace taskId={taskId} backHref="/cac/tasks" backLabel="Back to CAC Tasks" />
    </RequirePermission>
  );
}
