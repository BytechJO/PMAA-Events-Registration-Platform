import { ForbiddenError, UnauthorizedError } from "@pmaa/core";
import { CalendarDays, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminBody, AdminTopBar } from "@/components/admin/AdminTopBar";
import { AdminContentSkeleton, AdminErrorView, AdminForbiddenView, EmptyState } from "@/components/admin/states";
import { buttonVariants } from "@/components/ui/button";
import { listAdminEvents } from "@/server/admin-events";
import { getAdminSession } from "@/server/session";
import { CloseEventButton } from "./close-event-button";

export const metadata: Metadata = { title: "Events" };

async function NewEventAction() {
  const session = await getAdminSession();
  if (!session?.grants.some(({ role }) => role === "super_admin")) return null;

  return (
    <Link href="/admin/events/new" className={buttonVariants({ size: "lg" })}>
      <Plus aria-hidden="true" />
      New event
    </Link>
  );
}

function EventTable({ events }: { events: Awaited<ReturnType<typeof listAdminEvents>> }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table aria-labelledby="events-list-title" className="w-full text-left text-sm">
        <thead className="border-b border-border bg-muted/50">
          <tr>
            <th scope="col" className="px-3 py-3 sm:px-4">Event</th>
            <th scope="col" className="px-3 py-3 sm:px-4">Type</th>
            <th scope="col" className="px-3 py-3 sm:px-4">Status</th>
            <th scope="col" className="px-3 py-3 sm:px-4">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {events.map(({ id, title, slug, type, status }) => (
            <tr key={id}>
              <th scope="row" className="px-3 py-3 font-medium sm:px-4">
                {status === "draft" ? (
                  <Link href={`/admin/events/${id}`} prefetch={false} className="rounded-sm text-primary underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring [overflow-wrap:anywhere]">
                    {title}
                  </Link>
                ) : (
                  <span className="block [overflow-wrap:anywhere]">{title}</span>
                )}
                <span className="block text-xs font-normal text-muted-foreground [overflow-wrap:anywhere]">{slug}</span>
              </th>
              <td className="px-3 py-3 sm:px-4">{type === "online" ? "Online webinar" : "In-person event"}</td>
              <td className="px-3 py-3 sm:px-4">
                <span className="inline-block rounded-full bg-muted px-2 py-1 text-xs font-medium">
                  {status.charAt(0).toUpperCase() + status.slice(1)}
                </span>
              </td>
              <td className="px-3 py-3 sm:px-4">
                {status === "published" && <CloseEventButton eventId={id} title={title} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function EventsContent() {
  const session = await getAdminSession();
  let events;
  try {
    events = await listAdminEvents(session);
  } catch (error) {
    if (error instanceof ForbiddenError || error instanceof UnauthorizedError) return <AdminForbiddenView />;
  }

  let content;
  if (!events) {
    content = <AdminErrorView />;
  } else if (!events.length) {
    content = (
      <EmptyState
        icon={CalendarDays}
        title="No events yet"
        description="Select New event to create your first draft."
      />
    );
  } else {
    content = <EventTable events={events} />;
  }

  return (
    <section className="space-y-4">
      <h1 id="events-list-title" className="text-2xl font-semibold tracking-tight">Events list</h1>
      {content}
    </section>
  );
}

export default function EventsPage() {
  return (
    <>
      <AdminTopBar
        crumbs={[{ label: "Events" }]}
        actions={
          <Suspense>
            <NewEventAction />
          </Suspense>
        }
      />
      <AdminBody>
        <Suspense fallback={<AdminContentSkeleton />}>
          <EventsContent />
        </Suspense>
      </AdminBody>
    </>
  );
}
