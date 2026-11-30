import { randomUUID } from "node:crypto";
import type { AdminSession } from "@pmaa/core";
import { closePublishedEvent, createDb, eventFixture, events, runMigrations, sessionFixture, sessions } from "@pmaa/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAdminEventGet, createAdminEventsGet, createDraftEventPatch, createDraftEventPost, createDraftEventPublish, createEventClose, getAdminEventDraft, listAdminEvents } from "./admin-events";

const url = process.env.TEST_DATABASE_URL;
if (!url && process.env.REQUIRE_DB_TESTS === "1") throw new Error("TEST_DATABASE_URL is required in CI");

const admin: AdminSession = { userId: "draft-test-admin", grants: [{ role: "super_admin" }] };
const draft = { title: "PMAA test webinar", slug: `draft-test-${randomUUID()}`, type: "online" };

const originalSlug = `${draft.slug}-original`;
const updatedSlug = `${draft.slug}-updated`;
const takenSlug = `${draft.slug}-taken`;
const publishSlug = `${draft.slug}-publish`;
const workshopSlug = `${draft.slug}-workshop`;
const otherSlug = `${draft.slug}-other`;
const closeSlug = `${draft.slug}-close`;
const unpublishableSlug = `${draft.slug}-unpublished`;
const policySlug = `${draft.slug}-policy`;
const editorSlug = `${draft.slug}-editor`;
const listPrefix = `${draft.slug}-list`;

function request(data: unknown, eventId?: string) {
  const url = "http://localhost/api/admin/events";
  return new Request(eventId ? `${url}/${eventId}` : url, {
    method: eventId ? "PATCH" : "POST",
    headers: { "content-type": "application/json", "x-correlation-id": "draft-test-request" },
    body: JSON.stringify(data),
  });
}

it("rejects anonymous requests, other roles and an invalid slug before accessing PostgreSQL", async () => {
  const noDb = () => { throw new Error("Should not access the database"); };
  const anonymous = createDraftEventPost(noDb, async () => null);
  const readOnly = createDraftEventPost(noDb, async () => ({ ...admin, grants: [{ role: "read_only" }] }));
  const signedIn = createDraftEventPost(noDb, async () => admin);

  expect((await anonymous(request(draft), {})).status).toBe(401);
  expect((await readOnly(request(draft), {})).status).toBe(403);
  expect((await signedIn(request({ ...draft, slug: "bad/slug" }), {})).status).toBe(400);
});

it("restricts the events list to Super Admin before accessing PostgreSQL", async () => {
  const noDb = () => { throw new Error("Should not access the database"); };
  const readOnly: AdminSession = { ...admin, grants: [{ role: "read_only" }] };

  await expect(listAdminEvents(null, noDb)).rejects.toMatchObject({ status: 401 });
  await expect(listAdminEvents(readOnly, noDb)).rejects.toMatchObject({ status: 403 });
});

it("checks permissions and event IDs before reading or updating a draft", async () => {
  const noDb = () => { throw new Error("Should not access the database"); };
  const readOnly: AdminSession = { ...admin, grants: [{ role: "read_only" }] };
  const eventId = "invalid-id";
  const context = { params: Promise.resolve({ eventId }) };

  await expect(getAdminEventDraft(readOnly, eventId, noDb)).rejects.toMatchObject({ status: 403 });
  await expect(getAdminEventDraft(admin, eventId, noDb)).rejects.toMatchObject({ status: 404 });

  const unauthorized = createDraftEventPatch(noDb, async () => null);
  const forbidden = createDraftEventPatch(noDb, async () => readOnly);
  const authorized = createDraftEventPatch(noDb, async () => admin);
  expect((await unauthorized(request(draft, eventId), context)).status).toBe(401);
  expect((await forbidden(request(draft, eventId), context)).status).toBe(403);
  expect((await authorized(request(draft, eventId), context)).status).toBe(404);
});

function statusRequest(eventId: string, action: "publish" | "close", contentType = "application/json") {
  return new Request(`http://localhost/api/admin/events/${eventId}/${action}`, {
    method: "POST",
    headers: { "content-type": contentType, "x-correlation-id": `${action}-test-request` },
    body: "{}",
  });
}

