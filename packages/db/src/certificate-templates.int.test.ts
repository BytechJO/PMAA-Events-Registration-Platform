import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { allocateCertificateSerial } from "./certificate-serial";
import { createDb, type Db } from "./client";
import { runMigrations } from "./migrate";
import { certificateTemplates } from "./schema";

const url = process.env.TEST_DATABASE_URL;
if (!url && process.env.REQUIRE_DB_TESTS === "1") throw new Error("TEST_DATABASE_URL is required in CI");

describe.skipIf(!url)("T063 certificate templates and serials", () => {
  let db: Db;
  let close: () => Promise<void>;

  beforeAll(async () => {
    const conn = createDb(url!);
    db = conn.db;
    close = () => conn.pool.end();
    await runMigrations(db);
  });

  afterAll(async () => close?.());

  it("rejects a duplicate version for the same certificate template", async () => {
    const name = `attendance-${randomUUID()}`;
    const template = { name, version: 1, templateRef: "attendance-v1.html" };
    await db.insert(certificateTemplates).values(template);

    try {
      await expect(
        db.insert(certificateTemplates).values({ ...template, templateRef: "duplicate.html" }),
      ).rejects.toMatchObject({
        cause: { code: "23505", constraint: "certificate_templates_name_version_uq" },
      });

      await db.insert(certificateTemplates).values({
        ...template,
        version: 2,
        templateRef: "attendance-v2.html",
      });

      const versions = await db
        .select({ version: certificateTemplates.version })
        .from(certificateTemplates)
        .where(eq(certificateTemplates.name, name))
        .orderBy(certificateTemplates.version);

      expect(versions).toEqual([{ version: 1 }, { version: 2 }]);
    } finally {
      await db.delete(certificateTemplates).where(eq(certificateTemplates.name, name));
    }
  });

  it("formats two consecutive sequence values with the issue year and zero padding", async () => {
    const issuedAt = new Date("2027-03-15T00:00:00Z");
    const first = await allocateCertificateSerial(db, issuedAt);
    const second = await allocateCertificateSerial(db, issuedAt);

    const firstValue = BigInt(first.replace(/^PMAA-2027-/, ""));
    expect(first).toBe(`PMAA-2027-${firstValue.toString().padStart(6, "0")}`);
    expect(second).toBe(`PMAA-2027-${(firstValue + 1n).toString().padStart(6, "0")}`);
  });
});
