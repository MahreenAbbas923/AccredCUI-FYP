const DATE_FORMAT = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" });
const DATE_TIME_FORMAT = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function formatDate(value) {
  return value ? DATE_FORMAT.format(new Date(value)) : "—";
}

export function formatDateTime(value) {
  return value ? DATE_TIME_FORMAT.format(new Date(value)) : "Never";
}

export function initials(name = "") {
  return name
    .replace(/^(Dr|Mr|Ms|Mrs|Prof|Engr)\.?\s+/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
}

export function humanize(code = "") {
  return code
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function greeting(date = new Date()) {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}
