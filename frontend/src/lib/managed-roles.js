export const MANAGED_ROLE_PAGES = {
  deans: {
    title: "Manage Dean Accounts",
    subtitle: "Dean accounts for all faculties of COMSATS University Islamabad.",
    addLabel: "Add Dean",
    listTitle: "Dean list",
    plural: "Dean accounts",
    scopeLabel: "Faculty",
    removeLabel: "Delete",
    removeConsequence: (row) =>
      `${row.scope?.name} will show No Dean until a new Dean is added. If ${row.user.fullName} is a faculty member, only the Dean role is removed; otherwise the account loses sign-in access. Records are kept.`,
  },
  chairmen: {
    title: "Manage Chairman Accounts",
    subtitle: "Chairman accounts for the departments of your faculty.",
    addLabel: "Add Chairman",
    listTitle: "Chairman list",
    plural: "Chairman accounts",
    scopeLabel: "Department",
    removeLabel: "Delete",
    removeConsequence: (row) =>
      `${row.scope?.name} will show No Chairman until a new one is added. If ${row.user.fullName} is a faculty member, only the Chairman role is removed; otherwise the account loses sign-in access. Records are kept.`,
  },
  "cac-heads": {
    title: "Manage CAC Head Accounts",
    subtitle: "CAC Head / Convener accounts for the departments of your faculty.",
    addLabel: "Add CAC Head",
    listTitle: "CAC Head list",
    plural: "CAC Head accounts",
    scopeLabel: "Department",
    removeLabel: "Delete",
    removeConsequence: (row) =>
      `${row.scope?.name} will have no CAC Head until a new one is added. If ${row.user.fullName} is a faculty member, only the CAC Head role is removed. Approved CLOs and CDFs are kept.`,
  },
  faculty: {
    title: "Faculty Accounts",
    subtitle: "Faculty member accounts. Department roles such as HOD, Coordinator, Focal Person and CAC Member are assigned from these accounts.",
    addLabel: "Add Faculty Member",
    listTitle: "Faculty list",
    plural: "faculty members",
    scopeLabel: "Department",
    removeLabel: "Delete",
    removeConsequence: () =>
      "The account loses sign-in access and all of its roles end. A faculty member with sections this semester cannot be deleted. Their folders and files are kept. To pause access instead, use Deactivate.",
  },
  hods: {
    title: "Manage HOD",
    subtitle: "Heads of the departments you chair.",
    addLabel: "Add HOD",
    listTitle: "HOD list",
    plural: "HODs",
    scopeLabel: "Department",
    removeLabel: "Remove",
    removeConsequence: (row) => `HOD access is removed. ${row.user.fullName} stays a faculty member and their records are kept. ${row.scope?.name} will show No HOD.`,
  },
  coordinators: {
    title: "Manage Coordinators",
    subtitle: "Program coordinators of your department.",
    addLabel: "Add Coordinator",
    listTitle: "Coordinator list",
    plural: "coordinators",
    scopeLabel: "Program",
    removeLabel: "Remove",
    removeConsequence: (row) => `The coordinator role is removed. The teacher's account and course folders are not deleted. ${row.scope?.name} will be shown without a coordinator.`,
  },
  "cac-members": {
    title: "CAC Members",
    subtitle: "Members of your department's Course Assessment Committee.",
    addLabel: "Add Member",
    listTitle: "Member list",
    plural: "members",
    scopeLabel: "Department",
    removeLabel: "Delete",
    removeConsequence: () => "The member leaves the CAC. Finished work of the member is kept.",
  },
  "focal-persons": {
    title: "Manage Focal Persons",
    subtitle: "Faculty members who evaluate course folders of your department.",
    addLabel: "Add Focal Person",
    listTitle: "Focal person list",
    plural: "focal persons",
    scopeLabel: "Department",
    removeLabel: "Remove",
    removeConsequence: () => "The focal person role is removed. The teacher's account is not deleted.",
  },
};

export function scopeOptionLabel(scope, policy) {
  const name = scope.code && policy.scopeType === "PROGRAM" ? `${scope.code} — ${scope.name}` : scope.name;
  return scope.holder ? `${name} (has ${policy.label}: ${scope.holder.fullName})` : name;
}
