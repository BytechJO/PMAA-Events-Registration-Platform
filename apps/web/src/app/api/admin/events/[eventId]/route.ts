import { createAdminEventGet, createDraftEventPatch } from "@/server/admin-events";

export const GET = createAdminEventGet();
export const PATCH = createDraftEventPatch();
