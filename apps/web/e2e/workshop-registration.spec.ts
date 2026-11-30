import { expect, test } from "@playwright/test";

const event = "/webinars/creating-engaging-digital-content";

test("AT-05 an in-person session shows its form and a local pending receipt", async ({ page }) => {
  await page.goto(event);
  await page.getByRole("link", { name: /request a place for the in-person session/i }).click();
  await expect(page.getByRole("heading", { name: "Selected workshop session" })).toBeVisible();
  await expect(page.getByText("GROW Training Room")).toBeVisible();
  await expect(page.getByLabel("Interested program")).toHaveValue("GROW LMS for Teachers");

  await page.getByRole("button", { name: "Send my request" }).click();
  await expect(page.getByText("Choose a calling code and enter a valid phone number.")).toBeVisible();
  await page.getByLabel("Attendee name").fill("Demo Teacher");
  await page.getByLabel("Email", { exact: true }).fill("teacher@example.org");
  await page.getByRole("combobox", { name: /^Calling code/ }).click();
  await page.getByRole("combobox", { name: "Search country or calling code" }).fill("+962");
  await page.getByRole("option", { name: /Jordan/ }).click();
  await page.getByLabel("Phone (WhatsApp)").fill("791234567");
  await page.getByRole("checkbox", { name: /contact me by email/i }).check();

  const posts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST") posts.push(request.url());
  });
  await page.getByRole("button", { name: "Send my request" }).click();
  await expect(page.getByRole("heading", { name: "Request received" })).toBeVisible();
  await expect(page.getByText("Pending review", { exact: true })).toBeVisible();
  expect(posts).toEqual([]);
});

test("a closed session URL does not open a different session form", async ({ page }) => {
  await page.goto(event + "/register?session=demo-closed");
  await expect(page.getByText("This session is unavailable. Choose another session to register.")).toBeVisible();
  await expect(page.getByRole("form")).toHaveCount(0);
});
