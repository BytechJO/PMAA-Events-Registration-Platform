import { expect, it, vi } from "vitest";
import type { ConfirmationEmailData } from "./jobs/confirmation-email";

type QueueJob = {
  data: ConfirmationEmailData & { correlationId?: string };
};

type WorkHandler = (jobs: QueueJob[]) => Promise<void>;

const { work, runJob } = vi.hoisted(() => ({
  work: vi
    .fn<(queue: string, handler: WorkHandler) => Promise<void>>()
    .mockResolvedValue(undefined),
  runJob: vi.fn().mockResolvedValue("done"),
}));

vi.mock("pg-boss", () => ({
  PgBoss: class {
    on = vi.fn();
    start = vi.fn().mockResolvedValue(undefined);
    createQueue = vi.fn().mockResolvedValue(undefined);
    work = work;
  },
}));

vi.mock("./job", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./job")>();
  return { ...actual, runJob };
});

it("passes the queued correlation ID unchanged to runJob", async () => {
  vi.stubEnv("APP_BASE_URL", "http://localhost:3000");
  vi.stubEnv("DATABASE_URL", "postgres://pmaa:pmaa@localhost:5432/pmaa");

  try {
    // Importing the entry point registers the real handler on the mocked queue.
    await import("./index");

    expect(work).toHaveBeenCalledOnce();
    const [queue, handleJobs] = work.mock.calls[0]!;
    expect(queue).toBe("email.confirmation");

    const data = {
      registrationId: "reg-test-1",
      to: "teacher@example.org",
      templateVersion: 1,
      correlationId: "req-test-123",
    };

    await handleJobs([{ data }]);

    expect(runJob).toHaveBeenCalledOnce();
    expect(runJob).toHaveBeenCalledWith(
      expect.anything(),
      data,
      expect.objectContaining({ correlationId: "req-test-123" }),
    );
  } finally {
    vi.unstubAllEnvs();
  }
});