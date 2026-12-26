import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { createLedgerApi, type LedgerApi } from './ledgerApi';

const require = createRequire(import.meta.url);
const fontDirectory = join(
  dirname(require.resolve('@fontsource/nanum-gothic/package.json')),
  'files',
);
const appFontFamily = 'Segoe UI';
const fontCss = (['latin', 'korean'] as const)
  .flatMap((subset) => [400, 700].map((weight) => ({ subset, weight })))
  .map(({ subset, weight }) => {
    const data = readFileSync(
      join(fontDirectory, `nanum-gothic-${subset}-${weight}-normal.woff2`),
    ).toString('base64');
    const range = subset === 'latin' ? 'U+0000-024F' : 'U+0250-FFFF';
    return `@font-face { font-family: "${appFontFamily}"; font-weight: ${weight}; src: url(data:font/woff2;base64,${data}) format("woff2"); unicode-range: ${range}; }`;
  })
  .join('\n');

export const today = '2026-10-26';

export const test = base.extend<{ api: LedgerApi }>({
  page: async ({ page, baseURL }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(String(error)));
    await page.route(
      (url) => url.protocol.startsWith('http') && url.origin !== baseURL,
      (route) => route.abort(),
    );
    await page.clock.setFixedTime(`${today}T09:41:00+09:00`);
    await use(page);
    expect(problems).toEqual([]);
  },
  api: [
    async ({ page }, use) => {
      const api = createLedgerApi();
      await api.install(page);
      await use(api);
    },
    { auto: true },
  ],
});
export { expect };

export async function prepareForScreenshots(page: Page) {
  await page.addStyleTag({
    content: `${fontCss}\n.skip-link:not(:focus) { clip-path: inset(100%); }`,
  });
  await page.evaluate(async (family) => {
    const loaded = await Promise.all(
      [400, 700].map((weight) => document.fonts.load(`${weight} 16px "${family}"`, 'A가')),
    );
    if (loaded.some((faces) => !faces.length)) throw new Error('The visual test font is missing.');
  }, appFontFamily);
}

export async function expectView(page: Page, name: string, section?: Locator) {
  await page.mouse.move(0, 0);
  if (section) await expect(section).toHaveScreenshot(`${name}.png`);
  else await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
  const body = page.locator('body');
  if (test.info().project.name === 'desktop' && (await body.ariaSnapshot()))
    await expect(body).toMatchAriaSnapshot({ name: `${name}.aria.yml` });
}
