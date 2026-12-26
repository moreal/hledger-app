import type { Page } from '@playwright/test';
import type {
  AccountsQuery,
  AssetBindingsQuery,
  AssetsQuery,
  BookMetadataQuery,
  BooksQuery,
  HealthQuery,
  LedgerFeaturesQuery,
  PricesQuery,
  PurchaseBookInput,
  DisposeBookInput,
  CreateTransactionInput,
  TransactionsQuery,
} from '../../../../packages/client/index';

export const endpoint = 'http://127.0.0.1:4000/graphql';
export const ledgerId = 'visual-ledger';

type Account = NonNullable<AccountsQuery['accounts']>['edges'][number]['node'];
type Transaction = NonNullable<TransactionsQuery['transactions']>['edges'][number]['node'];
type Price = NonNullable<PricesQuery['prices']>['edges'][number]['node'];
type Asset = NonNullable<AssetsQuery['assets']>['items'][number];
type Binding = NonNullable<AssetBindingsQuery['assetBindings']>[number];
type Book = NonNullable<BooksQuery['books']>[number];
type Variables = Record<string, unknown>;
type Reply = { status?: number; body?: unknown } | 'network-error';
type Handler = (variables: Variables) => Reply;

const krw = (value: string) => ({ commodity: 'KRW', value });

function account(
  fullName: string,
  balances: Account['balances'],
  transactionCount: number,
): Account {
  const segments = fullName.split(':');
  return {
    id: `account-${fullName}`,
    name: segments.at(-1)!,
    fullName,
    parentId: segments.length > 1 ? `account-${segments.slice(0, -1).join(':')}` : null,
    depth: segments.length,
    transactionCount,
    lastPostedDate: transactionCount ? '2026-10-25' : null,
    tags: [],
    balances,
  };
}
const accounts = [
  account('자산:예금:생활비 통장', [krw('3482150')], 128),
  account(
    '자산:증권:해외 주식 계좌',
    [
      { commodity: 'asset:stock:nasdaq:AAPL', value: '12.5' },
      { commodity: 'USD', value: '1204.87' },
    ],
    17,
  ),
  account('비용:생활:식비', [krw('412300')], 41),
  account('비용:배움:온라인 강의와 자료 구독', [krw('0')], 0),
  account('수입:급여', [krw('-4200000')], 10),
  account('자본:기초잔액', [krw('-1000000')], 1),
];

