import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { createDb } from "@pmaa/db/runtime";

const slug = "creating-engaging-digital-content";

test("FR-002 server renders the public webinar with accessible session choices", async ({
  page,
  request,
}) => {
  const path = `/webinars/${slug}`;
  const html = await (await request.get(path)).text();
  expect(html).toContain("<em>Digital Content</em>");
  expect(html).not.toMatch(
    /demo-draft|joinUrl|privateEmail|teams\.microsoft\.com/i,
  );

  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Creating Engaging Digital Content on the GROW LMS",
  );
  const registerNow = page.getByRole("link", { name: "Register now" });
  await expect(registerNow).toHaveCSS("background-color", "rgb(189, 36, 127)");
  await registerNow.click();
  await expect(page).toHaveURL(/#sessions$/);
  await expect(page.getByText("Places available", { exact: true })).toHaveCount(2);
  await expect(page.getByText("Session full")).toBeAttached();
  await expect(page.getByText("Registration closed")).toBeAttached();
  const registration = page.getByRole("link", {
    name: /Register for this session/,
  });
  await expect(registration).toHaveCount(1);
  await expect(registration).toHaveAttribute(
    "href",
    `${path}/register?session=demo-open`,
  );

  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("FR-002 public API excludes unpublished data", async ({
  request,
  page,
}) => {
  const response = await request.get(`/api/public/events/${slug}`);
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toBe("no-store");
  const body = await response.json();
  expect(
    body.sessions.map(
      ({ availability }: { availability: string }) => availability,
    ),
  ).toEqual(["open", "open", "full", "closed"]);
  expect(body.sessions[1]).toMatchObject({ id: "demo-workshop", type: "in_person", venueName: "GROW Training Room" });
  expect(Object.keys(body.sessions[0]).sort()).toEqual([
    "availability",
    "endsAt",
    "id",
    "startsAt",
    "timeZone",
    "type",
  ]);
  expect(await response.text()).not.toMatch(/demo-draft|joinUrl|privateEmail/i);
  for (const hidden of ["draft-webinar", "unknown-webinar"]) {
    expect((await request.get(`/api/public/events/${hidden}`)).status()).toBe(
      404,
    );
  }
  await page.goto("/webinars/draft-webinar");
  await expect(page.getByText("This page could not be found.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Register now" })).toHaveCount(0);
});

test("FR-002 a saved event is 404 in draft, opens after publishing and shows registration closed after closing", async ({ page, request }) => {
  const testDatabase = process.env.TEST_DATABASE_URL;
  test.skip(!testDatabase, "Set TEST_DATABASE_URL to run the PostgreSQL-backed lifecycle test.");
  const slug = `public-lifecycle-${randomUUID()}`;
  const title = "Teacher training from PostgreSQL";
  const path = `/webinars/${slug}`;
  const api = `/api/public/events/${slug}`;
  const { pool } = createDb(testDatabase!);
  const headers = { connection: "close" };

  try {
    const signIn = await request.post("/api/dev/sign-in", { form: { role: "super_admin" }, maxRedirects: 0, headers });
    expect(signIn.status()).toBe(303);
    const create = await request.post("/api/admin/events", { headers, data: {
      title, slug, type: "online", description: "Learn with the PMAA team.",
      program: "Teacher Development", learningOutcomes: ["Plan an activity"],
    } });
    expect(create.status()).toBe(201);
    const eventId: string = (await create.json()).event.id;
    const session = await pool.query(
      "insert into sessions (event_id, starts_at, ends_at, time_zone, status) values ($1, now() + interval '1 day', now() + interval '25 hours', 'Asia/Amman', 'published') returning id",
      [eventId],
    );

    expect((await page.goto(path))?.status()).toBe(404);
    await expect(page.getByText("This page could not be found.")).toBeVisible();
    expect((await request.get(api, { headers })).status()).toBe(404);

    const publish = await request.post(`/api/admin/events/${eventId}/publish`, { headers, data: {} });
    expect(publish.status()).toBe(200);
    expect((await page.goto(path))?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByText("Learn with the PMAA team.")).toBeVisible();
    await expect(page.getByText("Teacher Development")).toBeVisible();
    await expect(page.getByText("Plan an activity")).toBeVisible();
    const published = await request.get(api, { headers });
    expect(published.status()).toBe(200);
    expect(await published.json()).toMatchObject({
      title, status: "published", sessions: [{ id: session.rows[0].id, availability: "open" }],
    });

    const close = await request.post(`/api/admin/events/${eventId}/close`, { headers, data: {} });
    expect(close.status()).toBe(200);
    expect((await page.reload())?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Registration closed" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Register now|Register for this session/ })).toHaveCount(0);
    const closed = await request.get(api, { headers });
    expect(closed.status()).toBe(200);
    expect(await closed.json()).toMatchObject({
      title, status: "closed", sessions: [{ id: session.rows[0].id, availability: "closed" }],
    });
    await page.goto(`${path}/register`);
    await expect(page.getByText("Registration closed.", { exact: true })).toBeVisible();
    expect((await request.post(`${api}/register`, { headers, data: { sessionId: session.rows[0].id } })).status()).toBe(404);
  } finally {
    try {
      await pool.query("delete from audit_log where entity_type = 'event' and entity_id in (select id::text from events where slug = $1)", [slug]);
      await pool.query("delete from events where slug = $1", [slug]);
    } finally {
      await pool.end();
    }
  }
});
