import { formatDate } from "../../lib/format";
import { Card, StatGrid } from "../ui/Card";
import { PeopleList, QuickLinks } from "./DashboardParts";

export function FocalPersonDashboard({ data }) {
  return (
    <>
      <StatGrid cards={data.cards} />
      <Card title="Recently added faculty" subtitle={data.department?.name} bodyClassName="">
        <PeopleList people={data.recentFaculty} emptyMessage="No faculty accounts yet." detail={(person) => (person.mustChangePassword ? "Awaiting first sign-in" : `Joined ${formatDate(person.joiningDate)}`)} />
      </Card>
      <QuickLinks links={[{ href: "/accounts/faculty", label: "Manage faculty", description: "Add faculty members and their sign-in details" }]} />
    </>
  );
}
