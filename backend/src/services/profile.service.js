import { prisma } from "../config/prisma.js";
import { findUserById, updateUser } from "../repositories/user.repository.js";
import { presentAssignment, presentUser } from "../utils/presenters.js";
import { recordAudit } from "./audit.service.js";

export function getProfile(auth) {
  return {
    user: presentUser(auth.user),
    createdAt: auth.user.createdAt,
    assignments: auth.allAssignments.map(presentAssignment),
  };
}

export async function updateProfile(auth, changes, meta) {
  const before = await findUserById(auth.user.id);
  const user = await prisma.$transaction(async (tx) => {
    const updated = await updateUser(auth.user.id, changes, tx);
    await recordAudit(tx, {
      actorId: auth.user.id,
      action: "PROFILE_UPDATED",
      entityType: "user",
      entityId: auth.user.id,
      oldValues: { fullName: before.fullName, specialization: before.specialization },
      newValues: changes,
      meta,
    });
    return updated;
  });
  return presentUser(user);
}
