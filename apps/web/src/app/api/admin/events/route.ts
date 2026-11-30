import { createAdminEventsGet, createDraftEventPost } from "@/server/admin-events";

export const GET = createAdminEventsGet();
export const POST = createDraftEventPost();
