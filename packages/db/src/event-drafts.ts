import { isDeepStrictEqual } from "node:util";
import { AppError, ConflictError, NotFoundError } from "@pmaa/core";
import { allowsAttendanceThreshold, attendanceThresholdError } from "@pmaa/core/event-draft";
import { and, eq, gt, inArray } from "drizzle-orm";
import type { Db, Tx } from "./client";
import { inTransaction, recordAudit } from "./patterns";
import { events, sessions } from "./schema";

const editableFields = [
  "title", "slug", "type", "description", "program", "learningOutcomes", "bannerUrl", "reminderOffsetsHours",
  "certificateRule", "minAttendancePercent",
] as const;
type DraftPatch = Partial<Pick<typeof events.$inferSelect, (typeof editableFields)[number]>>;

export async function updateEventDraft(db: Db, eventId: string, patch: DraftPatch, actorId: string, correlationId: string) {
  try {
    return await inTransaction(db, async (tx) => {
      // Lock the row so the draft check and audit snapshot use the state being updated.
      const [before] = await tx.select({
        id: events.id,
        title: events.title,
        slug: events.slug,
        type: events.type,
        description: events.description,
        program: events.program,
        learningOutcomes: events.learningOutcomes,
        bannerUrl: events.bannerUrl,
        reminderOffsetsHours: events.reminderOffsetsHours,
        status: events.status,
        certificateRule: events.certificateRule,
        minAttendancePercent: events.minAttendancePercent,
      }).from(events).where(eq(events.id, eventId)).for("update");

      if (!before) throw new NotFoundError("Event not found.");
      if (before.status !== "draft") throw new ConflictError("Only draft events can be edited here.");

      const after = { ...before, ...patch };
      if (!allowsAttendanceThreshold(after.certificateRule, patch.minAttendancePercent)) {
        throw new AppError(400, "invalid_event", attendanceThresholdError);
      }
      const changedFields = editableFields.filter((field) => !isDeepStrictEqual(before[field], after[field]));
      if (changedFields.length) {
        await tx.update(events).set(patch).where(eq(events.id, eventId));
        await recordAudit(tx, {
          actorId,
          action: "event.updated",
          entityType: "event",
          entityId: eventId,
          before: {
            slug: before.slug, type: before.type, status: before.status,
            certificateRule: before.certificateRule, minAttendancePercent: before.minAttendancePercent,
          },
          after: {
            slug: after.slug, type: after.type, status: after.status,
            certificateRule: after.certificateRule, minAttendancePercent: after.minAttendancePercent, changedFields,
          },
          correlationId,
        });
      }

      return {
        id: after.id, slug: after.slug, type: after.type, status: after.status,
        certificateRule: after.certificateRule, minAttendancePercent: after.minAttendancePercent,
      };
    });
  } catch (error) {
    const cause = error instanceof Error ? error.cause : undefined;
    if (cause && typeof cause === "object" && "code" in cause && cause.code === "23505" &&
        "constraint" in cause && cause.constraint === "events_slug_unique") {
      throw new ConflictError("This slug is already taken. Choose a different slug.");
    }
    throw error;
  }
}

type SessionReadiness = Pick<typeof sessions.$inferSelect, "timeZone" | "endsAt" | "venueName" | "venueAddress" | "venueMapUrl">;

function canPublishWithSession(session: SessionReadiness, eventType: typeof events.$inferSelect.type) {
  if (!Number.isFinite(session.endsAt.valueOf()) || /^[+-]/.test(session.timeZone)) return false;
  if (eventType === "in_person") {
    const map = session.venueMapUrl ? URL.parse(session.venueMapUrl) : null;
    const hasMapLink = map?.protocol === "https:" || map?.protocol === "http:";
    if (!session.venueName?.trim() || (!session.venueAddress?.trim() && !hasMapLink)) return false;
  }
  try {
    new Intl.DateTimeFormat("en", { timeZone: session.timeZone });
    return true;
  } catch {
    return false;
  }
}

async function lockEventForStatus(tx: Tx, eventId: string) {
  const [event] = await tx.select({
    id: events.id,
    slug: events.slug,
    type: events.type,
    status: events.status,
    publishedAt: events.publishedAt,
  }).from(events).where(eq(events.id, eventId)).for("update");
  if (!event) throw new NotFoundError("Event not found.");
  return event;
}

export async function publishEventDraft(db: Db, eventId: string, actorId: string, correlationId: string) {
  return inTransaction(db, async (tx) => {
    const event = await lockEventForStatus(tx, eventId);
    if (event.status === "published") return event;
    if (event.status !== "draft") throw new ConflictError("Only draft events can be published.");

    const now = new Date();
    // Keep the sessions stable until the event status and audit entry have committed.
    const candidates = await tx.select({
      timeZone: sessions.timeZone,
      endsAt: sessions.endsAt,
      venueName: sessions.venueName,
      venueAddress: sessions.venueAddress,
      venueMapUrl: sessions.venueMapUrl,
    }).from(sessions).where(and(
      eq(sessions.eventId, eventId),
      inArray(sessions.status, ["draft", "published"]),
      gt(sessions.startsAt, now),
    )).for("share");

    if (!candidates.some((session) => canPublishWithSession(session, event.type))) {
      const venueHint = event.type === "in_person" ? " An in-person session needs a venue and an address or map link." : "";
      throw new ConflictError(`Add at least one valid upcoming session before publishing.${venueHint}`);
    }

    await tx.update(events).set({ status: "published", publishedAt: now }).where(eq(events.id, eventId));
    await recordAudit(tx, {
      actorId,
      action: "event.published",
      entityType: "event",
      entityId: eventId,
      before: { status: event.status },
      after: { status: "published" },
      correlationId,
    });
    return { ...event, status: "published" as const, publishedAt: now };
  });
}

export async function closePublishedEvent(db: Db, eventId: string, actorId: string, correlationId: string) {
  return inTransaction(db, async (tx) => {
    const event = await lockEventForStatus(tx, eventId);
    if (event.status === "closed") return event;
    if (event.status !== "published") throw new ConflictError("Only published events can be closed.");

    await tx.update(events).set({ status: "closed" }).where(eq(events.id, eventId));
    await recordAudit(tx, {
      actorId,
      action: "event.closed",
      entityType: "event",
      entityId: eventId,
      before: { status: "published" },
      after: { status: "closed" },
      correlationId,
    });
    return { ...event, status: "closed" as const };
  });
}
