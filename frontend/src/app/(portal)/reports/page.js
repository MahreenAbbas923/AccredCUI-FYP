"use client";

import { useState } from "react";
import { RequirePermission } from "../../../components/auth/RequirePermission";
import { TaskTabs } from "../../../components/cac/TaskTabs";
import { ReportChart } from "../../../components/reports/ReportCharts";
import { Alert } from "../../../components/ui/Alert";
import { Badge } from "../../../components/ui/Badge";
import { Button } from "../../../components/ui/Button";
import { Card, StatGrid } from "../../../components/ui/Card";
import { DataTable } from "../../../components/ui/DataTable";
import { FilterSelect } from "../../../components/ui/FormField";
import { PageHeader } from "../../../components/ui/PageHeader";
import { ErrorState, LoadingState } from "../../../components/ui/States";
import { apiDownload, toQueryString, useApiData } from "../../../lib/api";
import { formatDate, formatDateTime } from "../../../lib/format";

const SHORT_TITLES = { overview: "Overview", folders: "Folder completion", faculty: "Faculty performance", allocation: "Course allocation", workload: "Faculty workload", cac: "CAC tasks" };
const PLANNED_TAB = "planned";
const EMPTY_FILTERS = { semesterId: "", programId: "", courseId: "", facultyId: "", status: "" };

function formatCell(value, type) {
  if (value === null || value === undefined || value === "") return "—";
  if (type === "percent") return `${value}%`;
  if (type === "date") return formatDate(value);
  return value;
}

function Filters({ catalog, definition, filters, setFilter }) {
  const show = (name) => definition.filters.includes(name);
  return (
    <div className="filter-bar">
      <FilterSelect value={filters.semesterId} onChange={setFilter("semesterId")} allLabel="Current semester" options={catalog.semesters.map((item) => ({ value: item.id, label: item.name }))} />
      {show("programId") && catalog.programs.length > 1 && (
        <FilterSelect value={filters.programId} onChange={setFilter("programId")} allLabel="All programs" options={catalog.programs.map((item) => ({ value: item.id, label: item.code }))} />
      )}
      {show("courseId") && (
        <FilterSelect value={filters.courseId} onChange={setFilter("courseId")} allLabel="All courses" options={catalog.courses.map((item) => ({ value: item.id, label: `${item.code} ${item.title}` }))} />
      )}
      {show("facultyId") && (
        <FilterSelect value={filters.facultyId} onChange={setFilter("facultyId")} allLabel="All faculty members" options={catalog.faculty.map((item) => ({ value: item.id, label: item.fullName }))} />
      )}
      {show("status") && definition.statuses.length > 0 && (
        <FilterSelect value={filters.status} onChange={setFilter("status")} allLabel="All statuses" options={definition.statuses} />
      )}
    </div>
  );
}

function ChartCard({ chart }) {
  return (
    <Card title={chart.title}>
      <ReportChart chart={chart} />
    </Card>
  );
}

function ReportCharts({ charts }) {
  const trends = charts.filter((chart) => chart.type === "trend");
  const others = charts.filter((chart) => chart.type !== "trend");
  if (charts.length === 0) return null;
  if (trends.length === 0 || others.length === 0) {
    return (
      <div className={`grid items-start gap-4 ${charts.length > 1 ? "lg:grid-cols-2" : ""}`}>
        {charts.map((chart) => (
          <ChartCard key={chart.title} chart={chart} />
        ))}
      </div>
    );
  }
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {[trends, others].map((column, index) => (
        <div key={index} className="min-w-0 space-y-4">
          {column.map((chart) => (
            <ChartCard key={chart.title} chart={chart} />
          ))}
        </div>
      ))}
    </div>
  );
}

