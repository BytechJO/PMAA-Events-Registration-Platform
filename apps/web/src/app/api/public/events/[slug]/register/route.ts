import {
  AppError,
  NotFoundError,
  errorBody,
  registrationPreviewEnabled,
} from "@pmaa/core";
import { validateOnlineRegistration } from "@pmaa/core/online-registration";
import { getRegistrationPreviewEvent } from "@/server/public-events";

export async function POST(
  request: Request,
  context: RouteContext<"/api/public/events/[slug]/register">,
) {
  const correlationId = crypto.randomUUID();
  const headers = { "Cache-Control": "no-store" };

  try {
    const { slug } = await context.params;
    const event = registrationPreviewEnabled() ? await getRegistrationPreviewEvent(slug) : null;
    if (!event) throw new NotFoundError("Registration preview is unavailable.");

    const input: unknown = await request.json().catch(() => null);
    const result = validateOnlineRegistration(input);
    if (!result.success) {
      const { body, status } = errorBody(
        new AppError(
          400,
          "validation_failed",
          "Check your registration details.",
        ),
        correlationId,
      );
      return Response.json(
        { ...body, fieldErrors: result.fieldErrors },
        { status, headers },
      );
    }

    if (
      !event.sessions.some(
        (session) =>
          session.id === result.data.sessionId &&
          session.availability === "open",
      )
    ) {
      const message = "This session is no longer open for registration.";
      const { body, status } = errorBody(
        new AppError(409, "session_unavailable", message),
        correlationId,
      );
      return Response.json(
        { ...body, fieldErrors: { sessionId: message } },
        { status, headers },
      );
    }

    // T022 replaces this receipt with a registration and consent record saved in PostgreSQL.
    return Response.json(
      {
        preview: true,
        consent: {
          channel: "email",
          granted: result.data.emailConsent,
          consentTextVersion: result.data.consentVersion,
          recordedAt: new Date().toISOString(),
          source: "public_form",
        },
      },
      { headers },
    );
  } catch (error) {
    const { body, status } = errorBody(error, correlationId);
    return Response.json(body, { status, headers });
  }
}
