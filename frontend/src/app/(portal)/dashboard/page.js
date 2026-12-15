"use client";

import { AllocationSummary } from "../../../components/dashboards/AllocationSummary";
import { CacHeadDashboard } from "../../../components/dashboards/CacHeadDashboard";
import { CacMemberDashboard } from "../../../components/dashboards/CacMemberDashboard";
import { ChairmanDashboard } from "../../../components/dashboards/ChairmanDashboard";
import { CoordinatorDashboard } from "../../../components/dashboards/CoordinatorDashboard";
import { DashboardHeader } from "../../../components/dashboards/DashboardParts";
import { DeanDashboard } from "../../../components/dashboards/DeanDashboard";
import { FolderSummary } from "../../../components/dashboards/FolderSummary";
import { FacultyMemberDashboard } from "../../../components/dashboards/FacultyMemberDashboard";
import { FocalPersonDashboard } from "../../../components/dashboards/FocalPersonDashboard";
import { HodDashboard } from "../../../components/dashboards/HodDashboard";
import { UniversityAdminDashboard } from "../../../components/dashboards/UniversityAdminDashboard";
import { ErrorState, LoadingState } from "../../../components/ui/States";
import { useApiData } from "../../../lib/api";
import { greeting } from "../../../lib/format";
import { useSession } from "../../../lib/session-context";

const DASHBOARDS = {
  UNIVERSITY_ADMIN: UniversityAdminDashboard,
  DEAN: DeanDashboard,
  CHAIRMAN: ChairmanDashboard,
  HOD: HodDashboard,
  CAC_HEAD: CacHeadDashboard,
  CAC_MEMBER: CacMemberDashboard,
  COORDINATOR: CoordinatorDashboard,
  FOCAL_PERSON: FocalPersonDashboard,
  FACULTY_MEMBER: FacultyMemberDashboard,
};

function contextLine(session, data) {
  const scopes = session.assignments.map((assignment) => assignment.scope?.name).filter(Boolean);
  return [scopes.length ? [...new Set(scopes)].join(", ") : "COMSATS University Islamabad", data?.semester].filter(Boolean).join(" · ");
}

export default function DashboardPage() {
  const { session } = useSession();
  const { data, error } = useApiData(`/dashboard?role=${session.role.code}`);
  const RoleDashboard = DASHBOARDS[session.role.code];
  const ready = data?.roleCode === session.role.code;

  return (
    <>
      <DashboardHeader greetingText={greeting()} name={session.user.fullName} context={contextLine(session, data)} />
      {error ? (
        <ErrorState error={error} />
      ) : ready ? (
        <>
          <RoleDashboard data={data} />
          {/* A faculty member's courses are part of their own dashboard columns. */}
          {session.role.code !== "FACULTY_MEMBER" && <AllocationSummary allocation={data.allocation} />}
          <FolderSummary folders={data.folders} />
        </>
      ) : (
        <LoadingState />
      )}
    </>
  );
}
