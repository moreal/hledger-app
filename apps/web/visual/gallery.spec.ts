import type { Page } from '@playwright/test';
import { expect, expectView, prepareForScreenshots, test } from './support/test';

async function openGallery(page: Page) {
  await page.goto('/gallery');
  await expect(page.getByRole('tablist')).toBeVisible();
  await prepareForScreenshots(page);
}
const screens = (page: Page) => page.locator('#screens');
async function chooseState(page: Page, label: string) {
  const options = page.locator('details.review-options');
  if (!(await options.evaluate((element) => (element as HTMLDetailsElement).open)))
    await options.locator('summary').click();
  await page.getByLabel('화면 상태').selectOption({ label });
}

test('gallery screens', async ({ page }) => {
  await openGallery(page);
  await expect(page).toHaveTitle('hledger — 디자인 갤러리');
  await expectView(page, 'accounts');
  for (const [label, name] of [
    ['거래', 'transactions'],
    ['새 거래', 'entry'],
    ['시세', 'prices'],
    ['동기화', 'sync'],
  ]) {
    await page.getByRole('tab', { name: label, exact: true }).click();
    await expectView(page, name, screens(page));
  }
});

test('gallery states and long content', async ({ page }) => {
  await openGallery(page);
  for (const [label, name] of [
    ['불러오는 중', 'state-loading'],
    ['빈 목록', 'state-empty'],
    ['오류', 'state-error'],
    ['저장 중', 'state-saving'],
    ['오프라인', 'state-offline'],
    ['성공', 'state-success'],
  ]) {
    await chooseState(page, label);
    await expectView(page, name, screens(page));
  }
  await chooseState(page, '기본');
  await page.getByLabel('긴 이름·큰 금액').check();
  await page.locator('details.review-options summary').click();
  await expectView(page, 'long-accounts', screens(page));
  await page.getByRole('tab', { name: '거래', exact: true }).click();
  await expectView(page, 'long-transactions', screens(page));
});

test('gallery accounts lead to their transactions', async ({ page }) => {
  await openGallery(page);
  await page.locator('.account-row').nth(1).click();
  await expect(page.locator('.account-row').nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expectView(page, 'account-selected', screens(page));
  await page.locator('.feature-action').click();
  await expect(page.getByRole('tab', { name: '거래', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.locator('.transaction-row').first().click();
  await expect(page.locator('.transaction-row').first()).toHaveAttribute('aria-expanded', 'true');
  await expectView(page, 'transaction-expanded', screens(page));
  await page.getByRole('searchbox').fill('없는 거래');
  await expectView(page, 'search-empty', screens(page));
  await page.getByRole('button', { name: '검색 초기화' }).click();
  await expect(page.getByRole('searchbox')).toHaveValue('');
});

test('gallery tabs follow arrow keys', async ({ page }) => {
  await openGallery(page);
  await page.getByRole('tab', { name: '계정', exact: true }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('tab', { name: '동기화' })).toBeFocused();
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  const selected = page.getByRole('tab', { name: '거래', exact: true });
  await expect(selected).toBeFocused();
  await expect(selected).toHaveAttribute('tabindex', '0');
  await expect(page.getByRole('tab', { name: '계정', exact: true })).toHaveAttribute(
    'tabindex',
    '-1',
  );
});

test('gallery entry validates, focuses the first problem and submits', async ({ page }) => {
  await openGallery(page);
  await page.getByRole('tab', { name: '새 거래' }).click();
  const description = page.locator('#entry-description');
  await description.fill('');
  await page.locator('#posting-2-amount').fill('abc');
  await description.press('Control+Enter');
  await expect(description).toBeFocused();
  await expectView(page, 'entry-invalid', screens(page));
  await description.pressSequentially('점심');
  await expect(description).toBeFocused();
  await expect(description).toHaveValue('점심');
  await page.locator('#posting-2-amount').fill('-6500');
  await page.getByRole('button', { name: '입력 검토 데모' }).click();
  await expect(page.getByText('입력 검토 데모가 완료되었습니다.').first()).toBeVisible();
  await expectView(page, 'entry-success', screens(page));
});

test('gallery retry and component demos', async ({ page }) => {
  await openGallery(page);
  await chooseState(page, '오류');
  await page.getByRole('button', { name: '다시 시도' }).click();
  await expect(page.locator('.loading-state')).toBeVisible();
  await expect(page.getByText('데모 재시도를 완료했습니다.').first()).toBeVisible();
  await page.getByRole('button', { name: '보조 행동' }).click();
  await expect(page.getByLabel('정상 · 거래 내용')).toHaveValue('');
  await expectView(page, 'component-feedback');
});