function transaction(
  id: string,
  date: string,
  description: string,
  postings: [string, { commodity: string; value: string }, string?][],
  extra: Partial<Transaction> = {},
): Transaction {
  return {
    id,
    date,
    description,
    code: null,
    status: 'CLEARED',
    createdAt: null,
    source: 'HLEDGER',
    tags: [],
    postings: postings.map(([accountName, amount, memo]) => ({
      accountId: `account-${accountName}`,
      accountName,
      memo: memo ?? null,
      amount,
      cost: null,
    })),
    ...extra,
  };
}
const transactions = [
  transaction(
    'tx-1',
    '2026-10-25',
    '동네 카페',
    [
      ['비용:생활:식비', krw('6500'), '아이스 라떼'],
      ['자산:예금:생활비 통장', krw('-6500')],
    ],
    {
      code: 'R-1025',
      status: 'PENDING',
      source: 'APP',
      createdAt: '2026-10-25T03:20:00Z',
      tags: [
        { key: 'project', value: '가을' },
        { key: 'receipt', value: '보관' },
      ],
    },
  ),
  {
    ...transaction('tx-2', '2026-10-21', 'Apple 매수', [
      ['자산:증권:해외 주식 계좌', { commodity: 'asset:stock:nasdaq:AAPL', value: '2.5' }],
      ['자산:증권:해외 주식 계좌', { commodity: 'USD', value: '-562.50' }],
    ]),
    postings: [
      {
        accountId: 'account-자산:증권:해외 주식 계좌',
        accountName: '자산:증권:해외 주식 계좌',
        memo: null,
        amount: { commodity: 'asset:stock:nasdaq:AAPL', value: '2.5' },
        cost: { type: 'UNIT', amount: { commodity: 'USD', value: '225' } },
      },
      {
        accountId: 'account-자산:증권:해외 주식 계좌',
        accountName: '자산:증권:해외 주식 계좌',
        memo: null,
        amount: { commodity: 'USD', value: '-562.50' },
        cost: null,
      },
    ],
  } satisfies Transaction,
  transaction(
    'tx-3',
    '2026-10-10',
    '10월 급여',
    [
      ['자산:예금:생활비 통장', krw('4200000')],
      ['수입:급여', krw('-4200000')],
    ],
    { status: 'UNMARKED' },
  ),
];
const olderTransactions = [
  transaction('tx-4', '2026-10-02', '온라인 서점', [
    ['비용:배움:온라인 강의와 자료 구독', krw('18000')],
    ['자산:예금:생활비 통장', krw('-18000')],
  ]),
];
const prices: Price[] = [
  { commodity: 'USD', quoteCommodity: 'KRW', date: '2026-10-24', rate: '1350.25', source: 'P' },
  {
    commodity: 'asset:stock:nasdaq:AAPL',
    quoteCommodity: 'USD',
    date: '2026-10-24',
    rate: '225',
    source: null,
  },
];
const asset = (overrides: Partial<Asset>): Asset => ({
  id: 'nasdaq:AAPL',
  symbol: 'AAPL',
  name: 'Apple Inc.',
  exchange: 'NASDAQ',
  kind: 'STOCK',
  isin: 'US0378331005',
  source: 'nasdaq',
  sourceUrl: 'https://www.nasdaq.com/',
  asOf: '2026-10-23',
  iconText: 'AP',
  iconUrl: null,
  ...overrides,
});
export const samsung = asset({
  id: 'krx:005930',
  symbol: '005930',
  name: '삼성전자',
  exchange: 'KOSPI',
  isin: 'KR7005930003',
  source: 'krx',
  sourceUrl: '',
  iconText: '삼성',
});
const books: Book[] = [
  {
    id: 'a'.repeat(20),
    commodity: `asset:book:${'a'.repeat(20)}`,
    isbn: '9780306406157',
    title: '조용한 장부의 기술',
    authors: ['김가상', '이예시'],
    coverUrl: 'https://covers.openlibrary.org/b/id/123-L.jpg?default=false',
    purchaseDate: '2026-10-02',
    status: 'HELD',
    disposalDate: null,
    assetAccount: 'assets:books',
    purchasePrice: krw('18000'),
    saleProceeds: null,
    realizedGain: null,
  },
  {
    id: 'b'.repeat(20),
    commodity: `asset:book:${'b'.repeat(20)}`,
    isbn: '9780140328721',
    title: 'Matilda',
    authors: ['Roald Dahl'],
    coverUrl: null,
    purchaseDate: '2026-08-11',
    status: 'SOLD',
    disposalDate: '2026-10-05',
    assetAccount: 'assets:books',
    purchasePrice: krw('12000'),
    saleProceeds: krw('9000'),
    realizedGain: krw('-3500'),
  },
];

const list = <T>(nodes: readonly T[], endCursor: string | null = null) => ({
  edges: nodes.map((node, index) => ({ cursor: `cursor-${index}`, node })),
  pageInfo: { hasNextPage: endCursor !== null, endCursor },
  limit: 50,
  totalEstimate: nodes.length,
});
const data = (value: unknown): Reply => ({ body: { data: value } });
export const graphqlError = (message: string, code = 'INTERNAL'): Reply => ({
  body: { data: null, errors: [{ message, extensions: { code, requestId: 'req-visual' } }] },
});