it.each([
  ["publish", createDraftEventPublish],
  ["close", createEventClose],
] as const)("requires Super Admin and JSON for %s before accessing PostgreSQL", async (action, createPost) => {
  const noDb = () => { throw new Error("Should not access the database"); };
  const readOnly: AdminSession = { ...admin, grants: [{ role: "read_only" }] };
  const eventId = randomUUID();
  const context = { params: Promise.resolve({ eventId }) };

  expect((await createPost(noDb, async () => null)(statusRequest(eventId, action), context)).status).toBe(401);
  expect((await createPost(noDb, async () => readOnly)(statusRequest(eventId, action), context)).status).toBe(403);
  expect((await createPost(noDb, async () => admin)(statusRequest(eventId, action, "text/plain"), context)).status).toBe(415);
});

it("guards both GET handlers and rejects malformed queries and event IDs before accessing PostgreSQL", async () => {
  const noDb = () => { throw new Error("Should not access the database"); };
  const eventId = "invalid-id";
  const context = { params: Promise.resolve({ eventId }) };
  const listUrl = "http://localhost/api/admin/events";
  const detailRequest = new Request(`${listUrl}/${eventId}`);
  const readOnly: AdminSession = { ...admin, grants: [{ role: "read_only" }] };

  expect((await createAdminEventsGet(noDb, async () => null)(new Request(listUrl), {})).status).toBe(401);
  expect((await createAdminEventsGet(noDb, async () => readOnly)(new Request(listUrl), {})).status).toBe(403);
  expect((await createAdminEventGet(noDb, async () => null)(detailRequest, context)).status).toBe(401);
  expect((await createAdminEventGet(noDb, async () => readOnly)(detailRequest, context)).status).toBe(403);
  expect((await createAdminEventGet(noDb, async () => admin)(detailRequest, context)).status).toBe(404);

  const list = createAdminEventsGet(noDb, async () => admin);
  for (const query of ["page=0", "pageSize=101", "page=1.5", "status=unknown", "type=unknown"]) {
    expect((await list(new Request(`${listUrl}?${query}`), {})).status).toBe(400);
  }
});

