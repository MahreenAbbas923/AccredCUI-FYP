// Test environment only – the application's code is not changed.
//
// The test database is a Neon database in Singapore, so every query from the test machine takes about 100 ms
// (a deployed server next to its database takes a few ms). The application's database transactions use Prisma's
// default limit of 5 seconds, which the larger transactions can pass over this distance, failing with
// "Transaction already closed". Inside the TEST processes only, interactive transactions are given 20 seconds.
// Loading this file before the API starts is enough: it adjusts the shared Prisma client the API uses.
import { prisma } from "../../backend/src/config/prisma.js";

const TEST_TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 20_000 };

if (!prisma.__testTransactionTimeout) {
  const originalTransaction = prisma.$transaction.bind(prisma);
  prisma.$transaction = (input, options) =>
    typeof input === "function" ? originalTransaction(input, { ...TEST_TRANSACTION_OPTIONS, ...options }) : originalTransaction(input, options);
  prisma.__testTransactionTimeout = true;
}
