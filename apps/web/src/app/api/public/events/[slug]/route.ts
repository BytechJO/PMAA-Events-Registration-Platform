import { loadPublicEvent } from "@/server/public-events";

export async function GET(_request: Request, { params }: RouteContext<"/api/public/events/[slug]">) {
  const { slug } = await params;
  const result = await loadPublicEvent(slug);
  const headers = { "Cache-Control": "no-store" };

  return result
    ? Response.json(result.event, { headers })
    : Response.json({ error: "not_found" }, { status: 404, headers });
}
