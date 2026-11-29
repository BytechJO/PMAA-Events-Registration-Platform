import { randomUUID } from "node:crypto";
import type { NewEvent, NewRegistration, NewSession } from "./schema";

export function eventFixture(overrides: Partial<NewEvent> = {}) {
  const { id = randomUUID(), slug = `test-event-${id}`, title = "Test event", type = "online", ...fields } = overrides;
  return { ...fields, id, slug, title, type } satisfies NewEvent;
}

export function sessionFixture(eventId: string, overrides: Omit<Partial<NewSession>, "eventId"> = {}) {
  const {
    id = randomUUID(),
    startsAt = new Date(Date.now() + 86_400_000),
    endsAt = new Date(startsAt.getTime() + 3_600_000),
    timeZone = "Asia/Amman",
    ...fields
  } = overrides;
  return { ...fields, id, eventId, startsAt, endsAt, timeZone } satisfies NewSession;
}

export function registrationFixture(
  sessionId: string,
  contactId: string,
  overrides: Omit<Partial<NewRegistration>, "sessionId" | "contactId"> = {},
) {
  const { id = randomUUID(), status = "confirmed", ...fields } = overrides;
  return { ...fields, id, sessionId, contactId, status } satisfies NewRegistration;
}
