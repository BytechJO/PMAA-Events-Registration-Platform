import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminBody, AdminTopBar } from "@/components/admin/AdminTopBar";
import { AdminContentSkeleton, AdminForbiddenView } from "@/components/admin/states";
import { getPublicEventUrlPrefix } from "@/server/admin-events";
import { getAdminSession } from "@/server/session";
import { DraftEventForm } from "../draft-event-form";

export const metadata: Metadata = { title: "New event" };

async function NewEventContent() {
  const session = await getAdminSession();
  if (!session?.grants.some(({ role }) => role === "super_admin")) return <AdminForbiddenView />;

  return <DraftEventForm publicUrlPrefix={getPublicEventUrlPrefix()} />;
}

export default function NewEventPage() {
  return (
    <>
      <AdminTopBar crumbs={[{ label: "Events", href: "/admin/events" }, { label: "New event" }]} />
      <AdminBody>
        <Suspense fallback={<AdminContentSkeleton />}>
          <NewEventContent />
        </Suspense>
      </AdminBody>
    </>
  );
}
