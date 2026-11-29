# T007 certificate PDF spike

This worker-side prototype uses Playwright's Chromium PDF renderer and the
[R1-06 certificate layout](https://github.com/BytechJO/docs-planning-webinar-registration-and-live-session-setup-for-teachers/blob/main/design/mockups/screens/r1-06-certificate-pdf.png)
as a design reference. The attendees, signatory and serials are sample values.
The template prints one landscape A4 page with selectable text.

## Generate the samples

```sh
pnpm --filter @pmaa/worker exec playwright install chromium
pnpm --filter @pmaa/worker spike:certificate
pnpm --filter @pmaa/worker test src/certificates
```

On Windows with Edge already installed, set `$env:PW_CHANNEL = 'msedge'`
in PowerShell before running the last two commands. The script writes the samples
to this directory and reports the size and render time. Keep the sample filenames
stable so the links continue to work.

## Measured results

Local run on Windows with headless Edge (Chromium 158). Each measurement includes
opening a page, loading the HTML and fonts, and exporting the PDF. One browser
was shared across the run.

| Sample | Pages | Size | Render time |
| --- | ---: | ---: | ---: |
| [English](t007-certificate-english.pdf) | 1 | 65,936 bytes | 570 ms |
| [Long English name](t007-certificate-long.pdf) | 1 | 66,218 bytes | 470 ms |
| [Arabic](t007-certificate-arabic.pdf) | 1 | 69,523 bytes | 316 ms |

Static Noto Sans Arabic 400 and 700 includes separate Arabic, Latin and
Latin Extended WOFF2 subsets. The HTML embeds these directly and waits for
them to load before printing. Chromium then embeds the fonts used by the
certificate. An initial run with the variable font emitted Type 3 glyphs
instead of embedded font streams.

All three PDFs were rasterized with Poppler for visual review. The Arabic letters
are joined and read right to left, and the long English name wraps within the
recipient area. The integration test checks the embedded font stream, page count,
size and extracted text. PDFium returns the complete Arabic character sequence
in visual order in the local run, with extra line breaks. Some readers may
return a different copy/paste order. See the
[Chromium RTL extraction issue](https://issues.chromium.org/issues/525087036).

Chromium also stamps the files with creation times. Byte-for-byte reproducibility
and final approval of the template and signatory remain follow-up work for the
production certificate flow.
