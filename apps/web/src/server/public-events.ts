import { publicEventFixtureEnabled } from "@pmaa/core";
import { eventSlugSchema } from "@pmaa/core/event-draft";
import { listPublicEventSessions, type EventStatus } from "@pmaa/db/runtime";
import { getDb } from "./db";
type Availability = "open" | "full" | "closed";

type Session = {
  id: string;
  status: "published" | "draft" | "cancelled";
  startsAt: string;
  endsAt: string;
  timeZone: string;
  registrationOpensAt: string | null;
  registrationClosesAt: string | null;
  seatsRemaining: number | null;
} & (
  | { type: "online" }
  | {
      type: "in_person";
      venueName: string;
      venueAddress: string;
      program: string;
    }
);

type Event = {
  slug: string;
  status: EventStatus;
  title: string;
  intro: string;
  program?: string | null;
  bannerUrl?: string | null;
  learningOutcomes: string[];
  certificateNote: string;
  liveQANote: string;
  recordingNote: string;
  sessions: Session[];
};

function availability(session: Session, now: number): Availability {
  if (
    (session.registrationOpensAt !== null && now < Date.parse(session.registrationOpensAt)) ||
    (session.registrationClosesAt !== null && now >= Date.parse(session.registrationClosesAt)) ||
    now >= Date.parse(session.startsAt)
  )
    return "closed";

  return session.seatsRemaining === null || session.seatsRemaining > 0 ? "open" : "full";
}

function isPublicStatus(status: EventStatus): status is "published" | "closed" {
  return status === "published" || status === "closed";
}

/** Allowlist of fields visible on the public page and API. */
export function toPublicEvent(event: Event, now: number) {
  if (!isPublicStatus(event.status)) return null;

  return {
    slug: event.slug,
    title: event.title,
    status: event.status,
    intro: event.intro,
    program: event.program ?? null,
    bannerUrl: event.bannerUrl ?? null,
    learningOutcomes: event.learningOutcomes,
    certificateNote: event.certificateNote,
    liveQANote: event.liveQANote,
    recordingNote: event.recordingNote,
    sessions: event.sessions
      .filter((session) => session.status === "published")
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
      .map((session) => ({
        id: session.id,
        startsAt: session.startsAt,
        endsAt: session.endsAt,
        timeZone: session.timeZone,
        availability: event.status === "closed" ? "closed" as const : availability(session, now),
        ...(session.type === "in_person"
          ? {
              type: session.type,
              venueName: session.venueName,
              venueAddress: session.venueAddress,
              program: session.program,
            }
          : { type: session.type }),
      })),
  };
}

export type PublicEvent = NonNullable<ReturnType<typeof toPublicEvent>>;

const demoSlug = "creating-engaging-digital-content";
const day = 24 * 60 * 60 * 1000;

/** Optional local fixture for the existing registration preview. */
function getPublicEventFixture(slug: string, now: number) {
  if (!publicEventFixtureEnabled()) return null;
  if (slug !== demoSlug && slug !== "draft-webinar") return null;

  const date = (days: number, hour = 0) =>
    new Date(
      Math.floor(now / day) * day + days * day + hour * 3600000,
    ).toISOString();

  const sessions: Session[] = (
    [
      { id: "demo-open", days: 7, seats: 12, closes: 6, status: "published" },
      { id: "demo-full", days: 13, seats: 0, closes: 12, status: "published" },
      {
        id: "demo-closed",
        days: 17,
        seats: 12,
        closes: -1,
        status: "published",
      },
      { id: "demo-draft", days: 21, seats: 12, closes: 20, status: "draft" },
    ] as const
  ).map(({ id, days, seats, closes, status }) => ({
    id,
    type: "online" as const,
    status,
    startsAt: date(days, 12),
    endsAt: date(days, 13),
    timeZone: "Asia/Amman",
    registrationOpensAt: date(-7),
    registrationClosesAt: date(closes),
    seatsRemaining: seats,
  }));

  sessions.push({
    id: "demo-workshop",
    type: "in_person",
    status: "published",
    startsAt: date(10, 7),
    endsAt: date(10, 10),
    timeZone: "Asia/Amman",
    registrationOpensAt: date(-7),
    registrationClosesAt: date(9),
    seatsRemaining: 8,
    venueName: "GROW Training Room",
    venueAddress: "Amman, Jordan",
    program: "GROW LMS for Teachers",
  });

  return toPublicEvent(
    {
      slug,
      status: slug === demoSlug ? "published" : "draft",
      title: "Creating Engaging Digital Content on the GROW LMS",
      intro:
        "Join our live webinars designed to support,empower, and inspire teachers every day.",
      learningOutcomes: [
        "Explore the Teacher Dashboard and its key features.",
        "Learn how to use class codes, chats, and news updates.",
        "Customize the course dashboard.",
        "Create interactive learning activities and games.",
      ],
      certificateNote:
        "All participants will receive a Certificate of Attendance.",
      liveQANote: "Ask questions during the live session.",
      recordingNote:
        "Registered teachers receive the recording after the session.",
      sessions,
    },
    now,
  );
}

