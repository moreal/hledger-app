import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { automaticLogos, homepageLogos } from './support/logoPreviews';
import { expect, expectView, prepareForScreenshots, test } from './support/test';

const storyIndexPath = fileURLToPath(new URL('../dist/storybook/index.json', import.meta.url));
const logoPath = fileURLToPath(new URL('../.storybook/public/asset-logo.svg', import.meta.url));

function readStoryIds(): string[] {
  if (!existsSync(storyIndexPath))
    throw new Error('Build Storybook with `yarn build:visual` before running the visual tests.');
  const index = JSON.parse(readFileSync(storyIndexPath, 'utf8')) as {
    entries: Record<string, { id: string; type: string }>;
  };
  return Object.values(index.entries)
    .filter((entry) => entry.type === 'story')
    .map((entry) => entry.id);
}

async function openStory(page: Page, id: string, globals = '') {
  await page.route('**/asset-logo.svg', (route) => route.fulfill({ path: logoPath }));
  await page.goto(`/storybook/iframe.html?id=${id}&viewMode=story${globals}`);
  await page.waitForFunction(() => {
    const { __STORYBOOK_PREVIEW__: preview } = window as unknown as {
      __STORYBOOK_PREVIEW__?: { currentRender?: { phase?: string } };
    };
    return ['completed', 'finished'].includes(preview?.currentRender?.phase ?? '');
  });
  await prepareForScreenshots(page);
}

async function servePreview(page: Page, name: string, body: unknown) {
  await page.route(`**/${name}.json`, (route) =>
    body ? route.fulfill({ json: body }) : route.fulfill({ status: 404 }),
  );
}

for (const id of readStoryIds())
  test(`${id} story`, async ({ page }) => {
    await servePreview(page, 'automatic-logos', null);
    await servePreview(page, 'homepage-logos', null);
    await openStory(page, id);
    await expect(page.getByText(/불러오는 중/)).toHaveCount(0);
    await expectView(page, id);
  });

test('language story keeps the draft when the preview language changes', async ({ page }) => {
  const id = 'app-language--navigation-settings-and-errors';
  await openStory(page, id);
  await page.getByLabel('거래 내용').fill('보관할 초안');
  await page.evaluate(() => {
    const { __STORYBOOK_ADDONS_CHANNEL__: channel } = window as unknown as {
      __STORYBOOK_ADDONS_CHANNEL__: { emit: (event: string, payload: unknown) => void };
    };
    channel.emit('updateGlobals', { globals: { locale: 'en' } });
  });
  await expect(page.getByRole('main')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('textbox')).toHaveValue('보관할 초안');
  await expectView(page, 'language-english-draft');
});

test('currency catalog filters and resizes icons', async ({ page }) => {
  await openStory(page, 'identity-currencyicon--all-currencies');
  await page.getByLabel('통화 검색').fill('dollar');
  await page.getByLabel('크기').selectOption('small');
  await expectView(page, 'currency-search');
  await page.getByLabel('통화 검색').fill('없는 통화');
  await expect(page.getByText('일치하는 통화가 없습니다.')).toBeVisible();
});

test('company logos filter by market', async ({ page }) => {
  await openStory(page, 'design-system-company-logos--korea-and-united-states');
  await page.getByLabel('거래소').selectOption('NASDAQ');
  await page.getByLabel('회사명 또는 종목 코드').fill('apple');
  await expect(page.getByText('이미지 로드 실패 · 문자 대체 표시')).toHaveCount(1);
  await expectView(page, 'company-search');
});

test('automatic logos show saved results', async ({ page }) => {
  await servePreview(page, 'automatic-logos', automaticLogos);
  await openStory(page, 'design-system-automatic-logos--saved-automatic-results');
  await expect(page.getByText('이미지 로드 실패 · 문자 표시')).toHaveCount(2);
  await page.getByLabel('사용자 단위 연결 예시').fill('MY-SHARES');
  await expectView(page, 'automatic-logos-ready');
  await page.getByLabel('회사명·종목 코드 검색').fill('카카오');
  await expect(page.getByRole('article')).toHaveCount(1);
  await page.getByLabel('회사명·종목 코드 검색').fill('없음');
  await expect(page.getByText('검색 결과가 없습니다.')).toBeVisible();
});

test('homepage icons show diagnostics and filters', async ({ page }) => {
  await servePreview(page, 'homepage-logos', homepageLogos);
  await openStory(page, 'design-system-homepage-icons--saved-homepage-results');
  await expect(page.getByText('이미지 로드 실패 · 문자 표시')).toHaveCount(1);
  await expect(page.getByText('✓ 이미지 로드 완료')).toHaveCount(1);
  await page.locator('details').evaluateAll((items) => {
    for (const item of items) (item as HTMLDetailsElement).open = true;
  });
  await expectView(page, 'homepage-icons-ready');
  await page
    .getByLabel(/검색/)
    .first()
    .fill('가상바이오');
  await expect(page.getByRole('article')).toHaveCount(1);
  await expectView(page, 'homepage-icons-search');
});
