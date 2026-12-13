const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 50;

export function readPagination(query) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Number.parseInt(query.pageSize, 10) || DEFAULT_PAGE_SIZE));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

export function toPage(items, total, { page, pageSize }) {
  return { items, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

export function readSearchTerm(query) {
  const term = typeof query.q === "string" ? query.q.trim() : "";
  return term.length >= 2 ? term.slice(0, 100) : null;
}
