import { ConflictError, createLogger, loadEnv } from "@pmaa/core";
import { createDb } from "./client";
import { resetDemoData } from "./seed";

const log = createLogger();

try {
  const { DATABASE_URL } = loadEnv();
  const target = new URL(DATABASE_URL);
  const localHost = ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname);
  const localDatabase = ["/pmaa", "/pmaa_test"].includes(target.pathname);
  const postgres = ["postgres:", "postgresql:"].includes(target.protocol);
  if (!postgres || !localHost || !localDatabase || target.search) {
    throw new ConflictError("db:reset requires a local pmaa or pmaa_test PostgreSQL URL without query parameters");
  }

  const { db, pool } = createDb(DATABASE_URL);
  try {
    await resetDemoData(db);
    log.info("demo data reset");
  } finally {
    await pool.end();
  }
} catch (error) {
  log.error(error instanceof ConflictError ? error.message : "demo data reset failed");
  process.exitCode = 1;
}
