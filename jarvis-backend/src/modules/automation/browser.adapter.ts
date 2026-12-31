import { AppError } from '../../common/errors/app-error';

export class BrowserAutomationAdapter {
  static validateUrl(rawUrl: string): URL {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new AppError('INVALID_URL', 'Invalid URL.', 400);
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new AppError('FORBIDDEN_PROTOCOL', 'Only HTTP/HTTPS URLs are permitted.', 403);
    }
    return parsed;
  }

  static async extractPageSummary(rawUrl: string): Promise<{ url: string; title: string; excerpt: string }> {
    const url = this.validateUrl(rawUrl);
    try {
      // Dynamic import so Playwright is optional until installed in runtime container
      const pw = await import(/* webpackIgnore: true */ 'playwright' as string).catch(() => null);
      if (pw?.chromium) {
        const browser = await pw.chromium.launch({ headless: true });
        try {
          const page = await browser.newPage();
          await page.goto(url.toString(), { timeout: 15_000, waitUntil: 'domcontentloaded' });
          const title = await page.title();
          const text = await page.evaluate(() => document.body?.innerText?.slice(0, 2000) ?? '');
          return { url: url.toString(), title, excerpt: text };
        } finally {
          await browser.close();
        }
      }
    } catch {
      // Fallback to lightweight fetch if Playwright browser binaries are not installed
    }

    const res = await fetch(url.toString());
    const html = await res.text();
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    return {
      url: url.toString(),
      title: titleMatch?.[1]?.trim() || url.hostname,
      excerpt: html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1500),
    };
  }
}