function ReportBody({ report, loading }) {
  return (
    <div className={`space-y-4 ${loading ? "opacity-60" : ""}`}>
      <StatGrid cards={report.summary.map((item) => ({ label: item.label, value: formatCell(item.value, item.type), hint: item.hint }))} />
      <ReportCharts charts={report.charts} />
      {report.tables.map((table) => (
        <Card key={table.key} title={table.title} subtitle={`${table.rows.length} rows`} bodyClassName="">
          <DataTable
            rows={table.rows.map((row, index) => ({ ...row, rowKey: row.id ?? `${table.key}-${index}` }))}
            rowKey="rowKey"
            emptyMessage="No records match these filters."
            columns={table.columns.map((column) => ({
              key: column.key,
              header: column.header,
              className: column.type === "number" || column.type === "percent" ? "text-right whitespace-nowrap" : "",
              render: (row) => formatCell(row[column.key], column.type),
            }))}
          />
        </Card>
      ))}
    </div>
  );
}

function PlannedReports({ planned }) {
  return (
    <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
      {planned.map((report) => (
        <div key={report.key} className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-4">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">{report.title} report</h3>
            <Badge>Planned</Badge>
          </div>
          <p className="mt-2 text-xs text-slate-500">Becomes available when {report.source} is implemented. No data is shown until then.</p>
        </div>
      ))}
    </div>
  );
}

function Reports() {
  const [tab, setTab] = useState("overview");
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [exporting, setExporting] = useState(null);
  const [exportError, setExportError] = useState(null);
  const catalog = useApiData("/reports/catalog");
  const definition = catalog.data?.reports.find((item) => item.key === tab);
  const query = definition ? Object.fromEntries(definition.filters.map((name) => [name, filters[name]])) : null;
  const report = useApiData(definition ? `/reports/${tab}${toQueryString(query)}` : null);

  const setFilter = (name) => (value) => setFilters((previous) => ({ ...previous, [name]: value }));
  const changeTab = (value) => {
    setTab(value);
    setFilters((previous) => ({ ...previous, status: "" }));
    setExportError(null);
  };

  async function download(format) {
    setExporting(format);
    setExportError(null);
    try {
      await apiDownload(`/reports/${tab}/export${toQueryString({ ...query, format })}`);
    } catch (error) {
      setExportError(error);
    } finally {
      setExporting(null);
    }
  }

  if (!catalog.data) return catalog.error ? <ErrorState error={catalog.error} /> : <LoadingState />;
  const tabs = [...catalog.data.reports.map((item) => ({ value: item.key, label: SHORT_TITLES[item.key] ?? item.title })), { value: PLANNED_TAB, label: "Upcoming" }];
  const current = report.data?.key === tab ? report.data : null;

  return (
    <>
      <PageHeader
        title="Reports & Analytics"
        subtitle={current ? `${current.title} · ${current.semester.name} · generated ${formatDateTime(current.generatedAt)}` : "Academic quality indicators for your scope"}
        actions={
          definition && (
            <>
              <Button variant="secondary" icon="file" loading={exporting === "pdf"} disabled={Boolean(exporting) || !current} onClick={() => download("pdf")}>
                Export PDF
              </Button>
              <Button variant="secondary" icon="list" loading={exporting === "xlsx"} disabled={Boolean(exporting) || !current} onClick={() => download("xlsx")}>
                Export Excel
              </Button>
            </>
          )
        }
      />
      {exportError && <Alert tone="error">{exportError.message}</Alert>}
      <Card bodyClassName="">
        <div className="overflow-x-auto">
          <TaskTabs tabs={tabs} value={tab} onChange={changeTab} />
        </div>
        {definition ? <Filters catalog={catalog.data} definition={definition} filters={filters} setFilter={setFilter} /> : <PlannedReports planned={catalog.data.planned} />}
      </Card>
      {definition && (report.error ? <ErrorState error={report.error} /> : current ? <ReportBody report={current} loading={report.loading} /> : <LoadingState />)}
    </>
  );
}

export default function ReportsPage() {
  return (
    <RequirePermission anyOf={["reports.view"]}>
      <Reports />
    </RequirePermission>
  );
}
