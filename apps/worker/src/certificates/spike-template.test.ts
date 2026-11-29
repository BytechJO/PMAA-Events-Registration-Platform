import { describe, expect, it } from "vitest";
import { certificateHtml, recipientLanguage } from "./spike-template";

const sample = {
  attendeeName: "ليلى أحمد الخطيب",
  eventTitle: "Sample webinar",
  sessionDate: "14 March 2027",
  issueDate: "15 March 2027",
  serial: "PMAA-2027-000214",
};

describe("certificate template", () => {
  it.each([
    ["Hala Al-Masri", { lang: "en", dir: "ltr" }],
    ["ليلى أحمد الخطيب", { lang: "ar", dir: "rtl" }],
    ["  ليلى A.", { lang: "ar", dir: "rtl" }],
  ])("chooses the language and reading direction for %s", (name, expected) => {
    expect(recipientLanguage(name)).toEqual(expected);
  });

  it("isolates a recipient name as text in the HTML", () => {
    const html = certificateHtml({
      attendeeName: "<Laila & Co>",
      eventTitle: "Sample webinar",
      sessionDate: "14 March 2027",
      issueDate: "15 March 2027",
      serial: "PMAA-SAMPLE-001",
    });

    expect(html).toContain('<bdi lang="en" dir="ltr">&lt;Laila &amp; Co&gt;</bdi>');
    expect(html).toContain("font-family: \"Noto Sans Arabic\"");
  });

  it("renders the supplied template version, signatory and serial", () => {
    const html = certificateHtml({
      attendeeName: "Laila Haddad",
      eventTitle: "Sample webinar",
      sessionDate: "14 March 2027",
      issueDate: "15 March 2027",
      serial: "PMAA-2027-000214",
      template: { version: 2, signatory: "Rana & Partners" },
    });

    expect(html).toContain('<div class="signatory">Rana &amp; Partners</div>');
    expect(html).toContain("Serial PMAA-2027-000214<br>Template version 2");
  });

  it.each(["attendance-v1.html", "attendance-v2.html"])("matches the rendered HTML for %s", (templateRef) => {
    const html = certificateHtml({
      ...sample,
      template: { version: 2, signatory: "Sample signatory", templateRef },
    });

    // Keep the HTML and layout CSS in the snapshot without embedding the font binaries again.
    expect(html.replace(/@font-face \{[^}]*\}/g, "@font-face { /* Embedded font */ }")).toMatchSnapshot();
  });

  it("rejects an unknown template reference", () => {
    expect(() => certificateHtml({
      ...sample,
      template: { version: 2, signatory: "Sample signatory", templateRef: "missing-template.html" },
    })).toThrow("Unknown certificate template reference");
  });
});
