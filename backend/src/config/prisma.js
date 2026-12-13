import { AsyncLocalStorage } from "node:async_hooks";
import { PrismaClient } from "@prisma/client";

export const perfLogEnabled = process.env.PERF_LOG === "1";
export const requestMetrics = new AsyncLocalStorage();

const client = new PrismaClient();

export const prisma = perfLogEnabled
  ? client.$extends({
      query: {
        async $allOperations({ args, query }) {
          const metrics = requestMetrics.getStore();
          const started = performance.now();
          try {
            return await query(args);
          } finally {
            if (metrics) {
              metrics.queries += 1;
              metrics.dbMs += performance.now() - started;
            }
          }
        },
      },
    })
  : client;
