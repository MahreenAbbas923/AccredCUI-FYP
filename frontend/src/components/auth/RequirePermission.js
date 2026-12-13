"use client";

import { useHasPermission } from "../../lib/session-context";
import { NotAuthorized } from "../ui/States";

export function RequirePermission({ anyOf, children }) {
  const hasPermission = useHasPermission();
  return hasPermission(...anyOf) ? children : <NotAuthorized />;
}
