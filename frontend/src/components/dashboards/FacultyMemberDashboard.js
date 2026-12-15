import { formatDate, formatDateTime } from "../../lib/format";
import { Badge } from "../ui/Badge";
import { Card, StatGrid } from "../ui/Card";
import { IconTile } from "../ui/visuals";
import { AllocationSummary } from "./AllocationSummary";
import { ActivityCard } from "./DashboardParts";

export function FacultyMemberDashboard({ data }) {
  const cards = [
    { label: "Department", value: data.department?.code ?? "—", hint: data.department?.name },
    { label: "Designation", value: data.profile.designation, hint: data.profile.specialization },
    { label: "Roles", value: data.roles.length, hint: data.roles.map((role) => role.roleName).join(", ") },
    { label: "Last sign-in", value: formatDate(data.profile.lastLoginAt), hint: data.semester ? `Semester: ${data.semester.name}` : null },
  ];

  return (
    <>
      <StatGrid cards={cards} />
      <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-[1.3fr_1fr_1fr]">
        <AllocationSummary allocation={data.allocation} />
        <Card title="Your roles and responsibilities" bodyClassName="">
          <ul className="divide-y divide-slate-100">
            {data.roles.map((role) => (
              <li key={role.id} className="flex items-center justify-between gap-4 px-4 py-2 text-sm">
                <div className="flex items-center gap-2.5">
                  <IconTile icon="shield" tone="violet" />
                  <div>
                    <p className="font-medium text-slate-900">{role.roleName}</p>
                    <p className="text-xs text-slate-500">{role.scope?.name}</p>
                  </div>
                </div>
                <span className="text-xs text-slate-500">Since {formatDate(role.startDate)}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-slate-100 px-4 py-2.5">
            <p className="text-xs font-medium text-slate-500">Department programs</p>
            <div className="flex flex-wrap gap-1.5">
              {data.programs.map((program) => (
                <Badge key={program.code} tone="blue">
                  {program.code}
                </Badge>
              ))}
            </div>
          </div>
        </Card>
        <div className="min-w-0 space-y-2.5">
          <ActivityCard title="Your account activity" activity={data.recentActivity} />
          <p className="px-1 text-xs text-slate-500">Password last changed {formatDateTime(data.profile.passwordChangedAt)}.</p>
        </div>
      </div>
    </>
  );
}
