import { randomUUID } from "node:crypto";
import { contacts, createDb, eventFixture, events, registrationFixture, registrations, runMigrations, sessionFixture, sessions } from "@pmaa/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadPublicEvent } from "./public-events";

const url = process.env.TEST_DATABASE_URL;
if (!url && process.env.REQUIRE_DB_TESTS === "1") throw new Error("TEST_DATABASE_URL is required in CI");

describe.skipIf(!url)("FR-002 public event data from PostgreSQL", () => {
  let connection: ReturnType<typeof createDb>;
  const slug = `public-int-${randomUUID()}`;
  const email = `${slug}@example.org`;

  beforeAll(async () => {
    connection = createDb(url!);
    await runMigrations(connection.db);
  });

  afterAll(async () => {
    try {
      await connection.pool.query("delete from registrations where contact_id in (select id from contacts where normalized_email = $1)", [email]);
      await connection.pool.query("delete from contacts where normalized_email = $1", [email]);
      await connection.pool.query("delete from events where slug = $1", [slug]);
    } finally {
      await connection.pool.end();
    }
  });

  it("hides a draft, reads public fields and capacity after publication, and closes every public session when the event closes", async () => {
    const { db, pool } = connection;
    const now = Date.now();
    const event = eventFixture({
      slug, learningOutcomes: ["Plan a lesson"], description: "Teacher training",
      bannerUrl: "https://example.org/banner.png", program: "Teacher Development",
    });
    const read = () => loadPublicEvent(slug, now, () => db);
    await db.insert(events).values(event);
    expect(await read()).toBeNull();

    const full = sessionFixture(event.id, { status: "published", capacity: 1 });
    const open = sessionFixture(event.id, { status: "published", startsAt: new Date(now + 172_800_000) });
    const hidden = sessionFixture(event.id, { status: "draft" });
    await db.insert(sessions).values([hidden, full, open]);
    const [contact] = await db.insert(contacts).values({ normalizedEmail: email, fullName: "Test attendee" }).returning();
    await db.insert(registrations).values(registrationFixture(full.id, contact.id));
    await pool.query("update events set status = 'published' where id = $1", [event.id]);
    const published = await read();
    expect(published).toMatchObject({
      preview: false,
      event: {
        slug, status: "published", intro: "Teacher training", learningOutcomes: ["Plan a lesson"],
        program: "Teacher Development", bannerUrl: "https://example.org/banner.png",
        sessions: [{ id: full.id, availability: "full" }, { id: open.id, availability: "open" }],
      },
    });
    expect(published?.event.sessions).toHaveLength(2);
    expect(JSON.stringify(published)).not.toContain(email);

    await pool.query("update events set status = 'closed' where id = $1", [event.id]);
    expect(await read()).toMatchObject({
      preview: false, event: { status: "closed", sessions: [{ availability: "closed" }, { availability: "closed" }] },
    });
  });
});
