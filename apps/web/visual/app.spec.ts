import type { Page } from '@playwright/test';
import { endpoint, graphqlError, type LedgerApi } from './support/ledgerApi';
import { expect, expectView, prepareForScreenshots, test } from './support/test';

async function openApp(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'hledger' })).toBeVisible();
  await prepareForScreenshots(page);
}
async function connect(page: Page) {
  await openApp(page);
  await page.getByTestId('nav-settings').click();
  await page.locator('#connection-token').fill('visual-token');
  await page.getByRole('button', { name: '원장 연결' }).click();
  await expect(page.locator('.account-row')).toHaveCount(6);
}
const openTab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true }).click();
const field = (page: Page, id: string) => page.locator(`[id="entry-${id}"]`);

async function fillEntry(page: Page) {
  await field(page, 'description').fill('점심 식사');
  await field(page, 'postings[0].accountName').fill('비용:생활:식비');
  await field(page, 'postings[0].amount.value').fill('12000');
  await field(page, 'postings[1].accountName').fill('자산:예금:생활비 통장');
  await field(page, 'postings[1].amount.value').fill('-12000');
}
async function openBooks(page: Page, api: LedgerApi) {
  api.enableBooks();
  await connect(page);
  await openTab(page, '책');
  await expect(page.getByRole('article')).toHaveCount(2);
}

test.describe('connection', () => {
  test('welcome and settings before connecting', async ({ page }) => {
    await openApp(page);
    await expect(page).toHaveTitle('hledger — 개인 원장');
    await expectView(page, 'welcome');
    await page.getByRole('button', { name: '설정으로 이동' }).click();
    await expect(page.locator('#settings-title')).toBeFocused();
    await expectView(page, 'settings-disconnected');
    await page.getByTestId('nav-back').click();
    await expect(page.locator('#welcome-title')).toBeVisible();
  });

  test('rejects missing values and failed handshakes', async ({ page, api }) => {
    await openApp(page);
    await page.getByTestId('nav-settings').click();
    const submit = page.getByRole('button', { name: '원장 연결' });
    await page.locator('#connection-endpoint').fill('https://user:secret@example.com');
    await page.locator('#connection-token').fill('visual-token');
    await submit.click();
    await expect(page.locator('#connection-endpoint')).toBeFocused();
    await expectView(page, 'invalid-endpoint');
    await page.locator('#connection-endpoint').fill(endpoint);
    api.override('Health', () => ({ status: 401 }));
    await submit.click();
    await expect(page.getByRole('alert')).toContainText('HTTP 401');
    await expectView(page, 'handshake-rejected');
    const release = api.hold('Health');
    await submit.click();
    await expect(page.locator('#connection-token')).toBeDisabled();
    await expectView(page, 'connecting');
    api.restore('Health');
    release();
    await expect(page.locator('.account-row')).toHaveCount(6);
    await expect(page.getByTestId('nav-settings')).toBeFocused();
    expect(await page.evaluate(() => localStorage.getItem('hledger.endpoint'))).toBe(endpoint);
  });

  test('settings show the connection and switch language without losing drafts', async ({
    page,
    api,
  }) => {
    await connect(page);
    await openTab(page, '새 거래');
    await field(page, 'description').fill('보관할 초안');
    await page.getByTestId('nav-settings').click();
    await expectView(page, 'settings-connected');
    await page.getByTestId('locale-en').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expectView(page, 'settings-english');
    await page.getByTestId('nav-back').click();
    await expect(page.getByTestId('nav-settings')).toBeFocused();
    await expect(field(page, 'description')).toHaveValue('보관할 초안');
    await expectView(page, 'entry-english');
    await page.getByRole('button', { name: 'Save transaction' }).click();
    await expect(page.getByRole('alert').first()).toBeVisible();
    await expectView(page, 'entry-errors-english');
    await page.getByTestId('nav-settings').click();
    api.override('Health', () => graphqlError('health probe failed'));
    await page.locator('.sync-view').getByRole('button').click();
    await expect(page.locator('.sync-view').getByRole('alert')).toContainText('req-visual');
    await page.getByTestId('locale-ko').click();
    await expectView(page, 'settings-health-error');
  });
});

