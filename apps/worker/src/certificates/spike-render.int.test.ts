import { PDFiumLibrary } from "@hyzyla/pdfium";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { launchCertificateBrowser, renderCertificate } from "./spike-render";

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
});
