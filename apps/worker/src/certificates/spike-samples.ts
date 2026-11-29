import { mkdir, writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { launchCertificateBrowser, renderCertificate } from "./spike-render";

const outputDir = new URL("../../../../docs/spikes/", import.meta.url);
const recipients = [
  { filename: "t007-certificate-english.pdf", name: "Hala Al-Masri" },
  { filename: "t007-certificate-long.pdf", name: "Alexandria Catherine Elizabeth Morgan Al-Haddad" },
  { filename: "t007-certificate-arabic.pdf", name: "ليلى أحمد الخطيب" },
];

await mkdir(outputDir, { recursive: true });
const browser = await launchCertificateBrowser();
try {
  for (const [index, recipient] of recipients.entries()) {
    const started = performance.now();
    const pdf = await renderCertificate(browser, {
      attendeeName: recipient.name,
      eventTitle: "Creating Engaging Digital Content on the GROW LMS",
      sessionDate: "14 March 2027",
      issueDate: "15 March 2027",
      serial: `PMAA-SAMPLE-00${index + 1}`,
    });
    const duration = Math.round(performance.now() - started);
    await writeFile(new URL(recipient.filename, outputDir), pdf);
    process.stdout.write(`${recipient.filename}  ${pdf.byteLength} bytes  ${duration} ms\n`);
  }
} finally {
  await browser.close();
}