test.describe('reading', () => {
  test('accounts', async ({ page, api }) => {
    await openApp(page);
    await page.getByTestId('nav-settings').click();
    await page.locator('#connection-token').fill('visual-token');
    const release = api.hold('Accounts');
    await page.getByRole('button', { name: '원장 연결' }).click();
    await expect(page.locator('.app-loading')).toBeVisible();
    await expectView(page, 'accounts-loading');
    release();
    await expect(page.locator('.account-row')).toHaveCount(6);
    await expectView(page, 'accounts');
    await page.locator('.account-row').nth(1).click();
    await expectView(page, 'account-selected');
    await page.getByLabel('항목 검색').pressSequentially('비용');
    await expect(page.locator('.account-row')).toHaveCount(2);
    await expect(page.getByLabel('항목 검색')).toBeFocused();
    await page.getByLabel('하위 항목 포함').check();
    await expect
      .poll(() => api.sent('Accounts').at(-1))
      .toMatchObject({ includeSubaccounts: true, asOf: '2026-10-26' });
    await expectView(page, 'accounts-searched');
    await page.getByLabel('항목 검색').fill('없는 항목');
    await expect(page.locator('.empty-state')).toBeVisible();
    await expectView(page, 'accounts-empty');
  });

  test('transactions', async ({ page, api }) => {
    await connect(page);
    await openTab(page, '거래');
    await expect(page.locator('.transaction-row')).toHaveCount(3);
    await expectView(page, 'transactions');
    await page.locator('.transaction-row').first().click();
    await expectView(page, 'transaction-expanded');
    await page.getByRole('button', { name: '더 불러오기' }).click();
    await expect(page.locator('.transaction-row')).toHaveCount(4);
    await expect(page.locator('.transaction-detail')).toBeVisible();
    expect(api.sent('Transactions').at(-1)).toMatchObject({ after: 'older', first: 50 });
    await page.locator('.app-filters select').selectOption('account-자산:예금:생활비 통장');
    await expect(page.locator('.app-period')).toBeVisible();
    await expectView(page, 'account-period');
    const end = await page.getByLabel('종료일').inputValue();
    for (const date of ['2026-10-01', end]) {
      await page.getByLabel('종료일').fill(date);
      await expect.poll(() => api.sent('Accounts').at(-1)).toMatchObject({ asOf: date });
      await expect(page.locator('.app-filters option')).toHaveCount(7);
      await expect(page.locator('.app-filters select')).toHaveValue(
        'account-자산:예금:생활비 통장',
      );
    }
    await page.getByRole('button', { name: '필터 지우기' }).click();
    await expect(page.locator('.app-period')).toHaveCount(0);
    await expect(page.locator('.app-filters select')).toHaveValue('');
    await page.getByLabel('태그 키').fill('project');
    await page.getByLabel('태그 값').fill('가을');
    await expect
      .poll(() => api.sent('Transactions').at(-1))
      .toMatchObject({ filter: { tags: [{ key: 'project', value: '가을' }] } });
    await page.getByLabel('거래 검색').fill('없음');
    await expect(page.locator('.empty-state')).toBeVisible();
    await expectView(page, 'transactions-empty');
  });

  test('transaction errors keep the rows already read', async ({ page, api }) => {
    await connect(page);
    await openTab(page, '거래');
    await expect(page.locator('.transaction-row')).toHaveCount(3);
    api.override('Transactions', () => graphqlError('cursor expired', 'INVALID_CURSOR'));
    await page.getByRole('button', { name: '더 불러오기' }).click();
    await expect(page.locator('.app-error')).toBeVisible();
    await expect(page.locator('.transaction-row')).toHaveCount(3);
    await expectView(page, 'transactions-stale');
    api.restore('Transactions');
    await page.getByRole('button', { name: '처음부터 다시 읽기' }).click();
    await expect(page.locator('.app-error')).toHaveCount(0);
    await expect(page.locator('.transaction-row')).toHaveCount(3);
    api.override('Transactions', () => 'network-error');
    await page.getByRole('button', { name: '새로 읽기' }).click();
    await expect(page.locator('.app-error')).toBeVisible();
    await expectView(page, 'transactions-network-error');
  });

  test('prices and invalid dates', async ({ page, api }) => {
    await connect(page);
    await openTab(page, '시세');
    await expect(page.locator('.price-row')).toHaveCount(2);
    await expectView(page, 'prices');
    await page.getByLabel('자산', { exact: true }).fill('USD');
    await expect(page.locator('.price-row')).toHaveCount(1);
    await page.getByLabel('시작일').fill('2026-11-01');
    await expect(page.getByText('시작일이 종료일보다 늦습니다')).toBeVisible();
    await expect(page.locator('.price-row')).toHaveCount(0);
    await expectView(page, 'invalid-dates');
    const reads = api.sent('Prices').length;
    await page.getByLabel('시작일').fill('2026-10-01');
    await expect(page.locator('.price-row')).toHaveCount(1);
    expect(api.sent('Prices')).toHaveLength(reads + 1);
  });

  test('tabs follow arrow keys and ignore late answers', async ({ page, api }) => {
    await connect(page);
    const release = api.hold('Transactions');
    await page.locator('#app-tab-accounts').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#app-tab-transactions')).toBeFocused();
    await expect(page.locator('.app-loading')).toBeVisible();
    await page.keyboard.press('End');
    await expect(page.locator('#app-tab-prices')).toBeFocused();
    release();
    await expect(page.locator('.price-row')).toHaveCount(2);
    await expect(page.locator('.transaction-row')).toHaveCount(0);
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#app-tab-accounts')).toBeFocused();
  });
});

