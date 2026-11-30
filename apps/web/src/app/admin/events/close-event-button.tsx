"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";

export function CloseEventButton({ eventId, title }: { eventId: string; title: string }) {
  const router = useRouter();
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState("");

  async function close() {
    if (closing || !window.confirm(`Close “${title}”?`)) return;

    setError("");
    setClosing(true);
    try {
      const response = await fetch(`/api/admin/events/${eventId}/close`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (response.ok) {
        router.refresh();
        return;
      }

      const failure: { message?: string; correlationId?: string } | null = await response.json().catch(() => null);
      const message = failure?.message ?? "The event could not be closed. Try again.";
      setError(failure?.correlationId ? `${message} Reference: ${failure.correlationId}` : message);
    } catch {
      setError("The server could not be reached. Try again.");
    } finally {
      setClosing(false);
    }
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={close} disabled={closing} aria-label={`Close event: ${title}`}>
        {closing ? "Closing…" : "Close"}
      </Button>
      {error && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}
    </>
  );
}
