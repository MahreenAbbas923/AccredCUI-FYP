import { formatDate } from "../../lib/format";
import { Card, StatGrid } from "../ui/Card";
import { PeopleList, QuickLinks } from "./DashboardParts";

export function FocalPersonDashboard({ data }) {
  return (
    <>
      <StatGrid cards={data.cards} />
      <div className="grid items-start gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-3" title="Recently added faculty" subtitle={data.department?.name} bodyClassName="">
          <PeopleList people={data.recentFaculty} emptyMessage="No faculty accounts yet." detail={(person) => (person.mustChangePassword ? "Awaiting first sign-in" : `Joined ${formatDate(person.joiningDate)}`)} />
        </Card>
        <div className="min-w-0 xl:col-span-2">
          <QuickLinks columns="grid-cols-1" links={[{ href: "/accounts/faculty", label: "Manage faculty", description: "Add faculty members and their sign-in details" }]} />
        </div>
      </div>
    </>
  );
}