test.describe('new transaction', () => {
  test('validates, balances and saves', async ({ page, api }) => {
    await connect(page);
    await page.getByRole('button', { name: '거래 입력' }).click();
    await expectView(page, 'entry-blank');
    await page.getByRole('button', { name: '거래 저장' }).click();
    await expect(field(page, 'description')).toBeFocused();
    await expectView(page, 'entry-errors');
    await field(page, 'description').pressSequentially('점심 식사');
    await expect(field(page, 'description')).toBeFocused();
    await expect(field(page, 'description')).toHaveValue('점심 식사');
    await fillEntry(page);
    await expect(page.locator('.balance-check')).toHaveClass(/is-balanced/);
    await page.getByRole('button', { name: '내역 추가' }).click();
    await page.getByRole('button', { name: '태그 추가' }).click();
    await field(page, 'tags[0].key').fill('project');
    await field(page, 'tags[0].value').fill('가을');
    await field(page, 'postings[1].memo').fill('카드 결제');
    await expectView(page, 'entry-filled');
    await page.getByRole('button', { name: '내역 3 삭제' }).click();
    const release = api.hold('CreateTransaction');
    await field(page, 'code').press('Control+Enter');
    await expect(page.locator('fieldset.app-fieldset')).toHaveAttribute('disabled');
    await expectView(page, 'entry-saving');
    release();
    await expect(page.getByText('저장 완료')).toBeVisible();
    await expect(field(page, 'description')).toHaveValue('');
    await expectView(page, 'entry-saved');
    expect(api.sent('CreateTransaction')).toHaveLength(1);
    expect(api.sent('CreateTransaction')[0].input).toMatchObject({
      date: '2026-10-26',
      description: '점심 식사',
      tags: [{ key: 'project', value: '가을' }],
      postings: [
        { accountName: '비용:생활:식비', amount: { commodity: 'KRW', value: '12000' } },
        {
          accountName: '자산:예금:생활비 통장',
          amount: { commodity: 'KRW', value: '-12000' },
          memo: '카드 결제',
        },
      ],
    });
  });

  test('locks an unconfirmed save and retries the same request', async ({ page, api }) => {
    await connect(page);
    await openTab(page, '새 거래');
    await fillEntry(page);
    api.override('CreateTransaction', () => 'network-error');
    await page.getByRole('button', { name: '거래 저장' }).click();
    await expect(page.getByText('저장 결과 확인 필요')).toBeVisible();
    await expectView(page, 'entry-unconfirmed');
    await page.getByTestId('nav-settings').click();
    await expect(page.locator('#connection-endpoint')).toBeDisabled();
    await page.getByTestId('nav-back').click();
    api.override('CreateTransaction', () => ({ status: 409 }));
    await page.getByRole('button', { name: '같은 요청으로 결과 확인' }).click();
    await expect(page.getByText('이번 재시도는 거부되었지만')).toBeVisible();
    api.restore('CreateTransaction');
    await page.getByRole('button', { name: '같은 요청으로 결과 확인' }).click();
    await expect(page.getByText('기존 저장 결과를 확인했습니다')).toBeVisible();
    const sent = api.sent('CreateTransaction');
    expect(sent).toHaveLength(3);
    expect(sent[1]).toEqual(sent[0]);
    expect(sent[2]).toEqual(sent[0]);
  });

  test('shows server field errors and unlocks the form', async ({ page, api }) => {
    await connect(page);
    await openTab(page, '새 거래');
    await fillEntry(page);
    api.override('CreateTransaction', () => ({
      body: {
        data: {
          createTransaction: {
            transaction: null,
            idempotency: null,
            errors: [
              {
                path: 'postings[1].accountName',
                code: 'INVALID',
                message: '등록되지 않은 항목입니다.',
              },
            ],
          },
        },
      },
    }));
    await page.getByRole('button', { name: '거래 저장' }).click();
    await expect(page.locator('.field__error')).toContainText('등록되지 않은 항목입니다.');
    await expect(field(page, 'description')).toBeEnabled();
    await expectView(page, 'entry-server-errors');
  });

  test('copies a transaction with its cost', async ({ page }) => {
    await connect(page);
    await openTab(page, '거래');
    await page.locator('.transaction-row').nth(1).click();
    await page.getByRole('button', { name: '거래 복사' }).click();
    await expect(field(page, 'description')).toBeFocused();
    await expect(page.getByLabel('가격', { exact: true })).toHaveValue('225');
    await expectView(page, 'entry-copied');
    await page.getByLabel('가격 방식').selectOption('TOTAL');
    await page.getByLabel('가격', { exact: true }).fill('562.50');
    await expect(page.locator('.balance-check')).toHaveClass(/is-balanced/);
  });

  test('previews and saves a stock trade', async ({ page, api }) => {
    await connect(page);
    await openTab(page, '새 거래');
    await page.getByLabel('거래 종류').selectOption('trade');
    await expectView(page, 'trade-blank');
    await field(page, 'description').fill('Apple 매수');
    await page.getByLabel('종목', { exact: true }).fill('AAPL');
    await page.getByLabel('수량').fill('2');
    await page.getByRole('textbox', { name: '1주당 가격' }).fill('225.5');
    await page.getByLabel('결제 자산').fill('USD');
    await page.getByLabel('주식 계좌').fill('자산:증권:해외 주식 계좌');
    await page.getByLabel('결제 계좌').fill('자산:현금');
    await page.getByLabel('수수료', { exact: true }).fill('1.25');
    await page.getByLabel('수수료 비용 항목').fill('비용:수수료');
    await expect(page.getByText('저장할 내역 미리보기')).toBeVisible();
    await expectView(page, 'trade-preview');
    await page.getByLabel('매매 구분').selectOption('SELL');
    await expect(page.getByText('결제 계좌로 순 입금')).toBeVisible();
    await page.getByRole('button', { name: '거래 저장' }).click();
    await expect(page.getByText('저장 완료')).toBeVisible();
    expect(api.sent('CreateTransaction')[0].input).toMatchObject({
      postings: [
        {
          accountName: '자산:증권:해외 주식 계좌',
          amount: { commodity: 'AAPL', value: '-2' },
          cost: { type: 'UNIT', amount: { commodity: 'USD', value: '225.5' } },
        },
        { accountName: '자산:현금', amount: { commodity: 'USD', value: '449.75' } },
        { accountName: '비용:수수료', amount: { commodity: 'USD', value: '1.25' } },
      ],
    });
  });
});

