import { createLogger, loadEnv } from "@pmaa/core";
import { createDb } from "./client";
import { seedDemoData } from "./seed";

const log = createLogger();
const env = loadEnv();
const { db, pool } = createDb(env.DATABASE_URL);

try {
  const eventId = await seedDemoData(db);
  log.info({ eventId }, "demo data seeded");
} catch {
  log.error("demo data seed failed");
  process.exitCode = 1;
} finally {
  await pool.end();
}
