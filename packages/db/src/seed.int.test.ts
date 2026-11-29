import { randomUUID } from "node:crypto";
import { roles } from "@pmaa/core";
import { eq, inArray, like, TransactionRollbackError } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "./client";
import { runMigrations } from "./migrate";
import { adminUsers, contacts, events, registrations, sessions, userRoles } from "./schema";
import { resetDemoData, seedDemoData } from "./seed";
import { eventFixture, registrationFixture, sessionFixture } from "./test-data";

const url = process.env.TEST_DATABASE_URL;
if (!url && process.env.REQUIRE_DB_TESTS === "1") throw new Error("TEST_DATABASE_URL is required in CI");

describe.skipIf(!url)("T016 demo data seed", () => {
  let db: Db;
  let close: () => Promise<void>;

  beforeAll(async () => {
    const connection = createDb(url!);
    db = connection.db;
    close = () => connection.pool.end();
    await runMigrations(db);
  });

  afterAll(async () => close?.());

  it("keeps one webinar and three future sessions across repeated runs", async () => {
    await expect(db.transaction(async (tx) => {
      const now = new Date("2027-03-01T12:00:00Z");
      const eventId = await seedDemoData(tx, now);
      const readSessions = () => tx
        .select()
        .from(sessions)
        .where(eq(sessions.eventId, eventId))
        .orderBy(sessions.id);

      const firstSessions = await readSessions();
      expect(firstSessions).toHaveLength(3);
      expect(firstSessions.every(({ startsAt }) => startsAt > now)).toBe(true);

      expect(await seedDemoData(tx, now)).toBe(eventId);
      const webinars = await tx.select().from(events).where(eq(events.slug, "demo-creating-engaging-digital-content"));
      expect(webinars).toHaveLength(1);
      expect(webinars[0]).toMatchObject({ id: eventId, type: "online", status: "published" });
      expect(await readSessions()).toEqual(firstSessions);

      const afterLastSession = new Date(Math.max(...firstSessions.map(({ endsAt }) => endsAt.getTime())) + 1);
      await seedDemoData(tx, afterLastSession);
      const refreshed = await readSessions();
      expect(refreshed.map(({ id }) => id)).toEqual(firstSessions.map(({ id }) => id));
      expect(refreshed.every(({ startsAt }) => startsAt > afterLastSession)).toBe(true);

      tx.rollback();
    })).rejects.toBeInstanceOf(TransactionRollbackError);
  });
  it("keeps the demo workshop, admins and registrations stable across repeated runs", async () => {
    await expect(db.transaction(async (tx) => {
      const now = new Date("2027-03-01T12:00:00Z");

      async function readFixtures() {
        const workshop = await tx
          .select({ id: events.id, type: events.type, startsAt: sessions.startsAt, venue: sessions.venueName })
          .from(events)
          .innerJoin(sessions, eq(sessions.eventId, events.id))
          .where(eq(events.slug, "demo-hands-on-digital-teaching"));
        const admins = await tx
          .select({ userId: adminUsers.id, grantId: userRoles.id, role: userRoles.roleKey })
          .from(adminUsers)
          .innerJoin(userRoles, eq(userRoles.userId, adminUsers.id))
          .where(like(adminUsers.email, "pmaa-demo-%@example.test"))
          .orderBy(userRoles.roleKey);
        const signups = await tx
          .select({ id: registrations.id, contactId: contacts.id, status: registrations.status, type: events.type })
          .from(registrations)
          .innerJoin(contacts, eq(contacts.id, registrations.contactId))
          .innerJoin(sessions, eq(sessions.id, registrations.sessionId))
          .innerJoin(events, eq(events.id, sessions.eventId))
          .where(like(contacts.normalizedEmail, "pmaa-demo-teacher-%@example.test"))
          .orderBy(registrations.id);
        return { workshop, admins, signups };
      }

      await seedDemoData(tx, now);
      const first = await readFixtures();
      expect(first.workshop).toHaveLength(1);
      expect(first.workshop[0]).toMatchObject({ type: "in_person", venue: "Demo Training Room" });
      expect(first.workshop[0]?.startsAt.getTime()).toBeGreaterThan(now.getTime());

      expect(first.admins.map(({ role }) => role)).toEqual([...roles].sort());
      expect(new Set(first.admins.map(({ userId }) => userId)).size).toBe(roles.length);

      expect(first.signups).toHaveLength(4);
      expect(first.signups.filter(({ type, status }) => type === "online" && status === "confirmed")).toHaveLength(3);
      expect(first.signups.filter(({ type, status }) => type === "in_person" && status === "pending")).toHaveLength(1);

      await seedDemoData(tx, now);
      expect(await readFixtures()).toEqual(first);

      tx.rollback();
    })).rejects.toBeInstanceOf(TransactionRollbackError);
  });

  it("resets only seed rows and can run twice", async () => {
    await expect(db.transaction(async (tx) => {
      const now = new Date("2027-03-01T12:00:00Z");
      const unrelated = eventFixture({ slug: `demo-unrelated-${randomUUID()}`, title: "Unrelated test event" });
      const unrelatedSession = sessionFixture(unrelated.id, { startsAt: now });
      const contactId = randomUUID();
      const unrelatedRegistration = registrationFixture(unrelatedSession.id, contactId);
      await tx.insert(events).values(unrelated);
      await tx.insert(sessions).values(unrelatedSession);
      await tx.insert(contacts).values({
        id: contactId,
        normalizedEmail: `reset-check-${contactId}@example.test`,
        fullName: "Reset Verification Teacher",
      });
      await tx.insert(registrations).values(unrelatedRegistration);

      const webinarId = await seedDemoData(tx, now);
      const [workshop] = await tx.select({ id: events.id }).from(events)
        .where(eq(events.slug, "demo-hands-on-digital-teaching"));
      expect(workshop).toBeDefined();

      for (let run = 0; run < 2; run++) {
        await resetDemoData(tx);
        expect(await tx.select().from(events).where(inArray(events.id, [webinarId, workshop!.id]))).toHaveLength(0);
        expect(await tx.select().from(sessions).where(inArray(sessions.eventId, [webinarId, workshop!.id]))).toHaveLength(0);
        expect(await tx.select().from(adminUsers).where(like(adminUsers.email, "pmaa-demo-%@example.test"))).toHaveLength(0);
        expect(await tx.select().from(contacts).where(like(contacts.normalizedEmail, "pmaa-demo-teacher-%@example.test"))).toHaveLength(0);
        expect(await tx.select({ id: events.id }).from(events).where(eq(events.id, unrelated.id))).toEqual([{ id: unrelated.id }]);
        expect(await tx.select({ id: sessions.id }).from(sessions).where(eq(sessions.eventId, unrelated.id))).toEqual([{ id: unrelatedSession.id }]);
        expect(await tx.select({ id: registrations.id }).from(registrations)
          .where(eq(registrations.id, unrelatedRegistration.id))).toEqual([{ id: unrelatedRegistration.id }]);
      }

      tx.rollback();
    })).rejects.toBeInstanceOf(TransactionRollbackError);
  });

  it("rolls back the reset if deleting a demo event would cascade to a non-seed session", async () => {
    await expect(db.transaction(async (tx) => {
      const now = new Date("2027-03-01T12:00:00Z");
      const webinarId = await seedDemoData(tx, now);
      const unrelatedSession = sessionFixture(webinarId, { startsAt: now });
      await tx.insert(sessions).values(unrelatedSession);

      await expect(resetDemoData(tx)).rejects.toThrow("Demo data is linked to non-seed records");
      const remaining = await tx.select({ id: sessions.id }).from(sessions).where(eq(sessions.eventId, webinarId));
      expect(remaining).toHaveLength(4);
      expect(remaining).toContainEqual({ id: unrelatedSession.id });

      tx.rollback();
    })).rejects.toBeInstanceOf(TransactionRollbackError);
  });
});