test.describe('asset search', () => {
  test('finds, links and unlinks an asset name', async ({ page, api }) => {
    await connect(page);
    await openTab(page, '새 거래');
    const posting = page.getByRole('region', { name: '내역 1' });
    await posting.getByRole('button', { name: '종목·통화 검색' }).click();
    const search = posting.getByRole('searchbox');
    await expect(search).toHaveValue('KRW');
    await expect(posting.getByText('일치하는 종목이 없습니다.')).toBeVisible();
    await search.fill('삼성');
    await expect(posting.getByText('검색 결과 1개')).toBeVisible();
    await expectView(page, 'asset-search');
    await posting.getByRole('button', { name: '삼성전자 사용 + 이름 연결' }).click();
    await expect(posting.getByLabel('자산', { exact: true })).toHaveValue('삼성전자');
    expect(api.sent('SetAssetBinding')).toEqual([
      { commodity: 'asset:stock:krx:005930', assetId: 'krx:005930' },
    ]);
    await expectView(page, 'asset-linked');
    await search.press('Escape');
    await expect(search).toHaveCount(0);
    page.once('dialog', (dialog) => void dialog.accept());
    await posting.getByRole('button', { name: '이름 연결 해제' }).click();
    await expect(posting.getByLabel('자산', { exact: true })).toHaveValue('asset:stock:krx:005930');
    await expect(posting.getByText('이름 연결을 해제했습니다.')).toBeVisible();
  });

  test('keeps typing usable when search and linking fail', async ({ page, api }) => {
    api.override('Assets', () => graphqlError('catalog offline'));
    await connect(page);
    await openTab(page, '시세');
    await page.getByRole('button', { name: '종목·통화 검색' }).first().click();
    await expect(page.getByText('검색을 완료하지 못했습니다')).toBeVisible();
    await expectView(page, 'asset-search-failed');
    api.restore('Assets');
    api.override('SetAssetBinding', () => graphqlError('binding refused'));
    await page.getByLabel('종목 이름·코드·거래소').fill('Apple');
    await page.getByRole('button', { name: 'Apple Inc. 사용 + 이름 연결' }).click();
    await expect(page.locator('.field__error')).toContainText('binding refused');
    await page.getByLabel('종목 이름·코드·거래소').fill('EUR');
    await page.getByRole('button', { name: /EUR 입력/ }).click();
    await expect(page.getByLabel('자산', { exact: true })).toHaveValue('EUR');
  });

  test('remembers committed units for the ledger', async ({ page }) => {
    await connect(page);
    await openTab(page, '새 거래');
    const unit = field(page, 'postings[0].amount.commodity');
    await unit.fill('MY-POINTS');
    await unit.blur();
    await expect(page.locator('datalist option[value="MY-POINTS"]').first()).toBeAttached();
    await expect
      .poll(() =>
        page.evaluate(() =>
          Object.keys(localStorage)
            .filter((key) => key.startsWith('hledger.asset-units.v1.'))
            .map((key) => localStorage.getItem(key)),
        ),
      )
      .toEqual([expect.stringContaining('MY-POINTS')]);
  });
});

