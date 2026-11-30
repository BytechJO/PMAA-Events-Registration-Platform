"use client";

import {
  defaultMinAttendancePercent, defaultReminderOffsetsHours, eventDraftSchema, eventSlugFromTitle, eventSlugSchema, type EventDraft,
} from "@pmaa/core/event-draft";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button, buttonVariants } from "@/components/ui/button";

const fieldClass = "block w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

async function mutationError(response: Response, fallback: string) {
  const failure: { message?: string; correlationId?: string } | null = await response.json().catch(() => null);
  const message = failure?.message ?? fallback;
  return failure?.correlationId ? `${message} Reference: ${failure.correlationId}` : message;
}

export function DraftEventForm({ draft, publicUrlPrefix }: { draft?: EventDraft & { id: string }; publicUrlPrefix: string }) {
  const [title, setTitle] = useState(draft?.title ?? "");
  const [customSlug, setCustomSlug] = useState(draft?.slug);
  const [certificateRule, setCertificateRule] = useState<string>(draft?.certificateRule ?? "attended");
  const [minAttendancePercent, setMinAttendancePercent] = useState(draft?.minAttendancePercent ?? defaultMinAttendancePercent);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState(false);
  const slug = customSlug ?? eventSlugFromTitle(title);
  const publicSlug = eventSlugSchema.safeParse(slug);
  const createComplete = !draft && saved;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || publishing || createComplete) return;

    const fields = new FormData(event.currentTarget);
    const reminderHours = String(fields.get("reminderOffsetsHours") ?? "").trim();
    const input = eventDraftSchema.safeParse({
      ...Object.fromEntries(fields),
      program: String(fields.get("program") ?? "").trim() || null,
      learningOutcomes: String(fields.get("learningOutcomes") ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
      bannerUrl: String(fields.get("bannerUrl") ?? "").trim() || null,
      reminderOffsetsHours: reminderHours ? reminderHours.split(",").map((hour) => Number(hour.trim())) : [],
      minAttendancePercent: certificateRule === "attended" ? minAttendancePercent : undefined,
    });
    if (!input.success) {
      setError(input.error.issues[0]?.message ?? "Enter valid event details.");
      return;
    }

    setError("");
    setSaved(false);
    setSaving(true);
    try {
      const response = await fetch(draft ? `/api/admin/events/${draft.id}` : "/api/admin/events", {
        method: draft ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input.data),
      });
      if (!response.ok) {
        setError(await mutationError(response, "The draft could not be saved. Try again."));
        return;
      }
      setDirty(false);
      setSaved(true);
    } catch {
      setError("The server could not be reached. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function publish() {
    if (!draft || dirty || saving || publishing || published) return;

    setError("");
    setSaved(false);
    setPublishing(true);
    try {
      const response = await fetch(`/api/admin/events/${draft.id}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) {
        setError(await mutationError(response, "The event could not be published. Try again."));
        return;
      }
      setPublished(true);
    } catch {
      setError("The server could not be reached. Try again.");
    } finally {
      setPublishing(false);
    }
  }

  if (published) {
    return (
      <section className="mx-auto max-w-2xl space-y-5">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p role="status">Event published.</p>
        <Link href="/admin/events" prefetch={false} className={buttonVariants({ variant: "outline", size: "lg" })}>Back to events</Link>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-2xl space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">{draft ? "Edit draft" : "New event"}</h1>
      <form onSubmit={save} className="rounded-xl border border-border bg-card p-4 sm:p-6">
        <fieldset disabled={saving || publishing || createComplete} onChange={() => {
          setDirty(true);
          setSaved(false);
        }} className="min-w-0 space-y-4">
          <legend className="mb-4 font-semibold">Event details</legend>
          <label className="block space-y-1.5 text-sm font-medium">
            <span>Event title</span>
            <input name="title" value={title} onChange={(event) => setTitle(event.target.value)} required className={fieldClass} />
          </label>
          <label className="block space-y-1.5 text-sm font-medium">
            <span>URL slug</span>
            <input name="slug" value={slug} onChange={(event) => setCustomSlug(event.target.value)} required aria-describedby="slug-help" className={fieldClass} />
          </label>
          <p id="slug-help" className="text-sm text-muted-foreground">
            Use lowercase letters and numbers separated by hyphens.
          </p>
          <p className="text-sm">
            Public URL preview
            <code data-testid="public-url-preview" className="mt-1 block text-muted-foreground [overflow-wrap:anywhere]">
              {publicUrlPrefix}{publicSlug.success ? publicSlug.data : "event-slug"}
            </code>
          </p>
          <label className="block space-y-1.5 text-sm font-medium">
            <span>Event type</span>
            <select name="type" defaultValue={draft?.type ?? "online"} className={fieldClass}>
              <option value="online">Online webinar</option>
              <option value="in_person">In-person event</option>
            </select>
          </label>
          <label className="block space-y-1.5 text-sm font-medium">
            <span>Description (optional)</span>
            <textarea name="description" defaultValue={draft?.description ?? ""} rows={4} className={fieldClass} />
          </label>
          <label className="block space-y-1.5 text-sm font-medium">
            <span>Program (optional)</span>
            <input name="program" defaultValue={draft?.program ?? ""} className={fieldClass} />
          </label>
          <label className="block space-y-1.5 text-sm font-medium">
            <span>Learning outcomes (optional)</span>
            <textarea name="learningOutcomes" rows={3} defaultValue={draft?.learningOutcomes?.join("\n")} aria-describedby="outcomes-help" className={fieldClass} />
          </label>
          <p id="outcomes-help" className="text-sm text-muted-foreground">Enter one outcome per line.</p>
          <label className="block space-y-1.5 text-sm font-medium">
            <span>Banner URL (optional)</span>
            <input name="bannerUrl" type="url" defaultValue={draft?.bannerUrl ?? ""} className={fieldClass} />
          </label>
          <label className="block space-y-1.5 text-sm font-medium">
            <span>Reminder hours before the session</span>
            <input name="reminderOffsetsHours" defaultValue={(draft?.reminderOffsetsHours ?? defaultReminderOffsetsHours).join(", ")} aria-describedby="reminder-hours-help" className={fieldClass} />
          </label>
          <p id="reminder-hours-help" className="text-sm text-muted-foreground">
            Use whole hours separated by commas, for example 24, 1. Clear the field for no reminders.
          </p>
          <fieldset className="space-y-3 border-t border-border pt-4">
            <legend className="pr-2 font-semibold">Certificate policy</legend>
            <label className="block space-y-1.5 text-sm font-medium">
              <span>Certificate rule</span>
              <select name="certificateRule" value={certificateRule} onChange={(event) => setCertificateRule(event.target.value)} className={fieldClass}>
                <option value="registered">Registered</option>
                <option value="attended">Attended</option>
                <option value="manual">Manual approval</option>
              </select>
            </label>
            <label className="block space-y-1.5 text-sm font-medium has-disabled:text-muted-foreground">
              <span>Minimum attendance</span>
              <span aria-hidden="true" className="ml-2 tabular-nums">{minAttendancePercent}%</span>
              <input
                type="range"
                min={0}
                max={99}
                step={1}
                value={minAttendancePercent}
                aria-valuetext={`${minAttendancePercent}%`}
                onChange={(event) => setMinAttendancePercent(event.target.valueAsNumber)}
                disabled={certificateRule !== "attended"}
                className="block w-full accent-primary disabled:opacity-50"
              />
            </label>
          </fieldset>
        </fieldset>

        {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
        {saved && <p role="status" className="mt-4 text-sm font-medium">{draft ? "Changes saved." : "Draft saved. This event is private."}</p>}

        {draft && dirty && <p id="publish-hint" className="mt-4 text-sm text-muted-foreground">Save changes before publishing.</p>}

        <div className="mt-5 flex flex-wrap gap-2">
          <Button type="submit" size="lg" disabled={saving || publishing || createComplete}>{saving ? "Saving…" : draft ? "Save changes" : "Save draft"}</Button>
          {draft && (
            <Button type="button" size="lg" variant="outline" onClick={publish} disabled={dirty || saving || publishing} aria-describedby={dirty ? "publish-hint" : undefined}>
              {publishing ? "Publishing…" : "Publish"}
            </Button>
          )}
          <Link href="/admin/events" prefetch={false} className={buttonVariants({ variant: "outline", size: "lg" })}>Back to events</Link>
        </div>
      </form>
    </section>
  );
}
