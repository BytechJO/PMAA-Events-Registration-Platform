import { NextResponse, type NextRequest } from "next/server";
import { hasPublicEvent } from "@/server/public-events";

export async function proxy(request: NextRequest) {
  const slug = request.nextUrl.pathname.split("/")[2] ?? "";
  if (await hasPublicEvent(slug)) return NextResponse.next();

  // Return the 404 before the App Router can send a streaming 200 shell.
  return NextResponse.rewrite(new URL("/_not-found", request.url), {
    status: 404,
    headers: { "Cache-Control": "no-store" },
  });
}

export const config = { matcher: "/webinars/:slug" };
