import Link from "next/link";
import { formatDate, formatDateTime, humanize } from "../../lib/format";
import { Badge } from "../ui/Badge";
import { Card } from "../ui/Card";
import { EmptyState } from "../ui/States";

export function DashboardHeader({ greetingText, name, context }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold text-slate-900">
        {greetingText}, {name}
      </h1>
      <p className="mt-1 text-sm text-slate-500">{context}</p>
    </div>
  );
}

export function HolderCell({ holder, emptyLabel, manageHref }) {
  if (holder) {
    return (
      <div>
        <p className="font-medium text-slate-900">{holder.fullName}</p>
        <p className="text-xs text-slate-500">Since {formatDate(holder.startDate)}{holder.endDate ? ` · term ends ${formatDate(holder.endDate)}` : ""}</p>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2">
      <Badge tone="red">{emptyLabel}</Badge>
      {manageHref && (
        <Link href={manageHref} className="text-xs text-brand-accent hover:underline">
          Assign
        </Link>
      )}
    </div>
  );
}

export function MetricList({ items }) {
  return (
    <ul className="divide-y divide-slate-100">
      {items.map((item) => (
        <li key={item.label} className="flex items-center justify-between gap-4 px-5 py-3.5">
          <div>
            <p className="text-sm font-semibold text-slate-900">{item.label}</p>
            {item.hint && <p className="text-xs text-slate-500">{item.hint}</p>}
          </div>
          <span className="text-2xl font-semibold text-slate-900">{item.value}</span>
        </li>
      ))}
    </ul>
  );
}

export function ActivityCard({ title = "Recent activity", activity }) {
  return (
    <Card title={title} bodyClassName="">
      {activity.length === 0 ? (
        <EmptyState>No activity recorded yet.</EmptyState>
      ) : (
        <ul className="divide-y divide-slate-100">
          {activity.map((entry) => (
            <li key={entry.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
              <div>
                <p className="font-medium text-slate-900">{humanize(entry.action)}</p>
                <p className="text-xs text-slate-500">{entry.actor}</p>
              </div>
              <span className="whitespace-nowrap text-xs text-slate-500">{formatDateTime(entry.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function QuickLinks({ links }) {
  return (
    <Card title="Quick actions" bodyClassName="grid gap-3 p-5 sm:grid-cols-2">
      {links.map((link) => (
        <Link key={link.href} href={link.href} className="rounded-md border border-slate-200 px-4 py-3 text-sm hover:border-brand hover:bg-brand-light">
          <p className="font-semibold text-slate-900">{link.label}</p>
          <p className="text-xs text-slate-500">{link.description}</p>
        </Link>
      ))}
    </Card>
  );
}

export function PeopleList({ people, emptyMessage, detail }) {
  if (people.length === 0) return <EmptyState>{emptyMessage}</EmptyState>;
  return (
    <ul className="divide-y divide-slate-100">
      {people.map((person) => (
        <li key={person.id ?? person.fullName} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
          <div>
            <p className="font-medium text-slate-900">{person.fullName}</p>
            <p className="text-xs text-slate-500">{person.designation}</p>
          </div>
          <span className="text-xs text-slate-500">{detail(person)}</span>
        </li>
      ))}
    </ul>
  );
}
