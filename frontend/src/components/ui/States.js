import { Alert } from "./Alert";

export function LoadingState({ label = "Loading…" }) {
  return <div className="py-16 text-center text-sm text-slate-500">{label}</div>;
}

export function ErrorState({ error }) {
  return <Alert tone="error">{error?.message ?? "Unable to load this page."}</Alert>;
}

export function NotAuthorized() {
  return <Alert tone="warning">Your current role does not have access to this page.</Alert>;
}

export function EmptyState({ children }) {
  return <p className="py-6 text-center text-sm text-slate-500">{children}</p>;
}
