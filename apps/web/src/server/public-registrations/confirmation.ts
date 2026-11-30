import { publicSampleDataEnabled, registrationPreviewEnabled } from "@pmaa/core";
import { getRegistrationPreviewEvent } from "@/server/public-events";
import { formatSessionWhen, formatTimeRange, formatZone } from "./format";
import type { CalendarEvent } from "./ics";
import { sampleConfirmations } from "./samples";

/*
 * What the "You're registered" page and the calendar file need about one registration, found by the
 * secure token from the registration response (spec §13: /api/public/registrations/{secureToken}).
 * The registration API (T022) supplies the real lookup by token hash; until then only sample
 * and preview registrations exist only on a developer machine.
 */

/** Online registration states (spec §11.2). */
export type OnlineRegistrationStatus = "submitted" | "confirmed" | "waitlisted" | "cancelled";

export interface RegistrationConfirmation {
  registrationId: string;
  status: OnlineRegistrationStatus;
  preview?: true;
  /** The teacher's own address, shown only to the holder of the secure token. */
  email: string;
  event: { slug: string; title: string };
  session: { startsAt: Date; endsAt: Date; timeZone: string };
  /** Reminder emails before the start, in minutes (a setting, T071; today 24 h and 1 h). */
  reminderOffsetsMinutes: number[];
  recordingPromised: boolean;
  certificateOffered: boolean;
}

export interface ConfirmationSource {
  findByToken(token: string): Promise<RegistrationConfirmation | null>;
}

/** Secure tokens are URL-safe random strings. Anything else is refused before a lookup. */
export function isWellFormedToken(token: unknown): token is string {
  return typeof token === "string" && /^[A-Za-z0-9_-]{16,128}$/.test(token);
}

export const sampleSource: ConfirmationSource = {
  async findByToken(token) {
    return sampleConfirmations[token] ?? null;
  },
};

/** Finds nothing: the state on staging and production until T022 lands. */
export const emptySource: ConfirmationSource = {
  async findByToken() {
    return null;
  },
};

const previewPrefix = "preview-";

/** Local preview tokens carry public fixture identifiers and the fixture clock at submission. */
export function previewConfirmationToken(slug: string, sessionId: string, fixtureTime: number): string {
  return previewPrefix + Buffer.from(JSON.stringify([slug, sessionId, fixtureTime])).toString("base64url");
}

const previewSource: ConfirmationSource = {
  async findByToken(token) {
    let keys: unknown;
    try {
      keys = JSON.parse(Buffer.from(token.slice(previewPrefix.length), "base64url").toString("utf8"));
    } catch {
      return null;
    }
    if (!Array.isArray(keys) || keys.length !== 3) return null;
    const [slug, sessionId, fixtureTime] = keys;
    if (typeof slug !== "string" || typeof sessionId !== "string" || typeof fixtureTime !== "number") return null;
    if (!Number.isSafeInteger(fixtureTime) || fixtureTime < 0 || fixtureTime > Date.UTC(2100, 0, 1)) return null;
    if (previewConfirmationToken(slug, sessionId, fixtureTime) !== token) return null;

    const event = await getRegistrationPreviewEvent(slug, fixtureTime);
    const session = event?.sessions.find(
      ({ id, type, availability }) => id === sessionId && type === "online" && availability === "open",
    );
    if (!event || !session) return null;

    return {
      registrationId: token,
      status: "submitted",
      preview: true,
      email: "preview@example.invalid",
      event: { slug: event.slug, title: event.title },
      session: { startsAt: new Date(session.startsAt), endsAt: new Date(session.endsAt), timeZone: session.timeZone },
      reminderOffsetsMinutes: [24 * 60, 60],
      recordingPromised: Boolean(event.recordingNote),
      certificateOffered: Boolean(event.certificateNote),
    };
  },
};

export function getConfirmationSource(token?: unknown): ConfirmationSource {
  if (typeof token === "string" && token.startsWith(previewPrefix)) {
    return registrationPreviewEnabled() ? previewSource : emptySource;
  }
  return publicSampleDataEnabled() ? sampleSource : emptySource;
}

/** The registration for this token, or null when the token is malformed, unknown or for another event. */
export async function findConfirmation(
  token: unknown,
  slug?: string,
  source: ConfirmationSource = getConfirmationSource(token),
): Promise<RegistrationConfirmation | null> {
  if (!isWellFormedToken(token)) return null;
  const found = await source.findByToken(token);
  if (!found || (slug !== undefined && found.event.slug !== slug)) return null;
  return found;
}

/** Only a confirmed (or just submitted) place goes into a calendar; waitlisted and cancelled do not. */
export function canAddToCalendar(c: RegistrationConfirmation): boolean {
  return c.status === "confirmed" || c.status === "submitted";
}

/** The site's public address, for absolute links in calendar entries. */
export function publicBaseUrl(source: Record<string, string | undefined> = process.env): string {
  try {
    return new URL(source.APP_BASE_URL ?? "").origin;
  } catch {
    return "http://localhost:3000";
  }
}

export function eventPagePath(slug: string): string {
  return `/webinars/${encodeURIComponent(slug)}`;
}

export function calendarFilePath(token: string): string {
  return `/api/public/registrations/${encodeURIComponent(token)}/calendar.ics`;
}

/** One calendar entry, shared by the .ics file and the Google and Outlook links. */
export function calendarEventFor(c: RegistrationConfirmation, baseUrl: string): CalendarEvent {
  const { startsAt, endsAt, timeZone } = c.session;
  const url = `${baseUrl}${eventPagePath(c.event.slug)}`;
  return {
    uid: `${c.registrationId}@pmaa-events`,
    title: c.event.title,
    description: c.preview ? "Demo preview only. No registration or join link was issued." : [
      `Live webinar on Microsoft Teams, ${formatTimeRange(startsAt, endsAt, timeZone)} (${formatZone(startsAt, timeZone)}).`,
      "Your personal join link is in the confirmation email from PMAA Education Group.",
    ].join("\n"),
    location: c.preview ? "Microsoft Teams (preview)" : "Microsoft Teams (join link in your confirmation email)",
    url,
    startsAt,
    endsAt,
  };
}

/** "Sunday 14 March 2027, 3:00 – 4:00 PM (Amman, UTC+3)" */
export function sessionWhen(c: RegistrationConfirmation): string {
  return formatSessionWhen(c.session.startsAt, c.session.endsAt, c.session.timeZone);
}
