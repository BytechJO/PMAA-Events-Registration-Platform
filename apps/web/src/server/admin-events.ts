import { AppError, ConflictError, loadEnv, NotFoundError, requireRole, type AdminSession } from "@pmaa/core";
import { eventDraftPatchSchema, eventDraftSchema } from "@pmaa/core/event-draft";
import { closePublishedEvent, events, eventStatuses, eventTypes, inTransaction, publishEventDraft, recordAudit, updateEventDraft, type Db } from "@pmaa/db/runtime";
import { getDb } from "./db";
import { adminRoute } from "./route";

export function getPublicEventUrlPrefix() {
  return new URL("/webinars/", loadEnv().APP_BASE_URL).href;
}

type EventListQuery = ReturnType<typeof readEventListQuery>;

export async function listAdminEvents(session: AdminSession | null, connect: () => Db = getDb, query?: EventListQuery) {
  requireRole(session, ["super_admin"]);
  const pattern = query?.search ? `%${query.search.replace(/[\\%_]/g, "\\$&")}%` : undefined;
  return connect().query.events.findMany({
    columns: { id: true, title: true, slug: true, type: true, status: true },
    where: query && ((event, { and, eq, ilike, or }) => and(
      pattern ? or(ilike(event.title, pattern), ilike(event.slug, pattern)) : undefined,
      query.type ? eq(event.type, query.type) : undefined,
      query.status ? eq(event.status, query.status) : undefined,
      query.program ? eq(event.program, query.program) : undefined,
    )),
    orderBy: ({ createdAt, id }, { desc }) => [desc(createdAt), desc(id)],
    limit: query ? query.pageSize + 1 : undefined,
    offset: query?.offset,
  });
}

function readPageParam(params: URLSearchParams, key: string, defaultValue: number) {
  const raw = params.get(key);
  if (raw === null) return defaultValue;

  const value = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < 1) {
    throw new AppError(400, "invalid_event_query", `${key} must be a positive integer.`);
  }
  return value;
}

function readEventListQuery(params: URLSearchParams) {
  const page = readPageParam(params, "page", 1);
  const pageSize = readPageParam(params, "pageSize", 25);
  if (pageSize > 100) throw new AppError(400, "invalid_event_query", "pageSize cannot exceed 100.");
  const offset = (page - 1) * pageSize;
  if (!Number.isSafeInteger(offset)) throw new AppError(400, "invalid_event_query", "Page number is too large.");

  const statusParam = params.get("status");
  const status = eventStatuses.find((value) => value === statusParam);
  if (statusParam !== null && !status) throw new AppError(400, "invalid_event_query", "Select a valid event status.");
  const typeParam = params.get("type");
  const type = eventTypes.find((value) => value === typeParam);
  if (typeParam !== null && !type) throw new AppError(400, "invalid_event_query", "Select a valid event type.");

  return { page, pageSize, offset, status, type, search: params.get("q")?.trim(), program: params.get("program")?.trim() };
}

const eventIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requireEventId(eventId: string) {
  if (!eventIdPattern.test(eventId)) throw new NotFoundError("Event not found.");
  return eventId;
}

async function getAdminEvent(session: AdminSession | null, eventId: string, connect: () => Db) {
  requireRole(session, ["super_admin"]);
  const id = requireEventId(eventId);
  const event = await connect().query.events.findFirst({
    columns: {
      id: true, title: true, slug: true, type: true, description: true, status: true,
      program: true, learningOutcomes: true, bannerUrl: true, reminderOffsetsHours: true,
      certificateRule: true, minAttendancePercent: true,
      createdAt: true, updatedAt: true, publishedAt: true,
    },
    where: (event, { eq }) => eq(event.id, id),
  });
  if (!event) throw new NotFoundError("Event not found.");
  return event;
}

export async function getAdminEventDraft(session: AdminSession | null, eventId: string, connect: () => Db = getDb) {
  const event = await getAdminEvent(session, eventId, connect);
  if (event.status !== "draft") throw new ConflictError("Only draft events can be edited here.");
  return event;
}

export function createAdminEventsGet(
  connect: () => Db = getDb,
  loadSession?: (req: Request) => Promise<AdminSession | null>,
) {
  return adminRoute(["super_admin"], async (req, { session, correlationId }) => {
    const query = readEventListQuery(new URL(req.url).searchParams);
    const rows = await listAdminEvents(session, connect, query);
    return Response.json({
      events: rows.slice(0, query.pageSize),
      pagination: { page: query.page, pageSize: query.pageSize, hasNextPage: rows.length > query.pageSize },
      correlationId,
    }, { headers: { "x-correlation-id": correlationId, "cache-control": "private, no-store" } });
  }, loadSession);
}

