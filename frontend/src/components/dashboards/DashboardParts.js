import Link from "next/link";
import { formatDate, formatDateTime, humanize } from "../../lib/format";
import { Badge } from "../ui/Badge";
import { Card } from "../ui/Card";
import { EmptyState } from "../ui/States";
import { Avatar, IconTile, labelVisual } from "../ui/visuals";

export function DashboardHeader({ greetingText, name, context }) {
  return (
    <div>
      <h1 className="text-[22px] font-bold leading-7 tracking-tight text-slate-900">
        {greetingText}, {name}
      </h1>
      <p className="mt-0.5 text-sm text-slate-500">{context}</p>
    </div>
  );
}

export function HolderCell({ holder, emptyLabel, manageHref }) {
  if (holder) {
    return (
      <div>
        <p className="font-medium leading-[18px] text-slate-900">{holder.fullName}</p>
        <p className="text-xs text-slate-500">Since {formatDate(holder.startDate)}{holder.endDate ? ` · term ends ${formatDate(holder.endDate)}` : ""}</p>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2">
      <Badge dot tone="red">{emptyLabel}</Badge>
      {manageHref && (
        <Link href={manageHref} className="card-link">
          Assign
        </Link>
      )}
    </div>
  );
}

function Metric({ item }) {
  const { icon, tone } = labelVisual(item.label);
  return (
    <>
      <div className="flex min-w-0 items-center gap-2.5">
        <IconTile icon={icon} tone={tone} />
        <div className="min-w-0">
          <p className="text-sm font-medium leading-[18px] text-slate-800">{item.label}</p>
          {item.hint && <p className="text-[11px] leading-4 text-slate-500">{item.hint}</p>}
        </div>
      </div>
      <span className="text-lg font-bold tabular-nums text-slate-900">{item.value}</span>
    </>
  );
}

// "wide" lays the metrics out side by side instead of as a list.
export function MetricList({ items, wide = false }) {
  return (
    <ul className={wide ? `grid min-w-0 flex-1 gap-2.5 sm:grid-cols-2 ${items.length === 3 ? "lg:grid-cols-3" : "xl:grid-cols-4"}` : "min-w-0 flex-1 divide-y divide-slate-100"}>
      {items.map((item) => (
        <li key={item.label} className={`flex items-center justify-between gap-3 ${wide ? "rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2" : "px-4 py-2"}`}>
          <Metric item={item} />
        </li>
      ))}
    </ul>
  );
}

// Icon and colour of an activity entry, chosen from its action code.
function activityVisual(action) {
  if (/PASSWORD|RESET/i.test(action)) return { icon: "key", tone: "amber" };
  if (/LOGIN|LOGOUT|SIGN|SESSION/i.test(action)) return { icon: "user", tone: "blue" };
  if (/ROLE|ACCOUNT|USER|PERMISSION/i.test(action)) return { icon: "users", tone: "violet" };
  if (/FOLDER|FILE|CDF|TASK|COURSE|SECTION|ALLOCATION/i.test(action)) return { icon: "file", tone: "green" };
  return { icon: "history", tone: "gray" };
}

const LINK_VISUALS = [
  [/^\/accounts\/faculty/, "graduation", "blue"],
  [/^\/accounts\/(deans|chairmen|hods)/, "userCheck", "violet"],
  [/^\/accounts\/focal/, "folder", "amber"],
  [/^\/accounts\//, "users", "green"],
  [/^\/passwords/, "key", "amber"],
  [/^\/permissions/, "shield", "green"],
  [/^\/users/, "list", "teal"],
  [/reports|performance|attainment/, "chart", "violet"],
  [/tasks/, "clipboard", "blue"],
];

export function ActivityCard({ title = "Recent activity", activity }) {
  return (
    <Card title={title} bodyClassName="">
      {activity.length === 0 ? (
        <EmptyState>No activity recorded yet.</EmptyState>
      ) : (
        <ul className="divide-y divide-slate-100">
          {activity.map((entry) => (
            <li key={entry.id} className="flex items-center justify-between gap-4 px-4 py-[7px] text-sm transition-colors hover:bg-slate-50">
              <div className="flex min-w-0 items-center gap-2.5">
                <IconTile {...activityVisual(entry.action)} round />
                <div className="min-w-0">
                  <p className="font-medium leading-[18px] text-slate-900">{humanize(entry.action)}</p>
                  <p className="truncate text-[11px] leading-4 text-slate-500">{entry.actor}</p>
                </div>
              </div>
              <span className="whitespace-nowrap text-[11px] text-slate-500">{formatDateTime(entry.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// "columns" is a Tailwind grid class; by default the links sit in one row under the page content.
const LINK_COLUMNS = { 3: "sm:grid-cols-3", 4: "sm:grid-cols-2 xl:grid-cols-4" };

export function QuickLinks({ links, columns }) {
  return (
    <Card title="Quick actions" bodyClassName={`grid gap-2.5 p-3 ${columns ?? LINK_COLUMNS[links.length] ?? "sm:grid-cols-2"}`}>
      {links.map((link) => {
        const [, icon, tone] = LINK_VISUALS.find(([pattern]) => pattern.test(link.href)) ?? [null, "file", "blue"];
        return (
          <Link
            key={link.href}
            href={link.href}
            className="flex items-center gap-2.5 rounded-lg border border-slate-200/80 px-3 py-2 text-sm transition hover:-translate-y-px hover:border-brand/40 hover:shadow-card focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          >
            <IconTile icon={icon} tone={tone} />
            <div className="min-w-0">
              <p className="font-semibold leading-[18px] text-slate-900">{link.label}</p>
              <p className="text-[11px] leading-[14px] text-slate-500">{link.description}</p>
            </div>
          </Link>
        );
      })}
    </Card>
  );
}

export function PeopleList({ people, emptyMessage, detail }) {
  if (people.length === 0) return <EmptyState>{emptyMessage}</EmptyState>;
  return (
    <ul className="divide-y divide-slate-100">
      {people.map((person) => (
        <li key={person.id ?? person.fullName} className="flex items-center justify-between gap-4 px-4 py-[7px] text-sm transition-colors hover:bg-slate-50">
          <div className="flex min-w-0 items-center gap-2.5">
            <Avatar name={person.fullName} />
            <div className="min-w-0">
              <p className="font-medium leading-[18px] text-slate-900">{person.fullName}</p>
              <p className="text-[11px] leading-4 text-slate-500">{person.designation}</p>
            </div>
          </div>
          <span className="shrink-0 text-right text-xs text-slate-500">{detail(person)}</span>
        </li>
      ))}
    </ul>
  );
}
