import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createDb } from "@pmaa/db/runtime";

const testDatabase = process.env.TEST_DATABASE_URL;

function getAdminEventJson(page: Page, path: string) {
  return page.evaluate(async (url) => {
    const response = await fetch(url);
    return { status: response.status, body: await response.json() };
  }, path);
}

test("Super Admin creates a draft, opens it from Events and saves changes", async ({ page }) => {
  test.skip(!testDatabase, "Set TEST_DATABASE_URL to run the database-backed browser test.");
  const suffix = randomUUID();
  const title = `PMAA browser draft ${suffix}`;
  const slug = `pmaa-browser-draft-${suffix}`;

  const { pool } = createDb(testDatabase!);
  try {
    await page.goto("/admin");
    await page.getByRole("button", { name: "Super Admin", exact: true }).click();
    await page.getByRole("link", { name: "New event" }).click();
    await expect(page).toHaveURL(/\/admin\/events\/new$/);
    await expect(page.getByRole("heading", { name: "New event" })).toBeVisible();
    const accessibility = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(accessibility.violations.map((violation) => violation.id)).toEqual([]);

    await page.getByLabel("Event title").fill(title);
    const slugField = page.getByLabel("URL slug");
    const preview = page.getByTestId("public-url-preview");
    const previewUrl = (value: string) => new URL(`/webinars/${value}`, page.url()).href;
    await expect(slugField).toHaveValue(slug);
    await expect(preview).toHaveText(previewUrl(slug));
    await slugField.fill("custom-preview");
    await expect(preview).toHaveText(previewUrl("custom-preview"));
    await slugField.fill(slug);
    await page.getByLabel("Event type").selectOption("in_person");
    await page.getByLabel("Description (optional)").fill("Browser test only");
    const program = page.getByLabel("Program (optional)");
    const outcomes = page.getByLabel("Learning outcomes (optional)");
    const banner = page.getByLabel("Banner URL (optional)");
    const reminders = page.getByLabel("Reminder hours before the session");
    await expect(reminders).toHaveValue("24, 1");
    await program.fill("Teacher Development");
    await outcomes.fill("Plan an activity\nEvaluate the results");
    await banner.fill("https://example.org/banner.png");
    await reminders.fill("2, 48");
    const rule = page.getByLabel("Certificate rule");
    const threshold = page.getByRole("slider", { name: "Minimum attendance" });
    await expect(rule).toHaveValue("attended");
    await expect(threshold).toHaveValue("50");
    await threshold.press("Home");
    await expect(threshold).toHaveValue("0");
    const responsePromise = page.waitForResponse((response) =>
      response.url().endsWith("/api/admin/events") && response.request().method() === "POST"
    );
    await page.getByRole("button", { name: "Save draft" }).click();

    const response = await responsePromise;
    expect(response.status()).toBe(201);
    const created = await response.json();
    expect(created).toMatchObject({ event: { slug, type: "in_person", status: "draft" } });
    const eventId: string = created.event.id;
    const query = new URLSearchParams({ q: slug, status: "draft" });
    const list = await getAdminEventJson(page, `/api/admin/events?${query}`);
    expect(list.status).toBe(200);
    expect(list.body).toMatchObject({ events: [{ id: eventId, slug, status: "draft" }] });
    await expect(page.getByRole("status")).toContainText("Draft saved");
    const saved = await pool.query("select title, description, status, certificate_rule, min_attendance_percent from events where slug = $1", [slug]);
    expect(saved.rows).toEqual([{
      title, description: "Browser test only", status: "draft", certificate_rule: "attended", min_attendance_percent: 0,
    }]);

    await page.getByRole("link", { name: "Back to events" }).click();
    await expect(page).toHaveURL(/\/admin\/events$/);
    const row = page.getByRole("row").filter({ hasText: slug });
    await expect(row.getByRole("rowheader")).toContainText(title);
    await expect(row.getByRole("cell", { name: "In-person event" })).toBeVisible();
    await expect(row.getByRole("cell", { name: "Draft", exact: true })).toBeVisible();

    await page.reload();
    await expect(row.getByRole("cell", { name: "Draft", exact: true })).toBeVisible();
    await row.getByRole("link", { name: title, exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/events\/[0-9a-f-]+$/);
    await expect(page.getByRole("heading", { name: "Edit draft" })).toBeVisible();
    await expect(page.getByLabel("Event title")).toHaveValue(title);
    await expect(page.getByLabel("URL slug")).toHaveValue(slug);
    await expect(page.getByLabel("Event type")).toHaveValue("in_person");
    await expect(page.getByLabel("Description (optional)")).toHaveValue("Browser test only");
    await expect(preview).toHaveText(previewUrl(slug));
    await expect(program).toHaveValue("Teacher Development");
    await expect(outcomes).toHaveValue("Plan an activity\nEvaluate the results");
    await expect(banner).toHaveValue("https://example.org/banner.png");
    await expect(reminders).toHaveValue("48, 2");
    await expect(rule).toHaveValue("attended");
    await expect(threshold).toHaveValue("0");

    const editedTitle = `Edited ${title}`;
    await page.getByLabel("Event title").fill(editedTitle);
    await expect(page.getByLabel("URL slug")).toHaveValue(slug);
    await page.getByLabel("Event type").selectOption("online");
    await page.getByLabel("Description (optional)").fill("Edited browser draft");
    await program.fill("Advanced Teaching");
    await outcomes.fill("Teach a lesson");
    await banner.clear();
    await reminders.clear();
    await rule.selectOption("registered");
    await expect(threshold).toBeDisabled();
    await rule.selectOption("attended");
    await expect(threshold).toBeEnabled();
    await threshold.press("End");
    await expect(threshold).toHaveValue("99");
    const patchResponse = page.waitForResponse((response) =>
      response.request().method() === "PATCH" && response.url().includes("/api/admin/events/")
    );
    await page.getByRole("button", { name: "Save changes" }).click();
    expect((await patchResponse).status()).toBe(200);
    await expect(page.getByRole("status")).toHaveText("Changes saved.");

    await page.reload();
    await expect(page.getByLabel("Event title")).toHaveValue(editedTitle);
    await expect(page.getByLabel("Description (optional)")).toHaveValue("Edited browser draft");
    await expect(program).toHaveValue("Advanced Teaching");
    await expect(outcomes).toHaveValue("Teach a lesson");
    await expect(banner).toHaveValue("");
    await expect(reminders).toHaveValue("");
    await expect(threshold).toHaveValue("99");
    await rule.selectOption("manual");
    await expect(threshold).toBeDisabled();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("status")).toHaveText("Changes saved.");
    await page.reload();
    await expect(rule).toHaveValue("manual");
    await expect(threshold).toBeDisabled();
    await expect(threshold).toHaveValue("99");
    const policy = await pool.query("select certificate_rule, min_attendance_percent from events where slug = $1", [slug]);
    expect(policy.rows).toEqual([{ certificate_rule: "manual", min_attendance_percent: 99 }]);
    const detail = await getAdminEventJson(page, `/api/admin/events/${eventId}`);
    expect(detail.status).toBe(200);
    expect(detail.body).toMatchObject({
      event: { id: eventId, title: editedTitle, program: "Advanced Teaching", learningOutcomes: ["Teach a lesson"], bannerUrl: null, reminderOffsetsHours: [], certificateRule: "manual" },
    });
    await page.getByRole("link", { name: "Back to events" }).click();
    await expect(row.getByRole("link", { name: editedTitle, exact: true })).toBeVisible();
    await expect(row.getByRole("cell", { name: "Online webinar" })).toBeVisible();
    await expect(row.getByRole("cell", { name: "Draft", exact: true })).toBeVisible();
  } finally {
    try {
      await pool.query("delete from audit_log where entity_type = 'event' and entity_id in (select id::text from events where slug = $1)", [slug]);
      await pool.query("delete from events where slug = $1", [slug]);
    } finally {
      await pool.end();
    }
  }
});