export function createLedgerApi() {
  const requests: { operation: string; variables: Variables }[] = [];
  const overrides = new Map<string, Handler>();
  const gates = new Map<string, Promise<void>>();
  let bindings: Binding[] = [
    {
      commodity: 'asset:stock:nasdaq:AAPL',
      updatedAt: '2026-10-23T00:00:00Z',
      asset: asset({}),
    },
  ];
  let shelf = [...books];
  let booksEnabled = false;
  let booksVersion = 1;
  const feature = (): NonNullable<LedgerFeaturesQuery['ledgerFeatures']>['books'] => ({
    moduleId: 'books',
    version: booksVersion,
    migrationVersion: 1,
    enabled: booksEnabled,
    migratedExistingData: false,
    canRead: booksEnabled,
    canWrite: booksEnabled,
    canLookupMetadata: booksEnabled,
    canRecover: true,
  });

  const handlers: Record<string, Handler> = {
    Health: () =>
      data({
        health: {
          status: 'OK',
          timestamp: '2026-10-26T00:41:00Z',
          version: '0.1.0',
          indexerLagSeconds: 3,
          connectionStatus: 'CONNECTED',
          lastSuccessfulSyncAt: '2026-10-26T00:40:00Z',
          details: { ledgerId },
        },
      } satisfies HealthQuery),
    Accounts: ({ filter }) => {
      const query = (filter as { query?: string }).query ?? '';
      return data({
        accounts: list(accounts.filter((item) => item.fullName.includes(query))),
      } satisfies AccountsQuery);
    },
    Transactions: ({ filter, after }) => {
      const query = (filter as { query?: string }).query ?? '';
      if (after === 'older') return data({ transactions: list(olderTransactions) });
      const matching = transactions.filter((item) => item.description.includes(query));
      return data({ transactions: list(matching, query ? null : 'older') });
    },
    AccountTransactions: ({ id }) => {
      const selected = accounts.find((item) => item.id === id);
      if (!selected) return data({ account: null });
      const { balances, ...rest } = selected;
      return data({
        account: {
          ...rest,
          opening: [krw('1000000')],
          movements: balances,
          transactions: list(
            transactions.filter((item) =>
              item.postings.some((posting) => posting.accountName === selected.fullName),
            ),
          ),
        },
      });
    },
    Prices: ({ filter }) => {
      const { commodity } = filter as { commodity?: string };
      return data({
        prices: list(prices.filter((price) => !commodity || price.commodity === commodity)),
      } satisfies PricesQuery);
    },
    Assets: ({ query }) =>
      data({
        assets: {
          items: [asset({}), samsung].filter((item) =>
            `${item.name} ${item.symbol}`.includes(String(query)),
          ),
          providers: [
            { provider: 'nasdaq', status: 'READY', updatedAt: '2026-10-23', message: null },
            { provider: 'krx', status: 'STALE', updatedAt: null, message: '어제 자료' },
          ],
        },
      } satisfies AssetsQuery),
    AssetBindings: () => data({ assetBindings: bindings } satisfies AssetBindingsQuery),
    SetAssetBinding: ({ commodity, assetId }) => {
      bindings = bindings.filter((binding) => binding.commodity !== commodity);
      const selected = [asset({}), samsung].find((item) => item.id === assetId);
      const binding = selected
        ? { commodity: String(commodity), updatedAt: '2026-10-26T00:41:00Z', asset: selected }
        : null;
      if (binding) bindings = [...bindings, binding];
      return data({ setAssetBinding: { commodity, binding } });
    },
    CreateTransaction: (variables) => {
      const input = variables.input as CreateTransactionInput;
      return data({
        createTransaction: {
          transaction: {
            ...transaction(
              'tx-new',
              input.date,
              input.description,
              input.postings.map((posting) => [
                posting.accountName,
                posting.amount,
                posting.memo ?? undefined,
              ]),
            ),
            tags: input.tags ?? [],
          },
          idempotency: { key: input.idempotencyKey, replayed: replayed(input.idempotencyKey) },
          errors: [],
        },
      });
    },
    LedgerFeatures: () => data({ ledgerFeatures: { ledgerId, books: feature() } }),
    SetBooksEnabled: ({ enabled }) => {
      booksEnabled = Boolean(enabled);
      booksVersion++;
      return data({ setBooksEnabled: { feature: feature(), errors: [] } });
    },
    Books: () => data({ books: shelf } satisfies BooksQuery),
    BookMetadata: ({ isbn }) =>
      data({
        bookMetadata: {
          status: 'FOUND',
          message: null,
          book: {
            isbn: String(isbn),
            title: 'Matilda',
            authors: ['Roald Dahl', 'Quentin Blake'],
            coverUrl: 'https://covers.openlibrary.org/b/id/456-L.jpg?default=false',
            coverSource: 'Open Library',
            coverSourceUrl: 'https://openlibrary.org/works/OL45804W',
            sourceUrl: 'https://openlibrary.org/isbn/9780140328721',
            attribution: 'Open Library',
          },
        },
      } satisfies BookMetadataQuery),
    PurchaseBook: (variables) => {
      const input = variables.input as PurchaseBookInput;
      const id = 'c'.repeat(20);
      const book: Book = {
        id,
        commodity: `asset:book:${id}`,
        isbn: input.isbn,
        title: input.title,
        authors: [...(input.authors ?? [])],
        coverUrl: input.coverUrl ?? null,
        purchaseDate: input.date,
        status: 'HELD',
        disposalDate: null,
        assetAccount: input.assetAccount,
        purchasePrice: input.purchasePrice,
        saleProceeds: null,
        realizedGain: null,
      };
      shelf = [book, ...shelf];
      return data({
        purchaseBook: {
          book,
          idempotency: { key: input.idempotencyKey, replayed: false },
          errors: [],
        },
      });
    },
    DisposeBook: (variables) => {
      const input = variables.input as DisposeBookInput;
      const held = shelf.find((book) => book.id === input.copyId)!;
      const book: Book = {
        ...held,
        status: input.kind === 'SELL' ? 'SOLD' : 'DISCARDED',
        disposalDate: input.date,
        saleProceeds: input.saleProceeds ?? krw('0'),
        realizedGain: krw('1500'),
      };
      shelf = shelf.map((item) => (item.id === book.id ? book : item));
      return data({
        disposeBook: {
          book,
          idempotency: { key: input.idempotencyKey, replayed: false },
          errors: [],
        },
      });
    },
    BookRequestStatus: () =>
      data({ bookRequestStatus: { status: 'UNKNOWN', book: null, idempotency: null } }),
  };

  function replayed(key: string) {
    return (
      sent('CreateTransaction').filter(
        (variables) => (variables.input as CreateTransactionInput).idempotencyKey === key,
      ).length > 1
    );
  }
  function sent(operation: string): Variables[] {
    return requests
      .filter((request) => request.operation === operation)
      .map((request) => request.variables);
  }

  return {
    sent,
    override(operation: string, handler: Handler) {
      overrides.set(operation, handler);
    },
    restore(operation: string) {
      overrides.delete(operation);
    },
    hold(operation: string): () => void {
      let open = () => {};
      gates.set(operation, new Promise((resolve) => (open = resolve)));
      return () => {
        gates.delete(operation);
        open();
      };
    },
    enableBooks() {
      booksEnabled = true;
    },
    async install(page: Page) {
      await page.route(endpoint, async (route) => {
        const { query, variables } = route.request().postDataJSON() as {
          query: string;
          variables: Variables;
        };
        const operation = /(?:query|mutation)\s+(\w+)/.exec(query)![1];
        requests.push({ operation, variables });
        await gates.get(operation);
        const reply = (overrides.get(operation) ?? handlers[operation])(variables);
        if (reply === 'network-error') return route.abort();
        await route.fulfill({
          status: reply.status ?? 200,
          headers: { 'access-control-allow-origin': '*' },
          contentType: 'application/json',
          body: JSON.stringify(reply.body ?? {}),
        });
      });
    },
  };
}
export type LedgerApi = ReturnType<typeof createLedgerApi>;
