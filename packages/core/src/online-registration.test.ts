import { describe, expect, it } from "vitest";
import { normalizeRegistrationPhone, validateOnlineRegistration } from "./online-registration";

const valid = {
  firstName: " Samer ",
  lastName: "Teacher",
  email: " Teacher@school.example ",
  school: "Example School",
  country: "JO",
  role: "Teacher",
  phone: "+962 79-123-4567",
  sessionId: "demo-open",
  emailConsent: true,
  consentVersion: "email-v1",
};

describe("FR-003 registration validation", () => {
  it("normalizes contact information and allows an omitted phone", () => {
    expect(validateOnlineRegistration(valid)).toMatchObject({
      success: true, data: { firstName: "Samer", email: "teacher@school.example", phone: "+962791234567" },
    });
    expect(validateOnlineRegistration({ ...valid, phone: undefined }).success).toBe(true);
  });

  it("validates the combined name and school at their length limits", () => {
    const firstName = "A".repeat(110);
    const lastName = "B".repeat(39);
    expect(validateOnlineRegistration({ ...valid, firstName, lastName, school: "A".repeat(200) }).success).toBe(true);
    expect(validateOnlineRegistration({ ...valid, firstName, lastName: lastName + "B" })).toMatchObject({
      success: false, fieldErrors: { lastName: "Use 2 to 150 characters for your full name." },
    });
    expect(validateOnlineRegistration({ ...valid, school: "AB" }).success).toBe(true);
  });

  it.each([
    ["email", "bad-email"],
    ["phone", "0791234567"],
    ["phone", "---"],
    ["country", "ZZ"],
    ["emailConsent", false],
    ["consentVersion", "old"],
    ["firstName", "  "],
    ["lastName", ""],
    ["school", ""],
    ["school", "A"],
    ["school", "A".repeat(201)],
    ["role", ""],
    ["role", "Unlisted role"],
    ["sessionId", ""],
  ])("rejects invalid %s", (field, value) => {
    expect(validateOnlineRegistration({ ...valid, [field]: value })).toMatchObject({
      success: false, fieldErrors: { [field]: expect.any(String) },
    });
  });
});

describe("registration calling codes", () => {
  it("combines a local number with its selected calling code", () => {
    expect(normalizeRegistrationPhone("791234567", "JO", "+962")).toBe("+962791234567");
    expect(normalizeRegistrationPhone("0791234567", "JO", "+962")).toBe("+962791234567");
    expect(normalizeRegistrationPhone("0212345678", "IT", "+39")).toBe("+390212345678");
    expect(normalizeRegistrationPhone("+971501234567", "JO", "+962")).toBeNull();
    expect(normalizeRegistrationPhone("123", "JO", "+962")).toBeNull();
    expect(normalizeRegistrationPhone("791234567")).toBeNull();
    expect(normalizeRegistrationPhone("")).toBe("");
  });
});