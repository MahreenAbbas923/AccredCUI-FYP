import { formatDate, formatDateTime } from "../../lib/format";
import { Badge } from "../ui/Badge";
import { Card, StatGrid } from "../ui/Card";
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
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Your roles and responsibilities" bodyClassName="">
          <ul className="divide-y divide-slate-100">
            {data.roles.map((role) => (
              <li key={role.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
                <div>
                  <p className="font-medium text-slate-900">{role.roleName}</p>
                  <p className="text-xs text-slate-500">{role.scope?.name}</p>
                </div>
                <span className="text-xs text-slate-500">Since {formatDate(role.startDate)}</span>
              </li>
            ))}
          </ul>
          <div className="border-t border-slate-100 px-5 py-3">
            <p className="text-xs font-semibold uppercase text-slate-400">Department programs</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {data.programs.map((program) => (
                <Badge key={program.code} tone="blue">
                  {program.code}
                </Badge>
              ))}
            </div>
          </div>
        </Card>
        <ActivityCard title="Your account activity" activity={data.recentActivity} />
      </div>
      <p className="text-xs text-slate-500">Password last changed {formatDateTime(data.profile.passwordChangedAt)}.</p>
    </>
  );
}
