import type { Db } from "@pmaa/db";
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

export async function renderStoredCertificate(
  browser: Browser,
  db: Db,
  templateId: string,
  sample: Omit<CertificateSample, "template">,
): Promise<Buffer> {
  const template = await db.query.certificateTemplates.findFirst({
    columns: { version: true, mappingJson: true, templateRef: true },
    where: (templates, { eq }) => eq(templates.id, templateId),
  });

  if (!template) throw new Error("Certificate template was not found");

  const signatory = template.mappingJson.signatory;
  if (typeof signatory !== "string" || !signatory.trim()) {
    throw new Error("Certificate template needs a signatory");
  }

  return renderCertificate(browser, {
    ...sample,
    template: { version: template.version, signatory, templateRef: template.templateRef },
  });
}
