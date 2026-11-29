import { chromium, type Browser } from "playwright";
import { certificateHtml, type CertificateSample } from "./spike-template";

export function launchCertificateBrowser(): Promise<Browser> {
  return chromium.launch({ channel: process.env.PW_CHANNEL });
}

export async function renderCertificate(browser: Browser, sample: CertificateSample): Promise<Buffer> {
  const page = await browser.newPage();
  try {
    await page.setContent(certificateHtml(sample));
    await page.evaluate("document.fonts.ready");
    return await page.pdf({ preferCSSPageSize: true, printBackground: true });
  } finally {
    await page.close();
  }
}