describe.skipIf(!url)("T013 event draft persistence", () => {
  let connection: ReturnType<typeof createDb>;

  beforeAll(async () => {
    connection = createDb(url!);
    await runMigrations(connection.db);
  });

  afterAll(async () => {
    if (!connection) return;
    const { pool } = connection;
    try {
      const slugs = [draft.slug, originalSlug, updatedSlug, takenSlug, publishSlug, workshopSlug, otherSlug, closeSlug, unpublishableSlug, policySlug, editorSlug, `${listPrefix}-draft`, `${listPrefix}-published`, `${listPrefix}-closed`];
      await pool.query("delete from audit_log where entity_type = 'event' and entity_id in (select id::text from events where slug = any($1))", [slugs]);
      await pool.query("delete from events where slug = any($1)", [slugs]);
    } finally {
      await pool.end();
    }
  });

  it("saves a draft and one correlated audit entry when two requests use the same slug", async () => {
    const { db, pool } = connection;
    const post = createDraftEventPost(() => db, async () => admin);
    const responses = await Promise.all([
      post(request({ ...draft, status: "published" }), {}),
      post(request({ ...draft, status: "published" }), {}),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    const created = responses.find((response) => response.status === 201)!;
    const body = await created.json();
    expect(created.headers.get("x-correlation-id")).toBe("draft-test-request");
    expect(body).toMatchObject({ event: { slug: draft.slug, status: "draft" }, correlationId: "draft-test-request" });

    const saved = await pool.query("select title, status, published_at from events where slug = $1", [draft.slug]);
    expect(saved.rows).toEqual([{ title: draft.title, status: "draft", published_at: null }]);
    const listed = await listAdminEvents(admin, () => db);
    expect(listed.find(({ id }) => id === body.event.id)).toEqual({
      id: body.event.id, title: draft.title, slug: draft.slug, type: "online", status: "draft",
    });

    const audit = await pool.query(
      "select actor_id, action, correlation_id, after from audit_log where entity_type = 'event' and entity_id = $1",
      [body.event.id],
    );
    expect(audit.rows).toEqual([{
      actor_id: admin.userId,
      action: "event.created",
      correlation_id: "draft-test-request",
      after: { slug: draft.slug, status: "draft", type: "online", certificateRule: "attended", minAttendancePercent: 50 },
    }]);
  });

  it("updates the same draft, audits only the successful change and preserves omitted fields", async () => {
    const { db, pool } = connection;
    const original = await pool.query(
      "insert into events (title, slug, type, description) values ($1, $2, 'online', $3) returning id",
      ["Original title", originalSlug, "Original description"],
    );
    const taken = await pool.query(
      "insert into events (title, slug, type, status) values ($1, $2, 'online', 'published') returning id",
      ["Published event", takenSlug],
    );
    const eventId: string = original.rows[0].id;
    const post = createDraftEventPatch(() => db, async () => admin);
    const patch = (id: string, data: unknown) => post(request(data, id), { params: Promise.resolve({ eventId: id }) });
    const read = (id: string) => getAdminEventDraft(admin, id, () => db);

    expect(await read(eventId)).toMatchObject({ id: eventId, title: "Original title", description: "Original description" });
    expect((await patch(randomUUID(), { title: "Missing" })).status).toBe(404);
    expect((await patch(taken.rows[0].id, { title: "Blocked" })).status).toBe(409);
    const duplicate = await patch(eventId, { title: "Rolled back", slug: takenSlug });
    expect(duplicate.status).toBe(409);
    expect(await duplicate.json()).toMatchObject({ message: "This slug is already taken. Choose a different slug." });
    expect(await read(eventId)).toMatchObject({ title: "Original title", slug: originalSlug });

    const edits = { title: "New title", slug: updatedSlug, type: "in_person", status: "published" };
    const updated = await patch(eventId, edits);
    expect(updated.status).toBe(200);
    expect(updated.headers.get("x-correlation-id")).toBe("draft-test-request");
    expect(await updated.json()).toMatchObject({
      event: { id: eventId, slug: updatedSlug, type: "in_person", status: "draft" },
      correlationId: "draft-test-request",
    });
    expect((await patch(eventId, edits)).status).toBe(200);
    expect(await read(eventId)).toMatchObject({
      id: eventId, title: "New title", slug: updatedSlug, type: "in_person", description: "Original description", status: "draft",
      certificateRule: "attended", minAttendancePercent: 50,
      program: null, learningOutcomes: [], bannerUrl: null, reminderOffsetsHours: [24, 1],
    });
    const audit = await pool.query(
      "select actor_id, action, correlation_id, before, after from audit_log where entity_type = 'event' and entity_id = $1",
      [eventId],
    );
    expect(audit.rows).toEqual([{
      actor_id: admin.userId,
      action: "event.updated",
      correlation_id: "draft-test-request",
      before: { slug: originalSlug, type: "online", status: "draft", certificateRule: "attended", minAttendancePercent: 50 },
      after: {
        slug: updatedSlug, type: "in_person", status: "draft", certificateRule: "attended", minAttendancePercent: 50,
        changedFields: ["title", "slug", "type"],
      },
    }]);
  });

  it("requires an eligible session on the same event and audits a single publish on concurrent requests (FR-002, FR-014)", async () => {
    const { db, pool } = connection;
    const event = eventFixture({ slug: publishSlug, status: "draft" });
    const other = eventFixture({ slug: otherSlug, status: "closed" });
    await db.insert(events).values([event, other]);

    const post = createDraftEventPublish(() => db, async () => admin);
    const publish = (eventId: string) => post(statusRequest(eventId, "publish"), { params: Promise.resolve({ eventId }) });
    expect((await publish(randomUUID())).status).toBe(404);
    expect((await publish(other.id)).status).toBe(409);
    const missing = await publish(event.id);
    expect(missing.status).toBe(409);
    expect(await missing.json()).toMatchObject({ message: "Add at least one valid upcoming session before publishing." });

    await db.insert(sessions).values([
      sessionFixture(other.id),
      sessionFixture(event.id, { status: "cancelled" }),
      sessionFixture(event.id, { startsAt: new Date(Date.now() - 86_400_000) }),
      sessionFixture(event.id, { timeZone: "Not/A_Time_Zone" }),
    ]);
    expect((await publish(event.id)).status).toBe(409);
    const before = await pool.query("select status, published_at from events where id = $1", [event.id]);
    expect(before.rows).toEqual([{ status: "draft", published_at: null }]);

    await db.insert(sessions).values(sessionFixture(event.id));
    const responses = await Promise.all([publish(event.id), publish(event.id)]);
    const results = await Promise.all(responses.map(async (response) => {
      expect(response.status).toBe(200);
      expect(response.headers.get("x-correlation-id")).toBe("publish-test-request");
      return response.json();
    }));
    expect(results[0]).toEqual(results[1]);
    expect(results[0]).toMatchObject({
      event: { id: event.id, status: "published", publishedAt: expect.any(String) },
      correlationId: "publish-test-request",
    });

    const edited = createDraftEventPatch(() => db, async () => admin);
    expect((await edited(request({ slug: "changed-after-publishing" }, event.id), {
      params: Promise.resolve({ eventId: event.id }),
    })).status).toBe(409);
    const stored = await pool.query("select status, published_at, slug from events where id = $1", [event.id]);
    expect(stored.rows).toEqual([{ status: "published", published_at: new Date(results[0].event.publishedAt), slug: publishSlug }]);

    const audit = await pool.query("select actor_id, action, correlation_id, before, after from audit_log where entity_id = $1", [event.id]);
    expect(audit.rows).toEqual([{
      actor_id: admin.userId,
      action: "event.published",
      correlation_id: "publish-test-request",
      before: { status: "draft" },
      after: { status: "published" },
    }]);
  });

  it("requires a venue and address or valid map link for an in-person session", async () => {
    const { db } = connection;
    const event = eventFixture({ slug: workshopSlug, type: "in_person" });
    await db.insert(events).values(event);
    await db.insert(sessions).values(sessionFixture(event.id, { venueName: "Workshop room", venueMapUrl: "not-a-url" }));

    const post = createDraftEventPublish(() => db, async () => admin);
    const publish = () => post(statusRequest(event.id, "publish"), { params: Promise.resolve({ eventId: event.id }) });
    expect((await publish()).status).toBe(409);

    await db.insert(sessions).values(sessionFixture(event.id, { venueName: "Workshop room", venueAddress: "Main Street" }));
    expect((await publish()).status).toBe(200);
  });

  it("closes a published event exactly once and rolls the change back when audit recording fails (FR-014)", async () => {
    const { db, pool } = connection;
    const publishedAt = new Date("2026-11-01T10:00:00Z");
    const event = eventFixture({ slug: closeSlug, status: "published", publishedAt });
    const unpublished = eventFixture({ slug: unpublishableSlug });
    await db.insert(events).values([event, unpublished]);

    const post = createEventClose(() => db, async () => admin);
    const close = (eventId: string) => post(statusRequest(eventId, "close"), { params: Promise.resolve({ eventId }) });
    expect((await close(randomUUID())).status).toBe(404);
    const blocked = await close(unpublished.id);
    expect(blocked.status).toBe(409);
    expect(await blocked.json()).toMatchObject({ message: "Only published events can be closed." });

    await expect(closePublishedEvent(db, event.id, "", "failed-close")).rejects.toThrow("actorId");
    const before = await pool.query("select status from events where id = $1", [event.id]);
    expect(before.rows).toEqual([{ status: "published" }]);

    const responses = await Promise.all([close(event.id), close(event.id)]);
    for (const response of responses) {
      expect(response.status).toBe(200);
      expect(response.headers.get("x-correlation-id")).toBe("close-test-request");
      expect(await response.json()).toMatchObject({
        event: { id: event.id, status: "closed", publishedAt: publishedAt.toISOString() },
        correlationId: "close-test-request",
      });
    }

    const stored = await pool.query("select status, published_at from events where id = $1", [event.id]);
    expect(stored.rows).toEqual([{ status: "closed", published_at: publishedAt }]);
    const audit = await pool.query(
      "select actor_id, action, correlation_id, before, after from audit_log where entity_type = 'event' and entity_id = any($1)",
      [[event.id, unpublished.id]],
    );
    expect(audit.rows).toEqual([{
      actor_id: admin.userId,
      action: "event.closed",
      correlation_id: "close-test-request",
      before: { status: "published" },
      after: { status: "closed" },
    }]);
  });

  it("stores certificate policy at creation and on edit, and guards changes to inactive attendance thresholds", async () => {
    const { db, pool } = connection;
    const post = createDraftEventPost(() => db, async () => admin);
    const input = { ...draft, slug: policySlug };
    expect((await post(request({ ...input, certificateRule: "manual", minAttendancePercent: 25 }), {})).status).toBe(400);
    const created = await post(request({ ...input, certificateRule: "attended", minAttendancePercent: 0 }), {});
    expect(created.status).toBe(201);
    const body = await created.json();
    expect(body.event).toMatchObject({ certificateRule: "attended", minAttendancePercent: 0 });

    const eventId: string = body.event.id;
    const handlePatch = createDraftEventPatch(() => db, async () => admin);
    const patch = (data: unknown) => handlePatch(request(data, eventId), { params: Promise.resolve({ eventId }) });
    expect((await patch({ minAttendancePercent: 100 })).status).toBe(400);
    expect((await patch({ minAttendancePercent: 99 })).status).toBe(200);
    expect((await patch({ certificateRule: "registered" })).status).toBe(200);
    expect((await patch({ minAttendancePercent: 20 })).status).toBe(400);

    const saved = await pool.query("select certificate_rule, min_attendance_percent from events where id = $1", [eventId]);
    expect(saved.rows).toEqual([{ certificate_rule: "registered", min_attendance_percent: 99 }]);
    expect(await getAdminEventDraft(admin, eventId, () => db)).toMatchObject({
      certificateRule: "registered", minAttendancePercent: 99,
    });

    const audit = await pool.query(
      "select before, after from audit_log where entity_type = 'event' and entity_id = $1 and action = 'event.updated'",
      [eventId],
    );
    expect(audit.rows).toHaveLength(2);
    expect(audit.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({
        before: expect.objectContaining({ certificateRule: "attended", minAttendancePercent: 0 }),
        after: expect.objectContaining({ certificateRule: "attended", minAttendancePercent: 99, changedFields: ["minAttendancePercent"] }),
      }),
      expect.objectContaining({
        before: expect.objectContaining({ certificateRule: "attended", minAttendancePercent: 99 }),
        after: expect.objectContaining({ certificateRule: "registered", minAttendancePercent: 99, changedFields: ["certificateRule"] }),
      }),
    ]));
  });

  it("creates and edits event content and reminder offsets, with no audit row for an identical retry", async () => {
    const { db, pool } = connection;
    const post = createDraftEventPost(() => db, async () => admin);
    const fields = {
      program: "Teacher Development",
      learningOutcomes: ["Plan an activity", "Evaluate the results"],
      bannerUrl: "https://example.org/banner.png",
      reminderOffsetsHours: [2, 48],
    };
    const created = await post(request({ ...draft, slug: editorSlug, ...fields }), {});
    expect(created.status).toBe(201);
    const eventId: string = (await created.json()).event.id;
    const read = () => getAdminEventDraft(admin, eventId, () => db);
    expect(await read()).toMatchObject({ ...fields, reminderOffsetsHours: [48, 2] });

    const handler = createDraftEventPatch(() => db, async () => admin);
    const patch = (data: unknown) => handler(request(data, eventId), { params: Promise.resolve({ eventId }) });
    expect((await patch({ reminderOffsetsHours: [0] })).status).toBe(400);
    expect((await patch({ bannerUrl: "data:text/html,example" })).status).toBe(400);
    expect((await patch(fields)).status).toBe(200);
    const updated = { program: null, learningOutcomes: ["Teach a lesson"], bannerUrl: null, reminderOffsetsHours: [] };
    expect((await patch(updated)).status).toBe(200);
    expect((await patch(updated)).status).toBe(200);
    expect(await read()).toMatchObject(updated);

    const result = await pool.query(
      "select program, learning_outcomes, banner_url, reminder_offsets_hours from events where id = $1", [eventId],
    );
    expect(result.rows).toEqual([{
      program: null, learning_outcomes: ["Teach a lesson"], banner_url: null, reminder_offsets_hours: [],
    }]);
    const audit = await pool.query(
      "select after from audit_log where entity_type = 'event' and entity_id = $1 and action = 'event.updated'", [eventId],
    );
    expect(audit.rows).toEqual([{
      after: expect.objectContaining({ changedFields: ["program", "learningOutcomes", "bannerUrl", "reminderOffsetsHours"] }),
    }]);
  });

  it("reads saved events with stable pagination, filters and literal search, and returns details in every lifecycle state", async () => {
    const { db } = connection;
    const createdAt = new Date("2026-11-01T08:00:00Z");
    const publishedAt = new Date("2026-11-02T08:00:00Z");
    const outcomes = ["Plan a lesson"];
    const published = eventFixture({
      id: "10000000-0000-4000-8000-" + randomUUID().slice(-12),
      slug: `${listPrefix}-published`, title: "Published 100% teaching", status: "published",
      type: "online", program: "Teacher Development", createdAt, publishedAt,
      learningOutcomes: outcomes, description: "Training details", bannerUrl: "https://example.org/banner.png",
      reminderOffsetsHours: [48, 2], certificateRule: "attended", minAttendancePercent: 70,
    });
    const closed = eventFixture({
      id: "20000000-0000-4000-8000-" + randomUUID().slice(-12),
      slug: `${listPrefix}-closed`, title: "Closed online event", status: "closed",
      type: "online", program: "Teacher Development", createdAt, publishedAt,
    });
    const savedDraft = eventFixture({
      id: "30000000-0000-4000-8000-" + randomUUID().slice(-12),
      slug: `${listPrefix}-draft`, title: "Draft workshop", status: "draft", type: "in_person", createdAt,
    });
    await db.insert(events).values([published, closed, savedDraft]);

    const list = createAdminEventsGet(() => db, async () => admin);
    const detail = createAdminEventGet(() => db, async () => admin);
    const baseUrl = "http://localhost/api/admin/events";
    const headers = { "x-correlation-id": "events-get-test" };
    const listUri = (params: Record<string, string>) => new Request(`${baseUrl}?${new URLSearchParams(params)}`, { headers });
    const first = await list(listUri({ q: listPrefix.toUpperCase(), pageSize: "2" }), {});
    expect(first.status).toBe(200);
    expect(first.headers.get("cache-control")).toBe("private, no-store");
    expect(first.headers.get("x-correlation-id")).toBe("events-get-test");
    expect(await first.json()).toMatchObject({
      events: [
        { id: savedDraft.id, title: savedDraft.title, slug: savedDraft.slug, type: "in_person", status: "draft" },
        { id: closed.id, title: closed.title, slug: closed.slug, type: "online", status: "closed" },
      ],
      pagination: { page: 1, pageSize: 2, hasNextPage: true },
      correlationId: "events-get-test",
    });
    const second = await list(listUri({ q: listPrefix, page: "2", pageSize: "2" }), {});
    expect(await second.json()).toMatchObject({
      events: [{ id: published.id }],
      pagination: { page: 2, pageSize: 2, hasNextPage: false },
    });
    const filtered = await list(listUri({
      q: listPrefix, program: "Teacher Development", type: "online", status: "published",
    }), {});
    expect(await filtered.json()).toMatchObject({ events: [{ id: published.id }] });
    const wildcard = await list(listUri({ q: "100%", program: "Teacher Development", status: "published" }), {});
    expect(await wildcard.json()).toMatchObject({ events: [{ id: published.id }] });
    expect(await (await list(listUri({ q: `${listPrefix}%` }), {})).json()).toMatchObject({ events: [] });

    for (const event of [published, savedDraft, closed]) {
      const result = await detail(new Request(`${baseUrl}/${event.id}`, { headers }), { params: Promise.resolve({ eventId: event.id }) });
      expect(result.status).toBe(200);
      expect(result.headers.get("cache-control")).toBe("private, no-store");
      expect(result.headers.get("x-correlation-id")).toBe("events-get-test");
      expect(await result.json()).toMatchObject({
        event: { ...event, createdAt: createdAt.toISOString(), publishedAt: event.publishedAt?.toISOString() ?? null },
        correlationId: "events-get-test",
      });
    }
    const missingId = randomUUID();
    expect((await detail(new Request(`${baseUrl}/${missingId}`), { params: Promise.resolve({ eventId: missingId }) })).status).toBe(404);
  });
});
