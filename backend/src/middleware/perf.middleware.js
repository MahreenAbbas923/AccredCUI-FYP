import { requestMetrics } from "../config/prisma.js";

export function perfLogger(request, response, next) {
  const metrics = { queries: 0, dbMs: 0 };
  const started = performance.now();
  response.on("finish", () => {
    const total = performance.now() - started;
    console.log(
      `[perf] ${request.method} ${request.originalUrl.split("?")[0]} ${response.statusCode} ${total.toFixed(0)}ms · ${metrics.queries} queries · db ${metrics.dbMs.toFixed(0)}ms`,
    );
  });
  requestMetrics.run(metrics, next);
}
