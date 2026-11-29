import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

export interface CertificateSample {
  attendeeName: string;
  eventTitle: string;
  sessionDate: string;
  issueDate: string;
  serial: string;
  template?: {
    version: number;
    signatory: string;
    templateRef?: string;
  };
}

const defaultTemplateRef = "attendance-v1.html";

// Keep published template references stable. Add a new reference for a new design.
const certificateDesigns = new Map([
  ["attendance-v1.html", {
    intro: "Presented to",
    eventLabel: "For attending the professional development webinar",
    styles: "",
  }],
  ["attendance-v2.html", {
    intro: "This certificate is proudly presented to",
    eventLabel: "For attending the live professional development webinar",
    styles: `
.recipient { width: 76%; font-size: 39px; }
.event-title { text-transform: uppercase; }`,
  }],
]);

const require = createRequire(import.meta.url);
const fontPackage = "@fontsource/noto-sans-arabic";
const fontRanges = require(`${fontPackage}/unicode.json`) as Record<string, string>;
const fontStyles = ["latin", "latin-ext", "arabic"].flatMap((subset) =>
  [400, 700].map((weight) => {
    const path = require.resolve(`${fontPackage}/files/noto-sans-arabic-${subset}-${weight}-normal.woff2`);
    const font = readFileSync(path).toString("base64");
    return `@font-face {
      font-family: "Noto Sans Arabic";
      src: url(data:font/woff2;base64,${font}) format("woff2");
      font-weight: ${weight};
      unicode-range: ${fontRanges[subset]};
    }`;
  }),
).join("\n");

export function recipientLanguage(name: string): { lang: "ar" | "en"; dir: "rtl" | "ltr" } {
  const firstLetter = name.match(/\p{Letter}/u)?.[0] ?? "";
  if (/\p{Script=Arabic}/u.test(firstLetter)) return { lang: "ar", dir: "rtl" };
  return { lang: "en", dir: "ltr" };
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export function certificateHtml(sample: CertificateSample): string {
  const design = certificateDesigns.get(sample.template?.templateRef ?? defaultTemplateRef);
  if (!design) throw new Error("Unknown certificate template reference");

  const { lang, dir } = recipientLanguage(sample.attendeeName);
  const signatory = sample.template?.signatory ?? "Sample signatory";
  const versionLine = sample.template
    ? `<br>Template version ${escapeHtml(String(sample.template.version))}`
    : "";
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Certificate of Attendance</title>
<style>
${fontStyles}
@page { size: A4 landscape; margin: 0; }
* { box-sizing: border-box; }
body {
  margin: 0;
  color: #2d1950;
  font: 400 14px/1.45 "Noto Sans Arabic", sans-serif;
}
main {
  width: 297mm;
  height: 210mm;
  overflow: hidden;
  position: relative;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  padding: 135px 76px 92px;
}
.wave {
  position: absolute;
  inset-inline: -10%;
  height: 238px;
  background: linear-gradient(108deg, #34165b, #5a2f94 68%, #8b5db9);
  z-index: -1;
}
.top { top: -117px; border-radius: 0 0 55% 42%; transform: rotate(-2deg); }
.bottom { bottom: -156px; border-radius: 53% 48% 0 0; transform: rotate(2deg); }
.brand { margin: 0; font-size: 24px; font-weight: 700; letter-spacing: .03em; }
.brand span { display: block; font-size: 12px; font-weight: 400; letter-spacing: .12em; }
h1 { font-size: 58px; line-height: 1; letter-spacing: .16em; margin: 16px 0 0; }
.subtitle, .intro { font-weight: 700; letter-spacing: .22em; text-transform: uppercase; }
.subtitle { margin: 14px 0 30px; font-size: 20px; }
.intro { margin: 0; font-size: 15px; }
.medal {
  position: absolute;
  right: 76px;
  top: 150px;
  width: 142px;
  height: 142px;
  border: 11px solid #f9dc87;
  border-radius: 50%;
  background: #ffcf59;
  box-shadow: inset 0 0 0 8px #e6ac2e;
}
.medal::after {
  content: "";
  position: absolute;
  width: 65px;
  height: 43px;
  top: 116px;
  left: 27px;
  background: #e6ac2e;
  clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 65%, 0 100%);
}
.recipient {
  display: flex;
  align-items: center;
  width: 74%;
  min-height: 112px;
  margin: 6px 0 20px;
  padding: 4px 0;
  color: #231b33;
  border-bottom: 1px solid #b59bdd;
  font-size: 37px;
  line-height: 1.25;
  font-weight: 700;
  overflow-wrap: anywhere;
}
.event-label { margin: 0; font-weight: 700; }
.event-title { margin: 3px 0 1px; font-size: 23px; font-weight: 700; }
.session-date { margin: 0; }
footer {
  display: flex;
  justify-content: space-between;
  align-items: end;
  margin-top: auto;
  color: #493670;
}
.signatory { border-top: 1px solid #b59bdd; padding: 7px 34px 0 0; }
.serial { text-align: right; }${design.styles}
</style>
<main>
  <div class="wave top" aria-hidden="true"></div>
  <div class="wave bottom" aria-hidden="true"></div>
  <div class="medal" aria-hidden="true"></div>
  <p class="brand">PMAA<span>Education Group</span></p>
  <h1>CERTIFICATE</h1>
  <p class="subtitle">of Attendance</p>
  <p class="intro">${design.intro}</p>
  <p class="recipient"><bdi lang="${lang}" dir="${dir}">${escapeHtml(sample.attendeeName)}</bdi></p>
  <p class="event-label">${design.eventLabel}</p>
  <p class="event-title">${escapeHtml(sample.eventTitle)}</p>
  <p class="session-date">${escapeHtml(sample.sessionDate)}</p>
  <footer>
    <div class="signatory">${escapeHtml(signatory)}</div>
    <div class="serial">Issued ${escapeHtml(sample.issueDate)}<br>Serial ${escapeHtml(sample.serial)}${versionLine}</div>
  </footer>
</main>
</html>`;
}
