import { and, asc, eq, inArray } from "drizzle-orm";
import type { Db } from "./client";
import { registrations, sessions } from "./schema";

export function listPublicEventSessions(db: Db, eventId: string) {
  return db.select({
    id: sessions.id,
    startsAt: sessions.startsAt,
    endsAt: sessions.endsAt,
    timeZone: sessions.timeZone,
    registrationOpensAt: sessions.registrationOpensAt,
    registrationClosesAt: sessions.registrationClosesAt,
    capacity: sessions.capacity,
    occupied: db.$count(registrations, and(
      eq(registrations.sessionId, sessions.id),
      inArray(registrations.status, ["confirmed", "approved"]),
    )),
  }).from(sessions)
    .where(and(eq(sessions.eventId, eventId), eq(sessions.status, "published")))
    .orderBy(asc(sessions.startsAt), asc(sessions.id));
}
