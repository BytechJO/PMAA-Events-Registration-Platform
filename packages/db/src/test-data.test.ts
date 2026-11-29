import { describe, expect, it } from "vitest";
import { eventFixture, registrationFixture, sessionFixture } from "./test-data";

describe("T016 reusable database fixtures", () => {
  it("generates a unique event slug and accepts event overrides", () => {
    const first = eventFixture();
    const second = eventFixture({ type: "in_person", title: "Test workshop" });

    expect(first.slug).toBe(`test-event-${first.id}`);
    expect(second.slug).not.toBe(first.slug);
    expect(second).toMatchObject({ type: "in_person", title: "Test workshop" });
  });

  it("links a session to its event and defaults to a one-hour session", () => {
    const event = eventFixture();
    const startsAt = new Date("2027-03-01T12:00:00Z");
    const session = sessionFixture(event.id, { startsAt, capacity: 20 });

    expect(session).toMatchObject({
      eventId: event.id,
      startsAt,
      endsAt: new Date("2027-03-01T13:00:00Z"),
      timeZone: "Asia/Amman",
      capacity: 20,
    });
  });

  it("links registrations to the supplied session and contact and accepts an explicit status", () => {
    const session = sessionFixture(eventFixture().id);
    const contactId = "f5548af5-e08f-411f-90cf-b5814334929e";
    const confirmed = registrationFixture(session.id, contactId);
    const pending = registrationFixture(session.id, contactId, { status: "pending" });

    expect(confirmed).toMatchObject({ sessionId: session.id, contactId, status: "confirmed" });
    expect(pending).toMatchObject({ sessionId: session.id, contactId, status: "pending" });
    expect(pending.id).not.toBe(confirmed.id);
  });
});
