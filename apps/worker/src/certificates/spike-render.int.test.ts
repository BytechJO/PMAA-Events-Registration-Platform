import { randomUUID } from "node:crypto";
import { PDFiumLibrary } from "@hyzyla/pdfium";
import { allocateCertificateSerial, certificateTemplates, createDb, runMigrations } from "@pmaa/db";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { launchCertificateBrowser, renderCertificate, renderStoredCertificate } from "./spike-render";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl && process.env.REQUIRE_DB_TESTS === "1") throw new Error("TEST_DATABASE_URL is required in CI");

describe("certificate PDF", () => {
  let browser: Browser;
  let pdfium: PDFiumLibrary;

  beforeAll(async () => {
    pdfium = await PDFiumLibrary.init();
    browser = await launchCertificateBrowser();
  }, 30_000);

  afterAll(async () => {
    pdfium?.destroy();
    await browser?.close();
  });

  it.each([
    { attendeeName: "Hala Al-Masri", arabic: false },
    { attendeeName: "Alexandria Catherine Elizabeth Morgan Al-Haddad", arabic: false },
    { attendeeName: "ليلى أحمد الخطيب", arabic: true },
  ])("renders one searchable page for $attendeeName with embedded fonts", async ({ attendeeName, arabic }) => {
    const pdf = await renderCertificate(browser, {
      attendeeName,
      eventTitle: "Creating Engaging Digital Content on the GROW LMS",
      sessionDate: "14 March 2027",
      issueDate: "15 March 2027",
      serial: "PMAA-SAMPLE-001",
    });

    expect(pdf.byteLength).toBeLessThan(500_000);
    const pdfSource = pdf.toString("latin1");
    expect(/\/FontFile[23]\s+\d+\s+0\s+R/.test(pdfSource), "expected an embedded font stream").toBe(true);
    expect(/\/BaseFont\s+\/[^\s]*NotoSansArabic/.test(pdfSource), "expected the Noto Sans Arabic font").toBe(true);

    const document = await pdfium.loadDocument(pdf);
    try {
      expect(document.getPageCount()).toBe(1);
      const text = document.getPage(0).getText();
      expect(text).toContain("PMAA-SAMPLE-001");

      if (arabic) {
        // Some PDF readers return an RTL run in visual order and split it at shifted glyphs.
        const actual = (text.match(/\p{Script=Arabic}/gu) ?? []).join("");
        const expected = attendeeName.replaceAll(" ", "");
        expect([expected, [...expected].reverse().join("")]).toContain(actual);
      } else {
        expect(text.replace(/\s+/g, " ")).toContain(attendeeName);
      }
    } finally {
      document.destroy();
    }
  }, 20_000);

  it.skipIf(!testDatabaseUrl)("keeps the original PDF design when a new template version is added", async () => {
    const { db, pool } = createDb(testDatabaseUrl!);
    const name = `attendance-${randomUUID()}`;
    const originalTemplateId = randomUUID();
    const newTemplateId = randomUUID();
    const issuedAt = new Date("2027-03-15T00:00:00Z");
    const sample = {
      attendeeName: "Laila Haddad",
      eventTitle: "Sample webinar",
      sessionDate: "14 March 2027",
      issueDate: "15 March 2027",
    };

    async function pdfText(pdf: Buffer): Promise<string> {
      const document = await pdfium.loadDocument(pdf);
      try {
        expect(document.getPageCount()).toBe(1);
        return document.getPage(0).getText().replace(/\s+/g, " ");
      } finally {
        document.destroy();
      }
    }

    try {
      await runMigrations(db);
      await db.insert(certificateTemplates).values({
        id: originalTemplateId,
        name,
        version: 1,
        templateRef: "attendance-v1.html",
        mappingJson: { signatory: "Original Signatory" },
      });
      const originalCertificate = { ...sample, serial: await allocateCertificateSerial(db, issuedAt) };
      const original = await pdfText(await renderStoredCertificate(browser, db, originalTemplateId, originalCertificate));

      await db.insert(certificateTemplates).values({
        id: newTemplateId,
        name,
        version: 2,
        templateRef: "attendance-v2.html",
        mappingJson: { signatory: "Updated Signatory" },
        active: true,
      });

      const originalAfterUpdate = await pdfText(await renderStoredCertificate(browser, db, originalTemplateId, originalCertificate));
      expect(originalAfterUpdate).toBe(original);
      expect(originalAfterUpdate).toContain("For attending the professional development webinar");
      expect(originalAfterUpdate).toContain("Original Signatory");
      expect(originalAfterUpdate).toContain("Template version 1");
      expect(originalAfterUpdate).toContain(originalCertificate.serial);

      const newCertificate = { ...sample, serial: await allocateCertificateSerial(db, issuedAt) };
      const updated = await pdfText(await renderStoredCertificate(browser, db, newTemplateId, newCertificate));
      expect(updated).toContain("For attending the live professional development webinar");
      expect(updated).toContain("Updated Signatory");
      expect(updated).toContain("Template version 2");
      expect(updated).toContain(newCertificate.serial);
    } finally {
      try {
        await pool.query("delete from certificate_templates where name = $1", [name]);
      } finally {
        await pool.end();
      }
    }
  }, 20_000);
});
