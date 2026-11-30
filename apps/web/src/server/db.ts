import { loadEnv } from "@pmaa/core";
import { createDb, type Db } from "@pmaa/db/runtime";

let db: Db | undefined;

export function getDb() {
  return db ??= createDb(loadEnv().DATABASE_URL).db;
}
