"use client";

import { useState } from "react";
import { TaskTabs } from "../cac/TaskTabs";
import { ReportChart } from "./ReportCharts";
import { Alert } from "../ui/Alert";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card, StatGrid } from "../ui/Card";
import { DataTable } from "../ui/DataTable";
import { FilterSelect } from "../ui/FormField";
import { PageHeader } from "../ui/PageHeader";
import { ErrorState, LoadingState } from "../ui/States";
import { apiDownload, toQueryString, useApiData } from "../../lib/api";
import { formatDate, formatDateTime } from "../../lib/format";
import { useHasPermission } from "../../lib/session-context";

const SHORT_TITLES = { overview: "Overview", folders: "Folder completion", faculty: "Faculty performance", allocation: "Course allocation", workload: "Faculty workload", cac: "CAC tasks" };
const CLO_TAB = "clo-attainment";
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

function CloAttainment({ planned }) {
  const later = planned.filter((report) => report.key !== CLO_TAB);
  return (
    <div className="space-y-4 p-4">
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-semibold text-amber-900">CLO attainment</h3>
          <Badge tone="amber">No data yet</Badge>
        </div>
        <p className="mt-1.5 text-sm text-amber-900">
          CLO attainment is calculated from students&apos; assessment results mapped to each course&apos;s approved CLOs. Approved CLOs come from the CAC workflow, but assessment
          results are not recorded in AccredCUI yet, so no attainment figures are shown. Nothing is estimated.
        </p>
      </div>
      {later.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Added to this report later</p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {later.map((report) => (
              <div key={report.key} className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-3.5">
                <h4 className="text-sm font-semibold text-slate-900">{report.title}</h4>
                <p className="mt-1 text-xs text-slate-500">Available when {report.source} is implemented.</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * The Quality Report. "only" limits it to some tabs (e.g. a Coordinator's Faculty Performance and CLO Attainment pages);
 * with a single tab the tab bar is hidden.
 */
export function ReportsView({ only = null, title = "Quality Report", subtitle = "CLO attainment, course folder completion and other academic quality indicators" }) {
  const [tab, setTab] = useState(only?.[0] ?? "overview");
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [exporting, setExporting] = useState(null);
  const [exportError, setExportError] = useState(null);
  const hasPermission = useHasPermission();
  // CAC task progress has its own CAC Report page; the quality report keeps the academic quality indicators.
  const hasCacReport = hasPermission("cac_reports.view");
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
  const reports = catalog.data.reports.filter((item) => !(hasCacReport && item.key === "cac"));
  const tabs = reports.map((item) => ({ value: item.key, label: SHORT_TITLES[item.key] ?? item.title }));
  tabs.splice(1, 0, { value: CLO_TAB, label: "CLO attainment" });
  const shownTabs = only ? tabs.filter((item) => only.includes(item.value)) : tabs;
  const current = report.data?.key === tab ? report.data : null;

  return (
    <>
      <PageHeader
        title={title}
        subtitle={current ? `${current.title} · ${current.semester.name} · generated ${formatDateTime(current.generatedAt)}` : subtitle}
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
        {shownTabs.length > 1 && (
          <div className="overflow-x-auto">
            <TaskTabs tabs={shownTabs} value={tab} onChange={changeTab} />
          </div>
        )}
        {definition ? <Filters catalog={catalog.data} definition={definition} filters={filters} setFilter={setFilter} /> : <CloAttainment planned={catalog.data.planned} />}
      </Card>
      {definition && (report.error ? <ErrorState error={report.error} /> : current ? <ReportBody report={current} loading={report.loading} /> : <LoadingState />)}
    </>
  );
}

