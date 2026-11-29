import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { createLogger, newCorrelationId } from "./logger";

function capture() {
  const lines: string[] = [];
  const destination = new Writable({
    write(chunk, _enc, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  return { lines, logger: createLogger({ destination }) };
}

describe("logger", () => {
 it("redacts sensitive fields and preserves the correlation ID", () => {
  const { lines, logger } = capture();
  const correlationId = "req-logger-test-123";

  logger.info(
    {
      correlationId,
      email: "teacher@example.org",
      token: "test-confirmation-token",
      registration: {
        fullName: "Hala Test",
        phone: "+962790000001",
        joinUrl: "https://teams.example.org/private-join",
      },
    },
    "registered",
  );

  expect(lines).toHaveLength(1);

  const line = lines.join("");
  expect(JSON.parse(line)).toMatchObject({
    msg: "registered",
    correlationId,
    email: "[redacted]",
    token: "[redacted]",
    registration: {
      fullName: "[redacted]",
      phone: "[redacted]",
      joinUrl: "[redacted]",
    },
  });

  for (const sensitiveValue of [
    "teacher@example.org",
    "test-confirmation-token",
    "Hala Test",
    "+962790000001",
    "https://teams.example.org/private-join",
  ]) {
    expect(line).not.toContain(sensitiveValue);
  }
});

  it("creates a new correlation id per request", () => {
    expect(newCorrelationId()).not.toBe(newCorrelationId());
  });
});
