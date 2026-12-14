"use client";

import { useParams } from "next/navigation";
import { RequirePermission } from "../../../../../components/auth/RequirePermission";
import { TaskWorkspace } from "../../../../../components/cdf/TaskWorkspace";

export default function MyTaskWorkspacePage() {
  const { taskId } = useParams();
  return (
    <RequirePermission anyOf={["cac_tasks.view_own"]}>
      <TaskWorkspace taskId={taskId} backHref="/cac/my-tasks" backLabel="Back to My Tasks" />
    </RequirePermission>
  );
}