test("Read-only admin cannot view the events list or open the draft editor", async ({ page }) => {
  await page.goto("/admin");
  await page.getByRole("button", { name: "Read-only", exact: true }).click();
  await expect(page.getByRole("heading", { name: "You don't have access to this page" })).toBeVisible();
  await expect(page.getByRole("table", { name: "Events list" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "New event" })).toHaveCount(0);
  await page.goto("/admin/events/new");
  await expect(page.getByRole("heading", { name: "You don't have access to this page" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save draft" })).toHaveCount(0);
  await page.goto(`/admin/events/${randomUUID()}`);
  await expect(page.getByRole("heading", { name: "You don't have access to this page" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save changes" })).toHaveCount(0);
});

test("Super Admin can publish a saved draft only after it has an eligible session", async ({ page }) => {
  test.skip(!testDatabase, "Set TEST_DATABASE_URL to run the database-backed browser test.");
  const title = `PMAA publish draft ${randomUUID()}`;
  const slug = title.toLowerCase().replaceAll(" ", "-");
  const { pool } = createDb(testDatabase!);

  try {
    const { rows } = await pool.query(
      "insert into events (title, slug, type) values ($1, $2, 'online') returning id", [title, slug],
    );
    const eventId: string = rows[0].id;
    await page.goto("/admin");
    await page.getByRole("button", { name: "Super Admin", exact: true }).click();
    await page.getByRole("link", { name: title, exact: true }).click();

    const publish = page.getByRole("button", { name: "Publish", exact: true });
    await page.getByLabel("Description (optional)").fill("Save this before publishing");
    await expect(publish).toBeDisabled();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("status")).toHaveText("Changes saved.");

    await publish.click();
    await expect(page.locator("form").getByRole("alert")).toContainText("Add at least one valid upcoming session before publishing.");
    await pool.query(
      "insert into sessions (event_id, starts_at, ends_at, time_zone) values ($1, now() + interval '1 day', now() + interval '25 hours', 'Asia/Amman')",
      [eventId],
    );

    await publish.click();
    await expect(page.getByRole("status")).toHaveText("Event published.");
    await page.getByRole("link", { name: "Back to events" }).click();
    const row = page.getByRole("row").filter({ hasText: slug });
    await expect(row.getByRole("cell", { name: "Published", exact: true })).toBeVisible();

    await page.reload();
    await expect(row.getByRole("cell", { name: "Published", exact: true })).toBeVisible();
  } finally {
    try {
      await pool.query("delete from audit_log where entity_type = 'event' and entity_id in (select id::text from events where slug = $1)", [slug]);
      await pool.query("delete from events where slug = $1", [slug]);
    } finally {
      await pool.end();
    }
  }
});

test("Super Admin confirms and closes a published event from the Events list", async ({ page }) => {
  test.skip(!testDatabase, "Set TEST_DATABASE_URL to run the database-backed browser test.");
  const title = `PMAA close event ${randomUUID()}`;
  const slug = title.toLowerCase().replaceAll(" ", "-");
  const { pool } = createDb(testDatabase!);

  try {
    const { rows } = await pool.query(
      "insert into events (title, slug, type, status, published_at) values ($1, $2, 'online', 'published', now()) returning id",
      [title, slug],
    );
    const eventId: string = rows[0].id;
    await page.goto("/admin");
    await page.getByRole("button", { name: "Super Admin", exact: true }).click();
    const row = page.getByRole("row").filter({ hasText: slug });
    const close = row.getByRole("button", { name: `Close event: ${title}` });

    page.once("dialog", (dialog) => dialog.dismiss());
    await close.click();
    await expect(row.getByRole("cell", { name: "Published", exact: true })).toBeVisible();

    page.once("dialog", (dialog) => dialog.accept());
    const request = page.waitForResponse((response) =>
      response.request().method() === "POST" && response.url().endsWith(`/api/admin/events/${eventId}/close`)
    );
    await close.click();
    const response = await request;
    expect(response.status()).toBe(200);
    const correlationId = response.headers()["x-correlation-id"];
    expect(correlationId).toBeTruthy();
    await expect(row.getByRole("cell", { name: "Closed", exact: true })).toBeVisible();
    await expect(close).toHaveCount(0);

    await page.reload();
    await expect(row.getByRole("cell", { name: "Closed", exact: true })).toBeVisible();
    const audit = await pool.query(
      "select correlation_id, before, after from audit_log where entity_type = 'event' and entity_id = $1 and action = 'event.closed'",
      [eventId],
    );
    expect(audit.rows).toEqual([{
      correlation_id: correlationId,
      before: { status: "published" },
      after: { status: "closed" },
    }]);
  } finally {
    try {
      await pool.query("delete from audit_log where entity_type = 'event' and entity_id in (select id::text from events where slug = $1)", [slug]);
      await pool.query("delete from events where slug = $1", [slug]);
    } finally {
      await pool.end();
    }
  }
});
