import { expect, test } from "@playwright/test";

const webinarPath = "/webinars/creating-engaging-digital-content";
const endpoint =
  "/api/public/events/creating-engaging-digital-content/register";
const valid = {
  firstName: "Samer",
  lastName: "Teacher",
  email: "teacher@school.example",
  school: "Example School",
  country: "JO",
  role: "Teacher",
  sessionId: "demo-open",
  emailConsent: true,
  consentVersion: "email-v1",
};

test("FR-003 shows field errors, then submits from the webinar page", async ({
  page,
}) => {
  await page.goto(webinarPath);
  await page.getByRole("link", { name: /register for this session/i }).click();
  await expect(
    page.getByRole("heading", { name: "Register Now" }),
  ).toBeVisible();
  await expect(page.getByLabel("Preferred webinar session")).toHaveValue(
    "demo-open",
  );

  await expect(page.getByText("Registration preview. Use sample details. No registration will be saved and no email will be sent.")).toBeVisible();
  const save = page.getByRole("button", { name: "Save" });
  await save.click();
  await expect(page.getByText("Enter your first name.")).toBeVisible();
  await expect(
    page.getByText("Agree to receive emails about this webinar.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByRole("checkbox")).toBeFocused();

  await page.getByRole("checkbox").press("Space");
  await page.getByLabel("First name").fill(valid.firstName);
  await page.getByLabel("Last name").fill(valid.lastName);
  await page.getByLabel("Email address").fill(valid.email);
  await page.getByLabel("School/Institution").fill(valid.school);
  await page.getByRole("combobox", { name: /^Country/ }).click();
  await page.getByRole("combobox", { name: "Search countries" }).fill("Jordan");
  await page.getByRole("option", { name: "Jordan" }).click();
  await expect(page.locator("#country .fi-jo")).not.toHaveCSS("background-image", "none");
  await expect(page.getByRole("combobox", { name: "Calling code +962" })).toBeVisible();
  await page.getByRole("combobox", { name: /^Calling code/ }).click();
  await page.getByRole("combobox", { name: "Search country or calling code" }).fill("+971");
  await page.getByRole("option", { name: /United Arab Emirates/ }).click();
  await page.getByLabel("Phone (optional)").fill("0501234567");
  await page.getByLabel("Phone (optional)").blur();
  await expect(page.getByLabel("Phone (optional)")).toHaveValue("501234567");
  await page.getByLabel("Role", { exact: true }).selectOption(valid.role);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);

  await page.route(endpoint, async (route) => {
    await expect(page.getByRole("button", { name: "Saving…" })).toBeDisabled();
    expect(route.request().postDataJSON()).toMatchObject({ country: "JO", phone: "+971501234567" });
    await route.continue();
  });
  await save.click();
  await expect(page).toHaveURL(/\/registered\?token=preview-/);
  await expect(page.getByRole("heading", { name: /you're registered/i })).toBeVisible();
  await expect(page.getByText("preview@example.invalid", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Google Calendar" })).toBeVisible();
  expect(await page.content()).not.toContain(valid.email);
  const calendarLink = await page.getByRole("link", { name: "Apple / .ics file" }).getAttribute("href");
  expect(calendarLink).toBeTruthy();
  const calendar = await page.request.get(calendarLink!);
  expect(calendar.ok()).toBe(true);
  expect(await calendar.text()).toContain("Demo preview only");
});

test("FR-003 server rejects bad input and unavailable sessions and returns consent metadata", async ({
  request,
}) => {
  const invalid = await request.post(endpoint, {
    data: { ...valid, email: "bad" },
  });
  expect(invalid.status()).toBe(400);
  expect(await invalid.json()).toMatchObject({
    fieldErrors: { email: "Enter a valid email address." },
  });

  const full = await request.post(endpoint, {
    data: { ...valid, sessionId: "demo-full" },
  });
  expect(full.status()).toBe(409);

  const accepted = await request.post(endpoint, { data: valid });
  expect(accepted.ok()).toBe(true);
  expect(await accepted.json()).toEqual({
    preview: true,
    previewToken: expect.stringMatching(/^preview-/),
    consent: {
      channel: "email",
      granted: true,
      consentTextVersion: "email-v1",
      recordedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
      source: "public_form",
    },
  });
});
