import { describe, expect, it } from "vitest";
import { eventDraftPatchSchema, eventDraftSchema, eventSlugFromTitle } from "./event-draft";

describe("event drafts", () => {
  it("suggests a URL slug without changing the title", () => {
    expect(eventSlugFromTitle("  Café & PMAA 2027!  ")).toBe("cafe-pmaa-2027");
    expect(eventSlugFromTitle("ندوة")).toBe("");
  });

  it("allows an Arabic title with a manually chosen slug", () => {
    expect(eventDraftSchema.parse({ title: " ندوة ", slug: "teacher-webinar", type: "online" })).toEqual({
      title: "ندوة",
      slug: "teacher-webinar",
      type: "online",
      description: "",
      certificateRule: "attended",
    });
  });

  it("validates draft edits without defaulting omitted fields", () => {
    expect(eventDraftPatchSchema.parse({ title: " Updated " })).toEqual({ title: "Updated" });
    expect(eventDraftPatchSchema.parse({ description: "  " })).toEqual({ description: "" });
    expect(eventDraftPatchSchema.safeParse({ status: "published" }).success).toBe(false);
    expect(eventDraftPatchSchema.safeParse({ slug: "invalid/slug" }).success).toBe(false);
  });

  it("validates the certificate rule and accepts only whole percentages from 0 through 99", () => {
    const event = { title: "Webinar", slug: "webinar", type: "online" };
    for (const percent of [0, 99]) {
      expect(eventDraftSchema.parse({ ...event, minAttendancePercent: percent }).minAttendancePercent).toBe(percent);
    }
    for (const percent of [-1, 100, 50.5, "50"]) {
      expect(eventDraftPatchSchema.safeParse({ minAttendancePercent: percent }).success).toBe(false);
    }
    expect(eventDraftSchema.safeParse({ ...event, certificateRule: "invalid" }).success).toBe(false);
    expect(eventDraftPatchSchema.safeParse({ certificateRule: "registered", minAttendancePercent: 50 }).success).toBe(false);
    expect(eventDraftPatchSchema.parse({ certificateRule: "manual" })).toEqual({ certificateRule: "manual" });
  });

  it("normalizes event editor details and validates reminders and banner URLs", () => {
    expect(eventDraftPatchSchema.parse({
      program: " Teaching ",
      learningOutcomes: [" Plan an activity "],
      bannerUrl: "https://example.org/banner.png",
      reminderOffsetsHours: [2, 48],
    })).toEqual({
      program: "Teaching", learningOutcomes: ["Plan an activity"],
      bannerUrl: "https://example.org/banner.png", reminderOffsetsHours: [48, 2],
    });
    expect(eventDraftPatchSchema.parse({ bannerUrl: null, reminderOffsetsHours: [] })).toEqual({
      bannerUrl: null, reminderOffsetsHours: [],
    });
    for (const reminderOffsetsHours of [[0], [-1], [1.5], [2, 2], ["1"]]) {
      expect(eventDraftPatchSchema.safeParse({ reminderOffsetsHours }).success).toBe(false);
    }
    expect(eventDraftPatchSchema.safeParse({ bannerUrl: "file:///banner.png" }).success).toBe(false);
  });

  it.each(["", "UPPERCASE", "two--words", "-leading", "has/slash"])("rejects invalid slug %j", (slug) => {
    expect(eventDraftSchema.safeParse({ title: "Webinar", slug, type: "online" }).success).toBe(false);
  });
});
