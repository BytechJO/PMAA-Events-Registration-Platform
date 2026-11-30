import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError } from "@pmaa/core";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminBody, AdminTopBar } from "@/components/admin/AdminTopBar";
import { AdminContentSkeleton, AdminErrorView, AdminForbiddenView } from "@/components/admin/states";
import { getAdminEventDraft, getPublicEventUrlPrefix } from "@/server/admin-events";
import { getAdminSession } from "@/server/session";
import { DraftEventForm } from "../draft-event-form";

export const metadata: Metadata = { title: "Edit draft" };

async function EditEventContent({ params }: Pick<PageProps<"/admin/events/[eventId]">, "params">) {
  const { eventId } = await params;
  const session = await getAdminSession();
  let draft;
  try {
    draft = await getAdminEventDraft(session, eventId);
  } catch (error) {
    if (error instanceof ForbiddenError || error instanceof UnauthorizedError) return <AdminForbiddenView />;
    if (error instanceof NotFoundError) notFound();
    if (error instanceof ConflictError) return <p>Only draft events can be edited here.</p>;
    return <AdminErrorView />;
  }

  return <DraftEventForm key={draft.id} draft={draft} publicUrlPrefix={getPublicEventUrlPrefix()} />;
}

export default function EditEventPage({ params }: PageProps<"/admin/events/[eventId]">) {
  return (
    <>
      <AdminTopBar crumbs={[{ label: "Events", href: "/admin/events" }, { label: "Edit draft" }]} />
      <AdminBody>
        <Suspense fallback={<AdminContentSkeleton />}>
          <EditEventContent params={params} />
        </Suspense>
      </AdminBody>
    </>
  );
}
