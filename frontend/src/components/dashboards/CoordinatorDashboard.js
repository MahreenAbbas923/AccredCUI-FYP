import { formatDate } from "../../lib/format";
import { Card, StatGrid } from "../ui/Card";
import { PeopleList, QuickLinks } from "./DashboardParts";

export function CoordinatorDashboard({ data }) {
  return (
    <>
      <StatGrid cards={data.cards} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <Card title="Focal persons" subtitle={data.department?.name} bodyClassName="">
            <PeopleList people={data.focalPersons} emptyMessage="No focal persons assigned yet." detail={(person) => `Since ${formatDate(person.startDate)}`} />
          </Card>
          <QuickLinks
            links={[
              { href: "/accounts/faculty", label: "Manage faculty", description: "Create faculty member accounts" },
              { href: "/accounts/focal-persons", label: "Manage focal persons", description: "Assign folder evaluators" },
            ]}
          />
        </div>
        <Card title="Recently added faculty" bodyClassName="">
          <PeopleList people={data.recentFaculty} emptyMessage="No faculty accounts yet." detail={(person) => (person.mustChangePassword ? "Awaiting first sign-in" : `Joined ${formatDate(person.joiningDate)}`)} />
        </Card>
      </div>
    </>
  );
}
