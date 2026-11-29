import { ConflictError, roleLabels, roles, type Role } from "@pmaa/core";
import { and, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import type { Db } from "./client";
import { adminUsers, contacts, events, registrations, sessions, userRoles } from "./schema";
import { eventFixture, registrationFixture, sessionFixture } from "./test-data";

const demoWebinar = eventFixture({
  id: "9d2df66b-5382-4d12-a320-d8dce2dcfbdb",
  slug: "demo-creating-engaging-digital-content",
  title: "Demo: Creating Engaging Digital Content",
  type: "online",
  status: "published",
});

const demoWorkshop = eventFixture({
  id: "ee186ef9-07f8-4608-be65-42a5c905d26e",
  slug: "demo-hands-on-digital-teaching",
  title: "Demo: Hands-on Digital Teaching",
  type: "in_person",
  status: "published",
});

const demoSessions = {
  morning: { id: "b52dec30-8f66-4133-8e65-436a28bf62e1", eventId: demoWebinar.id, title: "Morning session", daysAhead: 7, utcHour: 8 },
  afternoon: { id: "17bf1d9a-32f4-485c-bd99-331ddf7749ea", eventId: demoWebinar.id, title: "Afternoon session", daysAhead: 14, utcHour: 11 },
  evening: { id: "028a3f1e-9993-4676-b16d-f72593895f48", eventId: demoWebinar.id, title: "Evening session", daysAhead: 21, utcHour: 14 },
  workshop: {
    id: "f3a58a2d-a794-4b48-8edf-7c967b2d8837",
    eventId: demoWorkshop.id,
    title: "Hands-on workshop",
    daysAhead: 10,
    utcHour: 9,
    capacity: 20,
    venueName: "Demo Training Room",
    venueAddress: "Amman, Jordan",
  },
};

const demoAdminIds: Record<Role, string> = {
  super_admin: "d0f5e048-eeed-47b1-8ddc-63326256b113",
  event_admin: "e0ab68ab-1882-4942-87d6-e6c134a0665a",
  attendance_manager: "1714d365-68fe-4e8c-89dc-11a5d6f5a645",
  read_only: "88fc5496-0f1e-4755-9526-b15f679b2529",
};

const demoAdmins = roles.map((role) => ({
  id: demoAdminIds[role],
  email: `pmaa-demo-${role.replaceAll("_", "-")}@example.test`,
  displayName: `Demo ${roleLabels[role]}`,
}));

const demoRoleGrants = roles.map((role) => ({ userId: demoAdminIds[role], roleKey: role }));

const demoTeachers = {
  one: {
    id: "1212c87b-6e51-4760-a1ca-d1774db389fa",
    normalizedEmail: "pmaa-demo-teacher-one@example.test",
    fullName: "Demo Teacher One",
  },
  two: {
    id: "16638659-9947-4ded-a59e-ea1a81f0b845",
    normalizedEmail: "pmaa-demo-teacher-two@example.test",
    fullName: "Demo Teacher Two",
  },
};

const demoRegistrations = [
  registrationFixture(demoSessions.morning.id, demoTeachers.one.id, { id: "d03a9ec0-8148-435c-9f14-098197f762bc" }),
  registrationFixture(demoSessions.afternoon.id, demoTeachers.two.id, { id: "f8418333-de6b-448a-8fe5-43eec64dc236" }),
  registrationFixture(demoSessions.evening.id, demoTeachers.one.id, { id: "78140e81-8ed6-4bd1-a81b-794c46814809" }),
  registrationFixture(demoSessions.workshop.id, demoTeachers.two.id, {
    id: "542d7c03-d147-4e96-9a5c-fedf7361b210",
    status: "pending",
  }),
];

/** Seeds stable demo rows and moves expired demo sessions back into the future. */
export async function seedDemoData(db: Pick<Db, "transaction">, now = new Date()): Promise<string> {
  const sessionRows = Object.values(demoSessions).map(({ eventId, daysAhead, utcHour, ...session }) => {
    const startsAt = new Date(now);
    startsAt.setUTCDate(startsAt.getUTCDate() + daysAhead);
    startsAt.setUTCHours(utcHour, 0, 0, 0);

    return sessionFixture(eventId, {
      ...session,
      startsAt,
      status: "published",
      registrationOpensAt: now,
      registrationClosesAt: startsAt,
    });
  });

  await db.transaction(async (tx) => {
    await tx
      .insert(events)
      .values([{ ...demoWebinar, publishedAt: now }, { ...demoWorkshop, publishedAt: now }])
      .onConflictDoNothing({ target: events.id });

    await tx.insert(sessions).values(sessionRows).onConflictDoUpdate({
      target: sessions.id,
      set: {
        startsAt: sql`excluded.starts_at`,
        endsAt: sql`excluded.ends_at`,
        registrationOpensAt: sql`excluded.registration_opens_at`,
        registrationClosesAt: sql`excluded.registration_closes_at`,
      },
      setWhere: and(sql`${sessions.eventId} = excluded.event_id`, lte(sessions.startsAt, now)),
    });

    await tx.insert(adminUsers).values(demoAdmins).onConflictDoNothing({ target: adminUsers.id });
    await tx.insert(userRoles).values(demoRoleGrants).onConflictDoNothing({
      target: [userRoles.userId, userRoles.roleKey, userRoles.eventId],
    });
    await tx.insert(contacts).values(Object.values(demoTeachers)).onConflictDoNothing({ target: contacts.id });
    await tx.insert(registrations).values(demoRegistrations).onConflictDoNothing({ target: registrations.id });
  });

  return demoWebinar.id;
}

/** Removes only the rows created by the demo seed, as one transaction. */
export async function resetDemoData(db: Pick<Db, "transaction">): Promise<void> {
  const eventIds = [demoWebinar.id, demoWorkshop.id];
  const adminIds = Object.values(demoAdminIds);

  await db.transaction(async (tx) => {
    // Lock parents before checking the rows their foreign keys can cascade to.
    await tx.select({ id: events.id }).from(events).where(inArray(events.id, eventIds)).for("update");
    await tx.select({ id: adminUsers.id }).from(adminUsers).where(inArray(adminUsers.id, adminIds)).for("update");

    await tx.delete(registrations).where(inArray(registrations.id, demoRegistrations.map(({ id }) => id)));
    await tx.delete(userRoles).where(or(...demoRoleGrants.map(({ userId, roleKey }) =>
      and(eq(userRoles.userId, userId), eq(userRoles.roleKey, roleKey), isNull(userRoles.eventId)),
    )));
    await tx.delete(sessions).where(inArray(sessions.id, Object.values(demoSessions).map(({ id }) => id)));

    const [extraSession] = await tx.select({ id: sessions.id }).from(sessions)
      .where(inArray(sessions.eventId, eventIds)).limit(1);
    const [extraGrant] = await tx.select({ id: userRoles.id }).from(userRoles)
      .where(or(inArray(userRoles.eventId, eventIds), inArray(userRoles.userId, adminIds))).limit(1);
    if (extraSession || extraGrant) throw new ConflictError("Demo data is linked to non-seed records");

    await tx.delete(events).where(inArray(events.id, eventIds));
    await tx.delete(adminUsers).where(inArray(adminUsers.id, adminIds));
    await tx.delete(contacts).where(inArray(contacts.id, Object.values(demoTeachers).map(({ id }) => id)));
  });
}
