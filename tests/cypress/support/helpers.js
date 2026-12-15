// Small helpers shared by the Cypress specs (they run in the browser).
export const TEST_PASSWORD = "Testing@1234";

let counter = 0;
/** Unique, lowercase key such as "acc.new3k9x1" so tests never collide. */
export function uniqueKey(prefix) {
  counter += 1;
  return `${prefix}${counter}${Math.random().toString(36).slice(2, 6)}`.toLowerCase();
}

/** A date as YYYY-MM-DD, counted in days from today (UTC). */
export function isoDate(daysFromToday = 0) {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysFromToday)).toISOString().slice(0, 10);
}

export const errorMessage = (response) => response.body?.error?.message;
export const fieldError = (response, field) => response.body?.error?.fields?.[field];