test.describe('books', () => {
  test('turns on in settings and lists copies', async ({ page }) => {
    await connect(page);
    await expect(page.locator('#app-tab-books')).toHaveCount(0);
    await page.getByTestId('nav-settings').click();
    await page.getByRole('button', { name: '책 기능 켜기' }).click();
    await expect(page.getByRole('button', { name: '책 기능 끄기' })).toBeVisible();
    await expectView(page, 'books-enabled');
    await page.getByTestId('nav-back').click();
    await openTab(page, '책');
    await expect(page.getByRole('article')).toHaveCount(2);
    await expectView(page, 'books');
    await page.getByLabel('보유 상태').selectOption('SOLD');
    await expect(page.getByRole('article')).toHaveCount(1);
  });

  test('looks up and purchases a copy', async ({ page, api }) => {
    await openBooks(page, api);
    await page.getByLabel('구입 금액 (장부가액)').fill('15000');
    await page.getByLabel('결제 계좌').fill('자산:예금:생활비 통장');
    await page.getByLabel('책 제목').fill('마틸다');
    await page.getByLabel('ISBN', { exact: true }).fill('123');
    await page.getByRole('button', { name: '한 권 구입 기록' }).click();
    await expect(page.getByText('유효한 ISBN-10 또는 ISBN-13을 입력해 주세요.')).toBeVisible();
    await page.getByLabel('ISBN', { exact: true }).fill('9780140328721');
    await page.getByRole('button', { name: '책 정보 다시 찾기' }).click();
    await expect(page.getByLabel('저자 (선택)')).toHaveValue('Roald Dahl; Quentin Blake');
    await expect(page.getByLabel('책 제목')).toHaveValue('마틸다');
    await expect(page.locator('form img')).toHaveCount(0);
    await expectView(page, 'book-lookup');
    await page.getByRole('button', { name: '한 권 구입 기록' }).click();
    await expect(page.getByText('책 기록을 원장에 저장했습니다.')).toBeVisible();
    await expect(page.getByRole('article')).toHaveCount(3);
    expect(api.sent('PurchaseBook')[0].input).toMatchObject({
      authors: ['Roald Dahl', 'Quentin Blake'],
      purchasePrice: { commodity: 'KRW', value: '15000' },
    });
    expect(
      await page.evaluate(() =>
        Object.keys(localStorage).filter((key) => key.startsWith('hledger.book-request:')),
      ),
    ).toEqual([]);
  });

  test('previews and records a sale', async ({ page, api }) => {
    await openBooks(page, api);
    await page.getByRole('button', { name: '이 책 판매·폐기' }).click();
    await page.getByLabel(/^판매 금액/).fill('20000');
    await page.getByLabel('판매 수수료').fill('500');
    await page.getByLabel('판매대금 입금 계좌').fill('자산:현금');
    await expect(page.getByText('판매대금 순 입금')).toBeVisible();
    await expectView(page, 'book-sale');
    await page.getByLabel('처분 구분').selectOption('DISCARD');
    await expect(page.getByLabel('판매 수수료')).toHaveCount(0);
    await expectView(page, 'book-discard');
    await page.getByLabel('처분 구분').selectOption('SELL');
    await page.getByRole('button', { name: '판매 기록' }).click();
    await expect(page.getByText('책 기록을 원장에 저장했습니다.')).toBeVisible();
    await expect(page.getByRole('button', { name: '이 책 판매·폐기' })).toHaveCount(0);
  });

  test('recovers an unconfirmed purchase after a reload', async ({ page, api }) => {
    await openBooks(page, api);
    api.override('PurchaseBook', () => 'network-error');
    await page.getByLabel('ISBN', { exact: true }).fill('9780140328721');
    await page.getByLabel('책 제목').fill('Matilda');
    await page.getByLabel('구입 금액 (장부가액)').fill('15000');
    await page.getByLabel('결제 계좌').fill('자산:현금');
    await page.getByRole('button', { name: '한 권 구입 기록' }).click();
    await expect(page.getByText('책 요청 결과 확인 필요')).toBeVisible();
    await expectView(page, 'book-unconfirmed');
    await connect(page);
    await expect(page.getByText('책 요청 결과 확인 필요')).toBeVisible();
    await page.getByRole('button', { name: '저장 결과만 확인' }).click();
    await expect.poll(() => api.sent('BookRequestStatus')).toHaveLength(1);
    await expect(page.getByText('책 요청 결과 확인 필요')).toBeVisible();
    api.restore('PurchaseBook');
    await openTab(page, '책');
    await page.getByRole('button', { name: '같은 요청으로 결과 확인' }).click();
    await expect(page.getByText('책 기록을 원장에 저장했습니다.')).toBeVisible();
    const sent = api.sent('PurchaseBook');
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
  });
});
