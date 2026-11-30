import "flag-icons/css/flag-icons.min.css";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { registrationPreviewEnabled } from "@pmaa/core";
import { getRegistrationCountries } from "@pmaa/core/online-registration";
import { Suspense } from "react";
import { loadPublicEvent } from "@/server/public-events";
import { RegistrationForm } from "./registration-form";

export const metadata: Metadata = {
  title: "Register Now | Grow",
  robots: { index: false, follow: false },
};

type Props = PageProps<"/webinars/[slug]/register">;

async function Registration({ params, searchParams }: Props) {
  await connection();
  const { slug } = await params;
  const result = await loadPublicEvent(slug);
  if (!result) notFound();
  const { event, preview } = result;

  const { session: selected } = await searchParams;
  const sessions = event.sessions
    .filter(({ availability }) => availability === "open")
    .map(({ id, startsAt, timeZone }) => ({
      id,
      label:
        new Intl.DateTimeFormat("en-US", {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone,
        }).format(new Date(startsAt)) +
        " (" +
        timeZone +
        ")",
    }));
  const eventHref = "/webinars/" + encodeURIComponent(slug);

  return (
    <>
      <header className="mx-auto w-full px-5 pt-4 sm:px-10 sm:pt-8">
        <Link
          href={eventHref}
          aria-label="Grow webinar details"
          className="inline-block rounded text-3xl font-extrabold leading-none tracking-tighter text-brand"
        >
          Gr<span className="text-[#0087b0]">o</span>w
        </Link>
      </header>
      <main className="mx-auto w-full max-w-md pb-12 sm:px-4 lg:max-w-5xl lg:px-8 lg:pt-8">
        <div className="px-5 pb-6 pt-8 text-center sm:px-0 sm:pb-5 sm:pt-0 sm:text-left lg:pb-7">
          <h1 className="text-2xl font-bold tracking-tight lg:text-4xl">
            Register Now
          </h1>
          <p className="mt-2 text-sm text-muted-foreground lg:max-w-2xl lg:text-base">
            {event.intro}
          </p>
        </div>
        {sessions.length && preview && registrationPreviewEnabled() ? (
          <RegistrationForm
            endpoint={
              "/api/public/events/" + encodeURIComponent(slug) + "/register"
            }
            sessions={sessions}
            countries={getRegistrationCountries()}
            selectedSession={sessions.find(({ id }) => id === selected)?.id}
          />
        ) : (
          <div className="px-5 sm:px-0">
            <p>
              {event.status === "closed"
                ? "Registration closed."
                : sessions.length
                  ? "Registration is currently unavailable."
                  : "No webinar sessions are open for registration."}
            </p>
            <Link
              href={eventHref}
              className="mt-3 inline-block text-brand underline"
            >
              Back to webinar
            </Link>
          </div>
        )}
      </main>
    </>
  );
}

export default function RegistrationPage(props: Props) {
  return (
    <Suspense fallback={null}>
      <Registration {...props} />
    </Suspense>
  );
}