function publicDb() {
  // A local fixture remains available for preview setups without PostgreSQL.
  return process.env.DATABASE_URL || !publicEventFixtureEnabled() ? getDb() : null;
}

function readSavedEventStatus(slug: string) {
  return publicDb()?.query.events.findFirst({
    columns: { status: true },
    where: (event, { eq }) => eq(event.slug, slug),
  });
}

export async function hasPublicEvent(slug: string): Promise<boolean> {
  if (!eventSlugSchema.safeParse(slug).success) return false;
  const saved = await readSavedEventStatus(slug);
  return saved ? isPublicStatus(saved.status) : getPublicEventFixture(slug, Date.now()) !== null;
}

export async function getRegistrationPreviewEvent(slug: string, now = Date.now()) {
  const fixture = getPublicEventFixture(slug, now);
  return fixture && !(await readSavedEventStatus(slug)) ? fixture : null;
}

function validSession(session: { startsAt: Date; endsAt: Date; timeZone: string }) {
  if (!Number.isFinite(session.startsAt.valueOf()) || !Number.isFinite(session.endsAt.valueOf())) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: session.timeZone });
    return true;
  } catch {
    return false;
  }
}

function publicBannerUrl(value: string | null) {
  const url = value ? URL.parse(value) : null;
  return url && (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password
    ? url.href
    : null;
}

export async function loadPublicEvent(slug: string, now = Date.now(), connect = publicDb) {
  if (!eventSlugSchema.safeParse(slug).success) return null;
  const db = connect();
  if (db) {
    const row = await db.query.events.findFirst({
      columns: {
        id: true, status: true, slug: true, title: true, description: true,
        program: true, bannerUrl: true, learningOutcomes: true,
      },
      where: (event, { eq }) => eq(event.slug, slug),
    });
    if (row) {
      if (!isPublicStatus(row.status)) return null;
      const sessions = await listPublicEventSessions(db, row.id);
      const event = toPublicEvent({
        slug: row.slug,
        status: row.status,
        title: row.title,
        intro: row.description,
        program: row.program,
        bannerUrl: publicBannerUrl(row.bannerUrl),
        learningOutcomes: row.learningOutcomes,
        certificateNote: "Certificates are issued according to the event’s eligibility policy.",
        liveQANote: "",
        recordingNote: "",
        sessions: sessions.filter(validSession).map((session) => ({
          id: session.id,
          // The existing database read model only supplies webinar session fields.
          type: "online",
          status: "published",
          startsAt: session.startsAt.toISOString(),
          endsAt: session.endsAt.toISOString(),
          timeZone: session.timeZone,
          registrationOpensAt: session.registrationOpensAt && Number.isFinite(session.registrationOpensAt.valueOf())
            ? session.registrationOpensAt.toISOString() : null,
          registrationClosesAt: session.registrationClosesAt && Number.isFinite(session.registrationClosesAt.valueOf())
            ? session.registrationClosesAt.toISOString() : null,
          seatsRemaining: session.capacity === null ? null : Math.max(0, session.capacity - session.occupied),
        })),
      }, now);
      return event ? { event, preview: false } : null;
    }
  }

  const event = getPublicEventFixture(slug, now);
  return event ? { event, preview: true } : null;
}
