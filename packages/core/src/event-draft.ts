import { z } from "zod";

export const attendanceThresholdError = "Minimum attendance only applies to the Attended certificate rule.";
export const defaultMinAttendancePercent = 50;
export const defaultReminderOffsetsHours = [24, 1];

export const eventSlugSchema = z.string().trim().max(120, "Use at most 120 characters.")
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters or numbers separated by hyphens.");

export function allowsAttendanceThreshold(rule: string | undefined, percent: number | undefined) {
  return percent === undefined || rule === undefined || rule === "attended";
}

const attendanceThresholdCheck = {
  path: ["minAttendancePercent"],
  error: attendanceThresholdError,
};

const eventDetailsSchema = z.object({
  title: z.string().trim().min(1, "Enter an event title."),
  slug: eventSlugSchema,
  type: z.enum(["online", "in_person"], { error: "Select an event type." }),
  description: z.string().trim(),
  program: z.string().trim().min(1).nullable(),
  learningOutcomes: z.array(z.string().trim().min(1)),
  bannerUrl: z.url({ protocol: /^https?$/, error: "Enter a banner URL that begins with https:// or http://." }).nullable(),
  reminderOffsetsHours: z.array(z.int32({ error: "Use whole numbers for reminder hours." }).positive("Reminder hours must be greater than zero."))
    .refine((offsets) => new Set(offsets).size === offsets.length, "Enter each reminder time once.")
    .transform((offsets) => offsets.sort((first, second) => second - first)),
  certificateRule: z.enum(["registered", "attended", "manual"], { error: "Select a certificate rule." }),
  minAttendancePercent: z.int().min(0).max(99, "Minimum attendance cannot exceed 99%."),
});

export const eventDraftSchema = eventDetailsSchema.extend({
  description: eventDetailsSchema.shape.description.default(""),
  program: eventDetailsSchema.shape.program.optional(),
  learningOutcomes: eventDetailsSchema.shape.learningOutcomes.optional(),
  bannerUrl: eventDetailsSchema.shape.bannerUrl.optional(),
  reminderOffsetsHours: eventDetailsSchema.shape.reminderOffsetsHours.optional(),
  certificateRule: eventDetailsSchema.shape.certificateRule.default("attended"),
  minAttendancePercent: eventDetailsSchema.shape.minAttendancePercent.optional(),
}).refine((data) => allowsAttendanceThreshold(data.certificateRule, data.minAttendancePercent), attendanceThresholdCheck);

export const eventDraftPatchSchema = eventDetailsSchema.partial()
  .refine((data) => Object.keys(data).length > 0, "Enter at least one event field.")
  .refine((data) => allowsAttendanceThreshold(data.certificateRule, data.minAttendancePercent), attendanceThresholdCheck);

export type EventDraft = z.output<typeof eventDraftSchema>;

export function eventSlugFromTitle(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
