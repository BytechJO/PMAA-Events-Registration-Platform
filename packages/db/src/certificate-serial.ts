import { sql } from "drizzle-orm";
import type { Db } from "./client";

export async function allocateCertificateSerial(db: Pick<Db, "execute">, issuedAt: Date): Promise<string> {
  const year = issuedAt.getUTCFullYear();
  if (!Number.isFinite(year)) throw new RangeError("Invalid certificate issue date");

  const { rows } = await db.execute<{ value: string }>(sql`
    select nextval('public.certificate_serial_seq'::regclass)::text as value
  `);
  const [serial] = rows;
  if (!serial) throw new Error("Certificate serial sequence returned no value");

  return `PMAA-${year}-${serial.value.padStart(6, "0")}`;
}
