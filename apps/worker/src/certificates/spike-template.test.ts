import { describe, expect, it } from "vitest";
import { certificateHtml, recipientLanguage } from "./spike-template";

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
});
