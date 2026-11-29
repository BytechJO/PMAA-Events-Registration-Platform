import { randomUUID } from "node:crypto";
import { idempotencyKey } from "@pmaa/core";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, type Db } from "./client";
import { runMigrations } from "./migrate";
import { enqueueOutbox, inTransaction, recordAudit } from "./patterns";
import { auditLog, events, outboxMessages } from "./schema";

const url = process.env.TEST_DATABASE_URL;
if (!url && process.env.REQUIRE_DB_TESTS === "1") {
  throw new Error("TEST_DATABASE_URL is required in CI");
}

describe.skipIf(!url)("transaction + audit + outbox pattern", () => {
  let db: Db;
  let close: () => Promise<void>;

  beforeAll(async () => {
    const conn = createDb(url!);
    db = conn.db;
    close = () => conn.pool.end();
    await runMigrations(db);
    await runMigrations(db); // A second run must be a no-op.
  });

  beforeEach(async () => {
    await db.execute(sql`truncate table ${outboxMessages}, ${auditLog}`);
  });

  afterAll(async () => close?.());

  const message = (entityId: string) => ({
    kind: "email.confirmation",
    idempotencyKey: idempotencyKey("email", "confirmation", entityId, 1),
    payload: { registrationId: entityId },
    correlationId: "corr-1",
  });

  const audit = (entityId: string) => ({
    actorId: "admin-1",
    action: "registration.created",
    entityType: "registration",
    entityId,
    after: { status: "confirmed" },
    correlationId: "corr-1",
  });

  it("commits the audit entry and the outbox message together", async () => {
    await inTransaction(db, async (tx) => {
      await recordAudit(tx, audit("reg_1"));
      await enqueueOutbox(tx, message("reg_1"));
    });

    expect(await db.select().from(auditLog)).toHaveLength(1);

    const [row] = await db.select().from(outboxMessages);
    expect(row?.status).toBe("pending");
    expect(row?.correlationId).toBe("corr-1");
  });

  it("publishes a draft event and records one audit entry (FR-014)", async () => {
    const eventId = randomUUID();
    const actorId = "admin-1";
    const correlationId = "corr-publish-event";

    await db.insert(events).values({
      id: eventId,
      type: "online",
      title: "Audit test webinar",
      slug: `audit-test-${eventId}`,
      status: "draft",
    });

    try {
      await inTransaction(db, async (tx) => {
        const [published] = await tx
          .update(events)
          .set({ status: "published", publishedAt: new Date() })
          .where(and(eq(events.id, eventId), eq(events.status, "draft")))
          .returning({ status: events.status });

        if (!published) {
          throw new Error("Expected one draft event to be published");
        }

        await recordAudit(tx, {
          actorId,
          action: "event.published",
          entityType: "event",
          entityId: eventId,
          before: { status: "draft" },
          after: { status: published.status },
          correlationId,
        });
      });

      const [event] = await db
        .select({ status: events.status })
        .from(events)
        .where(eq(events.id, eventId));

      expect(event?.status).toBe("published");

      const auditRows = await db
        .select()
        .from(auditLog)
        .where(eq(auditLog.entityId, eventId));

      expect(auditRows).toHaveLength(1);
      expect(auditRows[0]).toMatchObject({
        actorId,
        action: "event.published",
        entityType: "event",
        entityId: eventId,
        before: { status: "draft" },
        after: { status: "published" },
        correlationId,
      });
    } finally {
      await db.delete(events).where(eq(events.id, eventId));
    }
  });

  it("rolls both back when the work fails", async () => {
    await expect(
      inTransaction(db, async (tx) => {
        await recordAudit(tx, audit("reg_2"));
        await enqueueOutbox(tx, message("reg_2"));
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    expect(await db.select().from(auditLog)).toHaveLength(0);
    expect(await db.select().from(outboxMessages)).toHaveLength(0);
  });

  it("ignores a second message with the same idempotency key (a retried request cannot send twice)", async () => {
    for (let i = 0; i < 3; i++) {
      await inTransaction(db, (tx) => enqueueOutbox(tx, message("reg_3")));
    }

    expect(await db.select().from(outboxMessages)).toHaveLength(1);
  });
});