export function createAdminEventGet(
  connect: () => Db = getDb,
  loadSession?: (req: Request) => Promise<AdminSession | null>,
) {
  return adminRoute<RouteContext<"/api/admin/events/[eventId]">>(["super_admin"], async (_req, ctx) => {
    const { eventId } = await ctx.params;
    const event = await getAdminEvent(ctx.session, eventId, connect);
    return Response.json({ event, correlationId: ctx.correlationId }, {
      headers: { "x-correlation-id": ctx.correlationId, "cache-control": "private, no-store" },
    });
  }, loadSession);
}

function requireJson(req: Request) {
  const contentType = req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (contentType !== "application/json") {
    throw new AppError(415, "unsupported_media_type", "Send the event details as JSON.");
  }
}

async function readEventJson(req: Request): Promise<unknown> {
  requireJson(req);
  return req.json().catch(() => undefined);
}

function invalidEventInput(issue?: { path: readonly PropertyKey[]; message: string }) {
  return new AppError(400, "invalid_event", issue?.path.length ? issue.message : "Enter valid event details.");
}

export function createDraftEventPost(
  connect: () => Db = getDb,
  loadSession?: (req: Request) => Promise<AdminSession | null>,
) {
  return adminRoute(["super_admin"], async (req, { session, correlationId }) => {
    const input = eventDraftSchema.safeParse(await readEventJson(req));
    if (!input.success) throw invalidEventInput(input.error.issues[0]);

    const event = await inTransaction(connect(), async (tx) => {
      const [draft] = await tx
        .insert(events)
        .values({ ...input.data, status: "draft" })
        .onConflictDoNothing({ target: events.slug })
        .returning({
          id: events.id, slug: events.slug, status: events.status, type: events.type,
          certificateRule: events.certificateRule, minAttendancePercent: events.minAttendancePercent,
        });

      if (!draft) throw new ConflictError("This slug is already taken. Choose a different slug.");

      await recordAudit(tx, {
        actorId: session.userId,
        action: "event.created",
        entityType: "event",
        entityId: draft.id,
        after: {
          slug: draft.slug, status: draft.status, type: draft.type,
          certificateRule: draft.certificateRule, minAttendancePercent: draft.minAttendancePercent,
        },
        correlationId,
      });
      return draft;
    });

    return Response.json({ event, correlationId }, { status: 201, headers: { "x-correlation-id": correlationId } });
  }, loadSession);
}

export function createDraftEventPatch(
  connect: () => Db = getDb,
  loadSession?: (req: Request) => Promise<AdminSession | null>,
) {
  return adminRoute<RouteContext<"/api/admin/events/[eventId]">>(["super_admin"], async (req, ctx) => {
    const { eventId } = await ctx.params;
    const id = requireEventId(eventId);
    const input = eventDraftPatchSchema.safeParse(await readEventJson(req));
    if (!input.success) throw invalidEventInput(input.error.issues[0]);

    const event = await updateEventDraft(connect(), id, input.data, ctx.session.userId, ctx.correlationId);
    return Response.json({ event, correlationId: ctx.correlationId }, {
      headers: { "x-correlation-id": ctx.correlationId },
    });
  }, loadSession);
}

function createEventStatusPost(
  changeStatus: typeof publishEventDraft | typeof closePublishedEvent,
  connect: () => Db,
  loadSession?: (req: Request) => Promise<AdminSession | null>,
) {
  return adminRoute<{ params: Promise<{ eventId: string }> }>(["super_admin"], async (req, ctx) => {
    const { eventId } = await ctx.params;
    const id = requireEventId(eventId);
    requireJson(req);

    const event = await changeStatus(connect(), id, ctx.session.userId, ctx.correlationId);
    return Response.json({ event, correlationId: ctx.correlationId }, {
      headers: { "x-correlation-id": ctx.correlationId },
    });
  }, loadSession);
}

export function createDraftEventPublish(
  connect: () => Db = getDb,
  loadSession?: (req: Request) => Promise<AdminSession | null>,
) {
  return createEventStatusPost(publishEventDraft, connect, loadSession);
}

export function createEventClose(
  connect: () => Db = getDb,
  loadSession?: (req: Request) => Promise<AdminSession | null>,
) {
  return createEventStatusPost(closePublishedEvent, connect, loadSession);
}
