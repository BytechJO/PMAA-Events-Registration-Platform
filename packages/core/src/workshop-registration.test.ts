import { describe, expect, it } from "vitest";
import { workshopConsent, workshopRegistrationSchema } from "./workshop-registration";

const draft = {
  name: " Demo Teacher ",
  email: " DEMO@example.org ",
  phone: "+962791234567",
  program: "GROW LMS for Teachers",
  comments: "",
  emailConsent: true,
  whatsappConsent: false,
  consentVersion: workshopConsent.version,
};

describe("AT-05 workshop request preview validation", () => {
  it("normalizes attendee data and accepts optional WhatsApp consent", () => {
    expect(workshopRegistrationSchema.parse(draft)).toMatchObject({
      name: "Demo Teacher", email: "demo@example.org", phone: "+962791234567", whatsappConsent: false,
    });
  });

  it.each([
    ["phone", "0791234567"],
    ["emailConsent", false],
    ["comments", "A".repeat(1001)],
    ["consentVersion", "v0"],
  ])("rejects invalid %s", (key, value) => {
    expect(workshopRegistrationSchema.safeParse({ ...draft, [key]: value }).success).toBe(false);
  });
});
