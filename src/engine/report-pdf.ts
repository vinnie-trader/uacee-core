import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const CHROME_CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser'
];

export function findChromeBinary(): string | null {
  const fromEnv = process.env.UACEE_CHROME_PATH;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  for (const candidate of CHROME_CANDIDATES) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

export type PdfExportResult =
  | { ok: true; pdfPath: string; browser: string }
  | { ok: false; reason: string };

/**
 * Renders a standalone THANOS v2 HTML report to a crisp A4 vector PDF using headless Chrome/Chromium.
 * Returns { ok: false } gracefully if no Chromium binary is installed.
 */
export function renderHtmlToPdf(htmlPath: string, pdfPath: string, timeoutMs = 30_000): Promise<PdfExportResult> {
  const browser = findChromeBinary();
  if (!browser) {
    return Promise.resolve({ ok: false, reason: 'No local Chrome/Chromium binary found (set UACEE_CHROME_PATH to enable auto-PDF).' });
  }

  const fileUrl = pathToFileURL(htmlPath).href;
  return new Promise((resolve) => {
    execFile(
      browser,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-pdf-header-footer',
        `--print-to-pdf=${pdfPath}`,
        fileUrl
      ],
      { timeout: timeoutMs },
      (error) => {
        if (error) {
          resolve({ ok: false, reason: `PDF export failed: ${error.message}` });
          return;
        }
        if (!existsSync(pdfPath)) {
          resolve({ ok: false, reason: 'Browser exited without writing PDF output' });
          return;
        }
        resolve({ ok: true, pdfPath, browser });
      }
    );
  });
}
