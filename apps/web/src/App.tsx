import type { MessageDescriptor } from '@lingui/core';
import type { ComponentProps } from '@solidjs/web';
import { createEffect, createMemo, createSignal, For, Show } from 'solid-js';
import {
  createLedgerClient,
  LedgerTransportError,
  addDecimals,
  previousDate,
  newIdempotencyKey,
  type AccountsQuery,
  type AccountTransactionsQuery,
  type TransactionsQuery,
  type PricesQuery,
  type HealthQuery,
  type CreateTransactionInput,
} from '../../../packages/client/index';
import {
  AccountRow,
  AssetIdentity,
  AssetMetadataProvider,
  Badge,
  Button,
  Field,
  Icon,
  Money,
  Notice,
  TransactionRow,
  type IconName,
} from '../../../packages/ui-web/src/index';
import { AssetUnitField, useAssetUnitSuggestions } from './AssetUnitField';
import {
  buildTradePostings,
  arePostingsBalanced,
  sumPostingsAtCost,
} from '../../../packages/domain/src/trade';
import { TradeFields, blankTrade } from './TradeFields';
import { BookModuleHost } from './book-module';
import './app.css';
import { activateLocale, type AppLocale } from '../../../packages/i18n/src/index';
import {
  formatTradeValidation,
  translate,
  translateError,
  useLingui,
} from '../../../packages/i18n/src/solid';
import { persistLocale } from './locale';

type Account = NonNullable<AccountsQuery['accounts']>['edges'][number]['node'];
type Transaction = NonNullable<TransactionsQuery['transactions']>['edges'][number]['node'];
type Price = NonNullable<PricesQuery['prices']>['edges'][number]['node'];
type AccountDetail = NonNullable<AccountTransactionsQuery['account']>;
type Page = { hasNextPage: boolean; endCursor?: string | null };
type LocalMessage = string | MessageDescriptor | { tradeCause: unknown };
type UiError = LocalMessage | { cause: unknown };
function localMessage(message: LocalMessage): string {
  return typeof message === 'string'
    ? message
    : 'tradeCause' in message
      ? formatTradeValidation(message.tradeCause)
      : translate(message);
}
type RemotePage<T, M = undefined> = {
  rows?: T[];
  page?: Page;
  meta?: M;
  error?: UiError;
  stale?: boolean;
};
type Config = { endpoint: string; token: string; ledgerId: string };
const tabs: { id: Screen; label: { id: string; message: string }; icon: IconName }[] = [
  { id: 'accounts', label: /* i18n */ { id: 'nav.accounts', message: '항목' }, icon: 'accounts' },
  {
    id: 'transactions',
    label: /* i18n */ { id: 'nav.transactions', message: '거래' },
    icon: 'transactions',
  },
  { id: 'entry', label: /* i18n */ { id: 'nav.newTransaction', message: '새 거래' }, icon: 'plus' },
  { id: 'prices', label: /* i18n */ { id: 'nav.prices', message: '시세' }, icon: 'prices' },
  { id: 'books', label: /* i18n */ { id: 'nav.books', message: '책' }, icon: 'layers' },
];
type Screen = 'accounts' | 'transactions' | 'entry' | 'prices' | 'books';
const copy = {
  books: [
    /* i18n */ { id: 'title.books', message: '내 책' },
    /* i18n */ {
      id: 'description.books',
      message: '같은 ISBN의 책도 한 권씩 구입 금액과 보유 상태를 관리합니다.',
    },
  ],
  accounts: [
    /* i18n */ { id: 'title.accounts', message: '내 항목' },
    /* i18n */ { id: 'description.accounts', message: '항목의 흐름과 자산별 잔액을 살펴보세요.' },
  ],
  transactions: [
    /* i18n */ { id: 'web.title.transactions', message: '거래 내역' },
    /* i18n */ {
      id: 'description.transactions',
      message: '원장에 기록된 거래와 항목별 내역을 확인합니다.',
    },
  ],
  entry: [
    /* i18n */ { id: 'title.entry', message: '새 거래' },
    /* i18n */ {
      id: 'description.entry',
      message: '돈이 오간 항목과 금액을 적어 거래를 기록합니다.',
    },
  ],
  prices: [
    /* i18n */ { id: 'title.prices', message: '시세' },
    /* i18n */ { id: 'description.prices', message: '원장에 기록된 자산별 기준 시세입니다.' },
  ],
};
const connectionMessages: Record<string, { id: string; message: string }> = {
  'http 또는 https로 시작하는 서버 주소를 입력해 주세요.': /* i18n */ {
    id: 'web.connection.error.1',
    message: 'http 또는 https로 시작하는 서버 주소를 입력해 주세요.',
  },
  '서버에 설정한 접근 토큰을 입력해 주세요.': /* i18n */ {
    id: 'web.connection.error.2',
    message: '서버에 설정한 접근 토큰을 입력해 주세요.',
  },
  '진행 중인 저장 요청이 끝난 뒤 다시 연결해 주세요.': /* i18n */ {
    id: 'web.connection.error.3',
    message: '진행 중인 저장 요청이 끝난 뒤 다시 연결해 주세요.',
  },
  '저장 결과를 확인하는 동안에는 기존 서버 주소를 유지해 주세요.': /* i18n */ {
    id: 'web.connection.error.4',
    message: '저장 결과를 확인하는 동안에는 기존 서버 주소를 유지해 주세요.',
  },
  '원장 접근 권한을 확인하지 못했습니다. 서버 주소와 접근 토큰을 확인해 주세요.': /* i18n */ {
    id: 'web.connection.error.5',
    message: '원장 접근 권한을 확인하지 못했습니다. 서버 주소와 접근 토큰을 확인해 주세요.',
  },
  '기존 요청의 원장과 다릅니다. 원래 원장에 다시 연결해야 저장 결과를 확인할 수 있습니다.':
    /* i18n */ {
      id: 'web.connection.error.6',
      message:
        '기존 요청의 원장과 다릅니다. 원래 원장에 다시 연결해야 저장 결과를 확인할 수 있습니다.',
    },
  '연결 원장이 바뀌어 새 거래 입력을 비웠습니다.': /* i18n */ {
    id: 'web.connection.error.7',
    message: '연결 원장이 바뀌어 새 거래 입력을 비웠습니다.',
  },
  '연결 상태를 읽지 못했습니다.': /* i18n */ {
    id: 'web.connection.error.8',
    message: '연결 상태를 읽지 못했습니다.',
  },
};
const accountGroupNoun = (name: string) =>
  translate(
    /^(assets?|자산)$/i.test(name)
      ? /* i18n */ { id: 'accounts.group.accounts', message: '계좌' }
      : /^(income|revenues?|expenses?|수익|수입|비용|지출)$/i.test(name)
        ? /* i18n */ { id: 'accounts.group.categories', message: '분류' }
        : /* i18n */ { id: 'accounts.group.items', message: '항목' },
  );
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const monthStart = () => `${today().slice(0, 7)}-01`;
const decimal = /^-?[0-9]+(?:\.[0-9]+)?$/;
function displayError(error: UiError): string {
  if (typeof error !== 'string' && !('cause' in error)) return localMessage(error);
  const cause = typeof error === 'string' ? error : error.cause;
  const message = cause instanceof Error ? cause.message : typeof cause === 'string' ? cause : '';
  return connectionMessages[message]
    ? translate(connectionMessages[message])
    : typeof cause === 'string'
      ? cause
      : translateError(cause);
}
function graphqlMessage(
  errors?: readonly { message: string; extensions?: Record<string, unknown> }[],
) {
  return errors
    ?.map(
      (error) =>
        `${error.message}${error.extensions?.requestId ? ` (${String(error.extensions.requestId)})` : ''}`,
    )
    .join(' · ');
}
function cursorError(errors?: readonly { extensions?: Record<string, unknown> }[]) {
  return errors?.some((error) => error.extensions?.code === 'INVALID_CURSOR') ?? false;
}
function savedEndpoint() {
  try {
    return localStorage.getItem('hledger.endpoint') || 'http://127.0.0.1:4000/graphql';
  } catch {
    return 'http://127.0.0.1:4000/graphql';
  }
}
type Loader<T, M> = (after?: string) => Promise<RemotePage<T, M>>;
function usePaged<T, M = undefined>(
  loader: () => Loader<T, M>,
  revision: () => number,
  enabled: () => boolean,
) {
  const [loaded, setLoaded] = createSignal<{ loader?: Loader<T, M>; page: RemotePage<T, M> }>({
    page: {},
  });
  const [busy, setBusy] = createSignal(false);
  const [reload, setReload] = createSignal(0);
  let generation = 0;
  let requesting = false;
  async function load(loader: Loader<T, M>, after: string | undefined, serial: number) {
    requesting = true;
    setBusy(true);
    try {
      const result = await loader(after);
      if (serial !== generation) return;
      setLoaded(({ page: old }) => ({
        loader,
        page: {
          ...result,
          rows: result.rows
            ? after
              ? [...(old.rows ?? []), ...result.rows]
              : result.rows
            : old.rows,
          page: result.page ?? old.page,
          meta: result.meta ?? old.meta,
        },
      }));
    } catch (error) {
      if (serial === generation)
        setLoaded((old) => ({ loader, page: { ...old.page, error: { cause: error } } }));
    } finally {
      if (serial === generation) {
        requesting = false;
        setBusy(false);
      }
    }
  }
  createEffect(
    () => ({ loader: loader(), enabled: enabled(), revision: revision(), reload: reload() }),
    ({ loader, enabled }) => {
      const serial = ++generation;
      setLoaded((old) => ({
        loader,
        page: old.loader === loader ? { ...old.page, error: undefined, stale: false } : {},
      }));
      requesting = false;
      setBusy(false);
      if (enabled) void load(loader, undefined, serial);
      return () => {
        generation++;
      };
    },
  );
  const current = (): RemotePage<T, M> =>
    enabled() && loaded().loader === loader() ? loaded().page : {};
  return {
    get rows() {
      return current().rows;
    },
    get page() {
      return current().page;
    },
    get meta() {
      return current().meta;
    },
    get error() {
      return current().error;
    },
    get stale() {
      return current().stale;
    },
    get loading() {
      return enabled() && (busy() || loaded().loader !== loader());
    },
    restart: () => {
      setReload((n) => n + 1);
    },
    more: () => {
      const { stale, page } = current();
      if (!requesting && !stale && page?.hasNextPage && page.endCursor)
        void load(loader(), page.endCursor, generation);
    },
  };
}
function MoreButton(props: { loading: boolean; stale?: boolean; page?: Page; more: () => void }) {
  const { _ } = useLingui();
  return (
    <Show when={props.page?.hasNextPage}>
      <div class="app-more">
        <Button variant="secondary" disabled={props.loading || props.stale} onClick={props.more}>
          {props.loading
            ? _(/* i18n */ { id: 'web.forms.App.10', message: '읽는 중…' })
            : _(/* i18n */ { id: 'web.forms.App.11', message: '더 불러오기' })}
        </Button>
      </div>
    </Show>
  );
}
function Empty(props: { title?: string; children?: ComponentProps<'p'>['children'] }) {
  const { _ } = useLingui();
  return (
    <div class="empty-state">
      <span class="empty-glyph">
        <Icon name="layers" />
      </span>
      <h4>
        {props.title ??
          _(/* i18n */ { id: 'web.forms.App.164', message: '표시할 기록이 없습니다' })}
      </h4>
      <p>
        {props.children ??
          _(
            /* i18n */ {
              id: 'web.forms.App.1',
              message: '기간이나 검색 조건을 바꾸어 다시 확인해 보세요.',
            },
          )}
      </p>
    </div>
  );
}
function RemoteStatus(props: {
  loading: boolean;
  error?: UiError;
  stale?: boolean;
  restart: () => void;
  count: number;
}) {
  const { _ } = useLingui();
  return (
    <>
      {props.error && (
        <div class="app-error">
          <Notice
            tone="danger"
            title={
              props.stale
                ? _(
                    /* i18n */ {
                      id: 'web.remote.1',
                      message: '원장이 변경되어 목록을 다시 읽어야 합니다',
                    },
                  )
                : _(/* i18n */ { id: 'web.remote.2', message: '자료를 모두 불러오지 못했습니다' })
            }
          >
            {displayError(props.error)}
            {props.count > 0 &&
              _(
                /* i18n */ {
                  id: 'web.remote.3',
                  message: ' 현재까지 읽은 결과는 아래에 남아 있습니다.',
                },
              )}
          </Notice>
          <Button variant="secondary" onClick={props.restart}>
            {props.stale
              ? _(/* i18n */ { id: 'web.remote.4', message: '처음부터 다시 읽기' })
              : _(/* i18n */ { id: 'web.remote.5', message: '다시 시도' })}
          </Button>
        </div>
      )}
      {props.loading && (
        <p class="app-loading" role="status">
          {_(/* i18n */ { id: 'web.remote.loading', message: '원장을 읽고 있습니다…' })}
        </p>
      )}
    </>
  );
}
function Amounts(props: { values: readonly { value: string; commodity: string }[] }) {
  return (
    <>
      <For each={props.values} keyed={false}>
        {(amount) => <Money {...amount()} />}
      </For>
    </>
  );
}

export function App() {
  const { _, locale } = useLingui();
  function selectLocale(next: AppLocale) {
    activateLocale(next);
    persistLocale(next);
  }

  const [config, setConfig] = createSignal<Config | null>(null);
  const [endpoint, setEndpoint] = createSignal(savedEndpoint());
  const [token, setToken] = createSignal('');
  const [settings, setSettings] = createSignal(false);
  let settingsReturnFocus: HTMLElement | null = null;
  const [connectionError, setConnectionError] = createSignal<UiError>('');
  const [connecting, setConnecting] = createSignal(false);
  let connectionAttempt = 0;
  const [screen, setScreen] = createSignal<Screen>('accounts');
  const [bookPending, setBookPending] = createSignal(false);
  const [booksTarget, setBooksTarget] = createSignal<HTMLElement>();
  const [booksEnabled, setBooksEnabled] = createSignal(false);
  const visibleTabs = () => tabs.filter((tab) => tab.id !== 'books' || booksEnabled());
  const [revision, setRevision] = createSignal(0);
  const [health, setHealth] = createSignal<HealthQuery['health']>();
  const [healthError, setHealthError] = createSignal<UiError>('');
  const [healthBusy, setHealthBusy] = createSignal(false);
  const [accountQuery, setAccountQuery] = createSignal('');
  const [selectedAccount, setSelectedAccount] = createSignal<string>('');
  const [query, setQuery] = createSignal('');
  const [from, setFrom] = createSignal(monthStart());
  const [to, setTo] = createSignal(today());
  const [accountId, setAccountId] = createSignal('');
  const [subaccounts, setSubaccounts] = createSignal(false);
  const [tagKey, setTagKey] = createSignal('');
  const [tagValue, setTagValue] = createSignal('');
  const [commodity, setCommodity] = createSignal('');
  const [quoteCommodity, setQuoteCommodity] = createSignal('');
  const [selectedTransaction, setSelectedTransaction] = createSignal('');
  const [feedback, setFeedback] = createSignal<LocalMessage>('');
  const [entry, setEntry] = createSignal(blankEntry());
  const [entryMode, setEntryMode] = createSignal<'normal' | 'trade'>('normal');
  const [trade, setTrade] = createSignal(blankTrade());
  const [entryErrors, setEntryErrors] = createSignal<Record<string, LocalMessage>>({});
  const [saving, setSaving] = createSignal(false);
  const [pending, setPending] = createSignal<CreateTransactionInput | null>(null);
  const [saveMessage, setSaveMessageValue] = createSignal<LocalMessage>('');
  const [saveTransportError, setSaveTransportError] = createSignal<{ cause: unknown } | null>(null);
  function setSaveMessage(message: LocalMessage) {
    setSaveMessageValue(message);
    setSaveTransportError(null);
  }
  const [saveSuccess, setSaveSuccess] = createSignal(false);
  let saveBusy = false;
  const client = createMemo(() => {
    const current = config();
    return current && createLedgerClient(current);
  });
  const connected = () => client() !== null;
  const invalidDates = () => Boolean(from() && to() && from() > to());
  const filter = createMemo(() => ({
    ...(query().trim() ? { query: query().trim() } : {}),
    ...(from() ? { from: from() } : {}),
    ...(to() ? { to: to() } : {}),
    ...(accountId() ? { accountId: accountId() } : {}),
    includeSubaccounts: subaccounts(),
    ...(tagKey() ? { tags: [{ key: tagKey(), value: tagValue() }] } : {}),
  }));
  const accountsLoader = createMemo(() => {
    const ledger = client();
    const search = accountQuery().trim();
    const asOf = to() || undefined;
    const includeSubaccounts = subaccounts();
    return async (after?: string): Promise<RemotePage<Account>> => {
      if (!ledger) return {};
      const result = await ledger.accounts({
        first: 100,
        after,
        filter: { includeEmpty: true, ...(search ? { query: search } : {}) },
        asOf,
        includeSubaccounts,
      });
      const value = result.data?.accounts;
      return {
        rows: value?.edges.map((edge) => edge.node),
        page: value?.pageInfo,
        error: graphqlMessage(result.errors),
        stale: cursorError(result.errors),
      };
    };
  });
  const accounts = usePaged(
    accountsLoader,
    revision,
    createMemo(() => connected() && !invalidDates()),
  );
  const transactionLoader = createMemo(() => {
    const ledger = client();
    const id = accountId();
    const criteria = filter();
    const start = from();
    const end = to();
    const includeSubaccounts = subaccounts();
    return async (after?: string): Promise<RemotePage<Transaction, AccountDetail>> => {
      if (!ledger) return {};
      if (id) {
        const result = await ledger.accountTransactions({
          id,
          filter: criteria,
          first: 50,
          after,
          from: start || undefined,
          to: end || undefined,
          asOf: start && start !== '0001-01-01' ? previousDate(start) : undefined,
          includeSubaccounts,
        });
        const detail = result.data?.account;
        return {
          rows: detail?.transactions?.edges.map((edge) => edge.node),
          page: detail?.transactions?.pageInfo,
          meta: detail ?? undefined,
          error:
            graphqlMessage(result.errors) ||
            (!detail
              ? /* i18n */ {
                  id: 'accounts.selectedMissing',
                  message: '선택한 항목을 찾을 수 없습니다. 항목을 다시 선택해 주세요.',
                }
              : undefined),
          stale: cursorError(result.errors),
        };
      }
      const result = await ledger.transactions({ filter: criteria, first: 50, after });
      const value = result.data?.transactions;
      return {
        rows: value?.edges.map((edge) => edge.node),
        page: value?.pageInfo,
        error: graphqlMessage(result.errors),
        stale: cursorError(result.errors),
      };
    };
  });
  const transactions = usePaged(
    transactionLoader,
    revision,
    createMemo(() => connected() && screen() === 'transactions' && !invalidDates()),
  );
  const priceLoader = createMemo(() => {
    const ledger = client();
    const criteria = {
      ...(commodity() ? { commodity: commodity() } : {}),
      ...(quoteCommodity() ? { quoteCommodity: quoteCommodity() } : {}),
      ...(from() ? { from: from() } : {}),
      ...(to() ? { to: to() } : {}),
    };
    return async (after?: string): Promise<RemotePage<Price>> => {
      if (!ledger) return {};
      const result = await ledger.prices({ first: 50, after, filter: criteria });
      const value = result.data?.prices;
      return {
        rows: value?.edges.map((edge) => edge.node),
        page: value?.pageInfo,
        error: graphqlMessage(result.errors),
        stale: cursorError(result.errors),
      };
    };
  });
  const prices = usePaged(
    priceLoader,
    revision,
    createMemo(() => connected() && screen() === 'prices' && !invalidDates()),
  );
  const observedAssetUnits = createMemo(() => [
    ...(accounts.rows ?? []).flatMap((account) =>
      account.balances.map((amount) => amount.commodity),
    ),
    ...(transactions.rows ?? []).flatMap((transaction) =>
      transaction.postings.map((posting) => posting.amount.commodity),
    ),
    ...(transactions.meta?.opening ?? []).map((amount) => amount.commodity),
    ...(transactions.meta?.movements ?? []).map((amount) => amount.commodity),
    ...(prices.rows ?? []).flatMap((price) => [price.commodity, price.quoteCommodity]),
  ]);
  const assetUnits = useAssetUnitSuggestions(
    () => config()?.endpoint,
    () => config()?.ledgerId,
    observedAssetUnits,
  );
  createEffect(
    () => ({ client: client(), revision: revision() }),
    ({ client }) => {
      if (!client) return;
      let current = true;
      setHealthBusy(true);
      setHealthError('');
      client
        .health()
        .then((result) => {
          if (current) {
            setHealth(result.data?.health);
            setHealthError(
              graphqlMessage(result.errors) ||
                (!result.data?.health ? '연결 상태를 읽지 못했습니다.' : ''),
            );
          }
        })
        .catch((error: unknown) => {
          if (current) setHealthError({ cause: error });
        })
        .finally(() => {
          if (current) setHealthBusy(false);
        });
      return () => {
        current = false;
      };
    },
  );
  const visibleAccounts = createMemo(() => accounts.rows ?? []);
  const featured = createMemo(
    () => visibleAccounts().find((item) => item.id === selectedAccount()) ?? visibleAccounts()[0],
  );
  const groups = createMemo(() => {
    const groups = new Map<string, Account[]>();
    for (const account of visibleAccounts()) {
      const name = account.fullName.split(':')[0];
      groups.set(name, [...(groups.get(name) ?? []), account]);
    }
    return Array.from(groups, ([name, accounts]) => ({ name, accounts }));
  });
  const draft = createMemo<{
    postings: CreateTransactionInput['postings'];
    sums: ReturnType<typeof sumPostingsAtCost>;
    balanced: boolean;
    error: LocalMessage;
  }>(() => {
    let postings: CreateTransactionInput['postings'] = entry().postings;
    try {
      if (entryMode() === 'trade') postings = buildTradePostings(trade());
      return {
        postings,
        sums: sumPostingsAtCost(postings),
        balanced: arePostingsBalanced(postings),
        error: '',
      };
    } catch (error) {
      return {
        postings,
        sums: [],
        balanced: false,
        error:
          entryMode() === 'trade'
            ? { tradeCause: error }
            : /* i18n */ {
                id: 'web.forms.App.invalidAmount',
                message: '금액과 가격은 쉼표 없는 숫자여야 하며 가격은 양수여야 합니다.',
              },
      };
    }
  });
  function openSettings() {
    settingsReturnFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSettings(true);
    requestAnimationFrame(() => document.getElementById('settings-title')?.focus());
  }
  function closeSettings() {
    setSettings(false);
    requestAnimationFrame(() => {
      const target = settingsReturnFocus;
      if (target?.isConnected) target.focus();
      else document.getElementById(`app-tab-${screen()}`)?.focus();
    });
  }
  function navigate(next: Screen) {
    setScreen(next);
    setFeedback('');
  }
  function tabKey(event: KeyboardEvent, index: number) {
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % visibleTabs().length;
    else if (event.key === 'ArrowLeft')
      next = (index + visibleTabs().length - 1) % visibleTabs().length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = visibleTabs().length - 1;
    else return;
    event.preventDefault();
    navigate(visibleTabs()[next].id);
    document.getElementById(`app-tab-${visibleTabs()[next].id}`)?.focus();
  }
  async function connect(event: SubmitEvent) {
    event.preventDefault();
    const current = config();
    const unresolved = pending() || bookPending();
    const next = { endpoint: endpoint().trim(), token: token().trim() };
    try {
      const url = new URL(next.endpoint);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash)
        throw new Error();
    } catch {
      setConnectionError('http 또는 https로 시작하는 서버 주소를 입력해 주세요.');
      document.getElementById('connection-endpoint')?.focus();
      return;
    }
    if (!next.token) {
      setConnectionError('서버에 설정한 접근 토큰을 입력해 주세요.');
      document.getElementById('connection-token')?.focus();
      return;
    }
    if (saveBusy) {
      setConnectionError('진행 중인 저장 요청이 끝난 뒤 다시 연결해 주세요.');
      return;
    }
    if (
      unresolved &&
      current &&
      new URL(next.endpoint).toString() !== new URL(current.endpoint).toString()
    ) {
      setConnectionError('저장 결과를 확인하는 동안에는 기존 서버 주소를 유지해 주세요.');
      return;
    }
    if (connecting()) return;
    const attempt = ++connectionAttempt;
    setConnectionError('');
    setConnecting(true);
    try {
      const handshake = await createLedgerClient(next).health();
      if (attempt !== connectionAttempt) return;
      const ledgerId = handshake.data?.health?.details?.ledgerId;
      if (typeof ledgerId !== 'string' || !ledgerId)
        throw new Error(
          graphqlMessage(handshake.errors) ||
            '원장 접근 권한을 확인하지 못했습니다. 서버 주소와 접근 토큰을 확인해 주세요.',
        );
      if (unresolved && current && current.ledgerId !== ledgerId)
        throw new Error(
          '기존 요청의 원장과 다릅니다. 원래 원장에 다시 연결해야 저장 결과를 확인할 수 있습니다.',
        );
      if (current && current.ledgerId !== ledgerId) {
        setEntry(blankEntry());
        setEntryErrors({});
        setSaveMessage('');
        setSelectedAccount('');
        setAccountId('');
        setSelectedTransaction('');
        setFeedback(
          /* i18n */ {
            id: 'web.forms.App.state.1',
            message: '연결 원장이 바뀌어 새 거래 입력을 비웠습니다.',
          },
        );
      }
      setHealth(handshake.data?.health);
      setConfig({ ...next, ledgerId });
      closeSettings();
      try {
        localStorage.setItem('hledger.endpoint', next.endpoint);
      } catch {
        /* Endpoint persistence is optional. */
      }
    } catch (error) {
      if (attempt === connectionAttempt) setConnectionError({ cause: error });
    } finally {
      if (attempt === connectionAttempt) setConnecting(false);
    }
  }
  function updateEntry(change: (old: Entry) => Entry) {
    if (pending() || saving()) return;
    setEntry(change);
    setEntryErrors({});
    setSaveMessage('');
    setSaveSuccess(false);
  }
  function copyTransaction(transaction: Transaction) {
    if (pending() || saving()) {
      setFeedback(
        /* i18n */ {
          id: 'web.forms.App.state.2',
          message: '결과 확인이 필요한 거래를 먼저 재시도해 주세요.',
        },
      );
      return;
    }
    setEntryMode('normal');
    setEntry({
      date: today(),
      description: transaction.description,
      code: transaction.code ?? '',
      clientReference: '',
      postings: transaction.postings.map((posting) => ({
        accountName: posting.accountName,
        memo: posting.memo ?? '',
        amount: { ...posting.amount },
        ...(posting.cost
          ? { cost: { type: posting.cost.type, amount: { ...posting.cost.amount } } }
          : {}),
      })),
      tags: transaction.tags.map((tag) => ({ ...tag })),
    });
    setEntryErrors({});
    setSaveSuccess(false);
    setSaveMessage('');
    setScreen('entry');
    setFeedback(
      /* i18n */ {
        id: 'web.forms.App.state.3',
        message: '항목별 내역 {v0}개와 메모·태그를 모두 복사했습니다. 날짜는 오늘로 설정했습니다.',
        values: { v0: transaction.postings.length },
      },
    );
    requestAnimationFrame(() => document.getElementById('entry-description')?.focus());
  }
  async function submitEntry(event: SubmitEvent) {
    event.preventDefault();
    const ledger = client();
    const draftEntry = entry();
    const { postings, balanced, error: draftError } = draft();
    const original = pending();
    if (!ledger || connecting() || saveBusy) return;
    const errors: Record<string, LocalMessage> = {};
    if (!draftEntry.date || !/^\d{4}-\d{2}-\d{2}$/.test(draftEntry.date))
      errors.date = /* i18n */ {
        id: 'web.forms.App.state.4',
        message: '거래 날짜를 입력해 주세요.',
      };
    if (!draftEntry.description.trim())
      errors.description = /* i18n */ {
        id: 'web.forms.App.state.5',
        message: '거래 내용을 입력해 주세요.',
      };
    postings.forEach((posting, i) => {
      if (!posting.accountName.trim())
        errors[`postings[${i}].accountName`] = /* i18n */ {
          id: 'web.forms.App.state.6',
          message: '항목 경로를 입력해 주세요.',
        };
      if (!decimal.test(posting.amount.value))
        errors[`postings[${i}].amount.value`] = /* i18n */ {
          id: 'web.forms.App.state.7',
          message: '쉼표 없이 정확한 숫자를 입력해 주세요.',
        };
      if (!posting.amount.commodity.trim())
        errors[`postings[${i}].amount.commodity`] = /* i18n */ {
          id: 'web.forms.App.state.8',
          message: '자산을 입력해 주세요.',
        };
    });
    const keys = new Set<string>();
    draftEntry.tags.forEach((tag, i) => {
      if (keys.has(tag.key))
        errors[`tags[${i}].key`] = /* i18n */ {
          id: 'web.forms.App.state.9',
          message: '같은 태그 키는 한 번만 사용할 수 있습니다.',
        };
      keys.add(tag.key);
    });
    if (!balanced)
      errors.input = draftError || /* i18n */ {
        id: 'web.forms.App.state.10',
        message: '가격을 반영한 자산별 금액의 합계가 0이 되어야 합니다.',
      };
    if (!original && Object.keys(errors).length) {
      setEntryErrors(errors);
      focusError(errors);
      return;
    }
    const input: CreateTransactionInput = original ?? {
      idempotencyKey: newIdempotencyKey(),
      date: draftEntry.date,
      description: draftEntry.description,
      ...(draftEntry.code ? { code: draftEntry.code } : {}),
      ...(draftEntry.clientReference ? { clientReference: draftEntry.clientReference } : {}),
      postings: postings.map((posting) => ({
        accountName: posting.accountName,
        amount: { ...posting.amount },
        ...(posting.cost
          ? { cost: { type: posting.cost.type, amount: { ...posting.cost.amount } } }
          : {}),
        ...(posting.memo ? { memo: posting.memo } : {}),
      })),
      tags: draftEntry.tags.map((tag) => ({ ...tag })),
    };
    assetUnits.remember(input.postings.map((posting) => posting.amount.commodity));
    const wasPending = original !== null;
    saveBusy = true;
    setSaving(true);
    setSaveMessage('');
    setSaveSuccess(false);
    setEntryErrors({});
    try {
      const result = await ledger.createTransaction(input);
      const payload = result.data?.createTransaction;
      if (payload?.transaction) {
        setPending(null);
        setEntry(blankEntry());
        setTrade(blankTrade());
        setSaveSuccess(true);
        setSaveMessage(
          /* i18n */ {
            id: 'web.forms.App.state.11',
            message:
              '{replayed, select, yes {기존 저장 결과를 확인했습니다} other {거래를 원장에 저장했습니다}} · {v1}{v2}',
            values: {
              replayed: payload.idempotency?.replayed ? 'yes' : 'no',
              v1: payload.transaction.description,
              v2: result.errors?.length ? ` · ${graphqlMessage(result.errors)}` : '',
            },
          },
        );
        setRevision((n) => n + 1);
      } else if (payload?.errors.length) {
        setPending(wasPending ? input : null);
        const fields = Object.fromEntries(
          payload.errors.map((error) => [error.path, error.message]),
        );
        setEntryErrors(fields);
        setSaveMessage(
          wasPending
            ? /* i18n */ {
                id: 'web.forms.App.state.12',
                message:
                  '이번 재시도는 거부되었지만 원래 저장 결과는 아직 불명확합니다. 같은 요청을 유지합니다. {v0}',
                values: { v0: Object.values(fields).join(' · ') },
              }
            : (graphqlMessage(result.errors) ?? /* i18n */ {
                id: 'web.forms.App.state.13',
                message: '입력 내용을 확인해 주세요.',
              }),
        );
        if (!wasPending) focusError(fields);
      } else if (
        result.errors?.length &&
        result.errors.every((error) =>
          ['UNAUTHENTICATED', 'FORBIDDEN', 'INVALID_INPUT', 'GRAPHQL_VALIDATION_FAILED'].includes(
            String(error.extensions?.code),
          ),
        )
      ) {
        setPending(wasPending ? input : null);
        setSaveMessage(
          /* i18n */ {
            id: 'web.forms.App.state.14',
            message:
              '{pending, select, yes {이번 재시도는 거부되었지만 원래 저장 결과는 아직 불명확합니다. 연결 설정에서 같은 원장의 토큰을 갱신한 뒤 같은 요청으로 확인해 주세요.} other {요청이 거부되어 저장하지 못했습니다. 연결 설정이나 입력을 확인해 주세요.}} {v1}',
            values: { pending: wasPending ? 'yes' : 'no', v1: graphqlMessage(result.errors) },
          },
        );
      } else {
        setPending(input);
        setSaveMessage(
          /* i18n */ {
            id: 'web.forms.App.state.15',
            message:
              '저장 결과를 확인하지 못했습니다. 입력을 고정해 두었습니다. 같은 요청으로 결과를 확인해 주세요.{v0}',
            values: { v0: result.errors?.length ? ` ${graphqlMessage(result.errors)}` : '' },
          },
        );
      }
    } catch (error) {
      if (
        error instanceof LedgerTransportError &&
        error.kind === 'http' &&
        [401, 403, 409].includes(error.status ?? 0)
      ) {
        setPending(wasPending ? input : null);
        setSaveMessage(
          /* i18n */ {
            id: 'web.forms.App.state.16',
            message:
              '{pending, select, yes {이번 재시도는 거부되었지만 원래 저장 결과는 아직 불명확합니다. 원래 원장에 연결하고 같은 요청으로 확인해 주세요.} other {요청이 거부되어 저장하지 못했습니다. 연결 대상과 접근 토큰을 다시 확인해 주세요.}}',
            values: { pending: wasPending ? 'yes' : 'no' },
          },
        );
        setSaveTransportError({ cause: error });
      } else {
        setPending(input);
        setSaveMessage(
          /* i18n */ {
            id: 'web.forms.App.state.17',
            message: '저장 결과가 불명확합니다. 같은 요청으로 결과를 확인해 주세요.',
          },
        );
        setSaveTransportError({ cause: error });
      }
    } finally {
      saveBusy = false;
      setSaving(false);
    }
  }
  function focusError(errors: Record<string, LocalMessage>) {
    const path = Object.keys(errors).find((key) => key !== 'input');
    requestAnimationFrame(() =>
      document.getElementById(path ? `entry-${path}` : 'entry-error-summary')?.focus(),
    );
  }
  const DateControls = () => (
    <div class="app-date-controls">
      <Field
        label={_(/* i18n */ { id: 'web.forms.App.8', message: '시작일' })}
        type="date"
        value={from()}
        max={to() || undefined}
        onInput={(event) => setFrom(event.currentTarget.value)}
      />
      <Field
        label={_(/* i18n */ { id: 'web.forms.App.9', message: '종료일' })}
        type="date"
        value={to()}
        min={from() || undefined}
        onInput={(event) => setTo(event.currentTarget.value)}
      />
    </div>
  );
  return (
    <AssetMetadataProvider client={client()} revision={revision()}>
      <div class="ledger-app gallery-shell">
        <a class="skip-link" href="#main">
          {_(/* i18n */ { id: 'web.settings.6', message: '본문으로 이동' })}
        </a>
        <div class="main-shell">
          <header class="topbar">
            <a
              class="brand"
              href={import.meta.env.BASE_URL}
              aria-label={_(/* i18n */ { id: 'web.settings.1', message: 'hledger 개인 원장' })}
            >
              <span class="brand-mark" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <h1>
                hledger
                <span class="brand-caption">
                  {_(/* i18n */ { id: 'web.settings.7', message: '개인 원장' })}
                </span>
              </h1>
            </a>
            <nav
              class="gallery-nav"
              aria-label={_(/* i18n */ { id: 'web.settings.2', message: '도구' })}
            >
              <a href={`${import.meta.env.BASE_URL}gallery/`}>
                {_(/* i18n */ { id: 'web.nav.gallery', message: '디자인 갤러리' })}
              </a>
              <Button
                data-testid="nav-settings"
                id="app-settings-button"
                variant="quiet"
                aria-current={settings() ? 'page' : undefined}
                onClick={openSettings}
              >
                {_(/* i18n */ { id: 'nav.settings', message: '설정' })}
              </Button>
            </nav>
          </header>
          <main id="main">
            {settings() && (
              <section class="app-settings" id="app-settings" aria-labelledby="settings-title">
                <div class="app-settings-heading">
                  <div>
                    <h2 id="settings-title" tabindex={-1}>
                      {_(/* i18n */ { id: 'nav.settings', message: '설정' })}
                    </h2>
                    <p>
                      {_(
                        /* i18n */ {
                          id: 'web.settings.11',
                          message: '원장 연결 정보와 현재 상태를 확인합니다.',
                        },
                      )}
                    </p>
                  </div>
                  <Button variant="secondary" data-testid="nav-back" onClick={closeSettings}>
                    {_(/* i18n */ { id: 'web.nav.back', message: '돌아가기' })}
                    <Icon name="arrow" />
                  </Button>
                </div>
                <section aria-label={_(/* i18n */ { id: 'settings.language', message: '언어' })}>
                  <h3>{_(/* i18n */ { id: 'settings.language', message: '언어' })}</h3>
                  <Button
                    data-testid="locale-ko"
                    variant="secondary"
                    aria-pressed={locale() === 'ko' ? 'true' : 'false'}
                    onClick={() => selectLocale('ko')}
                  >
                    {_(/* i18n */ { id: 'web.forms.App.23', message: '한국어' })}
                  </Button>{' '}
                  <Button
                    data-testid="locale-en"
                    variant="secondary"
                    aria-pressed={locale() === 'en' ? 'true' : 'false'}
                    onClick={() => selectLocale('en')}
                  >
                    English
                  </Button>
                </section>
                <section class="app-connection" aria-labelledby="connection-title">
                  <div>
                    <span class="eyebrow">
                      {_(/* i18n */ { id: 'settings.localLedger', message: '로컬 원장' })}
                    </span>
                    <h2 id="connection-title">
                      {config()
                        ? _(/* i18n */ { id: 'web.settings.27', message: '원장 연결 설정' })
                        : _(/* i18n */ { id: 'web.settings.28', message: '내 원장과 연결하세요' })}
                    </h2>
                    <p>
                      {_(
                        /* i18n */ {
                          id: 'web.settings.13',
                          message: '실행 중인 원장 서버 주소와 접근 토큰을 입력하세요.',
                        },
                      )}
                      <br />
                      {_(
                        /* i18n */ {
                          id: 'web.settings.14',
                          message: '토큰은 현재 창을 닫거나 새로고침하면 사라집니다.',
                        },
                      )}
                    </p>
                  </div>
                  <form onSubmit={connect} class="app-connection-form">
                    <Field
                      id="connection-endpoint"
                      label={_(/* i18n */ { id: 'web.settings.3', message: '서버 주소' })}
                      type="url"
                      value={endpoint()}
                      onInput={(event) => setEndpoint(event.currentTarget.value)}
                      required
                      disabled={connecting() || saving() || Boolean(pending())}
                    />
                    <Field
                      id="connection-token"
                      label={_(/* i18n */ { id: 'web.settings.4', message: '접근 토큰' })}
                      type="password"
                      autocomplete="off"
                      value={token()}
                      onInput={(event) => setToken(event.currentTarget.value)}
                      required
                      disabled={connecting() || saving()}
                    />
                    {connectionError() && (
                      <Notice title={displayError(connectionError())} tone="danger" />
                    )}
                    <Button type="submit" disabled={connecting() || saving()}>
                      {connecting()
                        ? _(/* i18n */ { id: 'web.settings.29', message: '연결 확인 중…' })
                        : _(/* i18n */ { id: 'web.settings.30', message: '원장 연결' })}{' '}
                      <Icon name="arrow" />
                    </Button>
                  </form>
                </section>
                {config() && (
                  <div class="sync-view">
                    <div class="sync-summary">
                      <span class="sync-icon">
                        <Icon name="sync" />
                      </span>
                      <Badge
                        tone={
                          health()?.connectionStatus === 'CONNECTED' && !healthError()
                            ? 'success'
                            : 'warning'
                        }
                      >
                        {healthBusy()
                          ? _(/* i18n */ { id: 'web.settings.31', message: '확인 중' })
                          : health()?.connectionStatus === 'CONNECTED' && !healthError()
                            ? _(/* i18n */ { id: 'web.settings.32', message: '원장 연결됨' })
                            : _(/* i18n */ { id: 'web.settings.33', message: '연결 확인 필요' })}
                      </Badge>
                      <h4>
                        {_(/* i18n */ { id: 'web.settings.15', message: '원장의 현재 연결 상태' })}
                      </h4>
                      <p>
                        {_(
                          /* i18n */ {
                            id: 'web.settings.16',
                            message: '연결 상태와 원장 자료 조회 권한은 각각 확인합니다.',
                          },
                        )}
                      </p>
                    </div>
                    {healthError() && (
                      <Notice
                        tone="danger"
                        title={_(
                          /* i18n */ {
                            id: 'web.settings.5',
                            message: '연결 상태를 읽지 못했습니다',
                          },
                        )}
                      >
                        {displayError(healthError())}
                      </Notice>
                    )}
                    <dl class="sync-details">
                      <div>
                        <dt>{_(/* i18n */ { id: 'web.settings.17', message: '연결 대상' })}</dt>
                        <dd>{config()?.endpoint}</dd>
                      </div>
                      <div>
                        <dt>
                          {_(/* i18n */ { id: 'web.settings.18', message: '마지막 성공 동기화' })}
                        </dt>
                        <dd>
                          {health()?.lastSuccessfulSyncAt
                            ? new Date(health()!.lastSuccessfulSyncAt!).toLocaleString(
                                locale() === 'en' ? 'en-US' : 'ko-KR',
                              )
                            : _(
                                /* i18n */ {
                                  id: 'web.settings.34',
                                  message: '아직 성공한 원장 조회가 없습니다',
                                },
                              )}
                        </dd>
                      </div>
                      <div>
                        <dt>
                          {_(/* i18n */ { id: 'web.settings.19', message: '원장 반영 지연' })}
                        </dt>
                        <dd>
                          {health()?.indexerLagSeconds == null
                            ? _(/* i18n */ { id: 'web.settings.35', message: '알 수 없음' })
                            : _(
                                /* i18n */ {
                                  id: 'settings.lagSeconds',
                                  message: '{seconds}초',
                                  values: { seconds: health()?.indexerLagSeconds },
                                },
                              )}
                        </dd>
                      </div>
                      <div>
                        <dt>
                          {_(/* i18n */ { id: 'web.settings.20', message: '서버 버전 / 상태' })}
                        </dt>
                        <dd>
                          {health()
                            ? `${health()?.version} / ${health()?.status}`
                            : _(/* i18n */ { id: 'web.settings.36', message: '알 수 없음' })}
                        </dd>
                      </div>
                      <div>
                        <dt>
                          {_(/* i18n */ { id: 'web.settings.21', message: '저장 확인 대기' })}
                        </dt>
                        <dd>
                          {pending()
                            ? _(
                                /* i18n */ {
                                  id: 'web.settings.37',
                                  message: '1건 · 새 거래 화면에서 같은 요청으로 확인',
                                },
                              )
                            : _(/* i18n */ { id: 'web.settings.38', message: '없음' })}
                        </dd>
                      </div>
                    </dl>
                    <Button
                      variant="secondary"
                      disabled={healthBusy()}
                      onClick={() => setRevision((n) => n + 1)}
                    >
                      {_(/* i18n */ { id: 'web.settings.22', message: '다시 읽기 ' })}
                      <Icon name="sync" />
                    </Button>
                  </div>
                )}
              </section>
            )}
            <Show when={client()?.identity} keyed>
              {(_identity) => (
                <BookModuleHost
                  client={client()!}
                  ledgerId={config()!.ledgerId}
                  revision={revision()}
                  settings={settings()}
                  visible={screen() === 'books'}
                  disabled={connecting()}
                  contentTarget={booksTarget()}
                  onPendingChange={setBookPending}
                  onEnabled={setBooksEnabled}
                  onChanged={() => setRevision((n) => n + 1)}
                />
              )}
            </Show>
            {!settings() && !config() && (
              <section class="app-welcome" aria-labelledby="welcome-title">
                <span class="eyebrow">
                  {_(/* i18n */ { id: 'web.settings.23', message: '개인 원장' })}
                </span>
                <h2 id="welcome-title">
                  {_(/* i18n */ { id: 'web.settings.24', message: '내 원장과 연결하세요' })}
                </h2>
                <p>
                  {_(
                    /* i18n */ {
                      id: 'web.settings.25',
                      message:
                        '설정에서 서버 주소와 접근 토큰을 입력하면 항목과 거래를 볼 수 있습니다.',
                    },
                  )}
                </p>
                <Button onClick={openSettings}>
                  {_(/* i18n */ { id: 'web.settings.26', message: '설정으로 이동 ' })}
                  <Icon name="arrow" />
                </Button>
              </section>
            )}
            {config() && (
              <section
                hidden={settings()}
                class="screen-preview app-workspace"
                aria-label={_(/* i18n */ { id: 'web.forms.App.55', message: '원장' })}
              >
                <div
                  class="screen-tabs"
                  role="tablist"
                  aria-label={_(/* i18n */ { id: 'web.forms.App.56', message: '원장 화면' })}
                >
                  <For each={visibleTabs()} keyed={(tab) => tab.id}>
                    {(tab, index) => (
                      <button
                        role="tab"
                        id={`app-tab-${tab().id}`}
                        aria-selected={screen() === tab().id ? 'true' : 'false'}
                        tabindex={screen() === tab().id ? 0 : -1}
                        aria-controls="app-screen"
                        onClick={() => navigate(tab().id)}
                        onKeyDown={(event) => tabKey(event, index())}
                      >
                        <Icon name={tab().icon} />
                        {_(tab().label)}
                      </button>
                    )}
                  </For>
                </div>
                <div
                  class="screen-body"
                  role="tabpanel"
                  id="app-screen"
                  aria-labelledby={`app-tab-${screen()}`}
                >
                  <div class="screen-heading">
                    <div>
                      <span class="eyebrow">
                        {today()}
                        {_(/* i18n */ { id: 'web.forms.App.57', message: ' · 개인 원장' })}
                      </span>
                      <h3>{_(copy[screen()][0])}</h3>
                      <p>{_(copy[screen()][1])}</p>
                    </div>
                    {screen() === 'accounts' ? (
                      <Button onClick={() => navigate('entry')}>
                        <Icon name="plus" />
                        {_(/* i18n */ { id: 'web.forms.App.58', message: '거래 입력' })}
                      </Button>
                    ) : (
                      <Button
                        variant="quiet"
                        onClick={() => setRevision((n) => n + 1)}
                        disabled={healthBusy()}
                      >
                        <Icon name="sync" />
                        {_(/* i18n */ { id: 'web.forms.App.59', message: '새로 읽기' })}
                      </Button>
                    )}
                  </div>
                  <div class="action-feedback" role="status">
                    {localMessage(feedback())}
                  </div>
                  {(screen() === 'accounts' ||
                    screen() === 'transactions' ||
                    screen() === 'prices') && (
                    <>
                      <DateControls />
                      {invalidDates() && (
                        <Notice
                          tone="danger"
                          title={_(
                            /* i18n */ {
                              id: 'web.forms.App.60',
                              message: '시작일이 종료일보다 늦습니다',
                            },
                          )}
                        >
                          {_(
                            /* i18n */ {
                              id: 'web.forms.App.61',
                              message: '날짜 범위를 수정해 주세요.',
                            },
                          )}
                        </Notice>
                      )}
                    </>
                  )}
                  {screen() === 'accounts' && (
                    <>
                      <RemoteStatus {...accounts} count={visibleAccounts().length} />
                      <div class="accounts-layout">
                        <aside class="account-overview">
                          <Show
                            when={featured()}
                            fallback={
                              <div class="balance-feature">
                                <span class="eyebrow">
                                  {_(/* i18n */ { id: 'web.forms.App.67', message: '자산별 잔액' })}
                                </span>
                                <h4>
                                  {_(
                                    /* i18n */ {
                                      id: 'web.forms.App.68',
                                      message: '항목을 선택하세요',
                                    },
                                  )}
                                </h4>
                                <p class="feature-path">
                                  {_(
                                    /* i18n */ {
                                      id: 'web.forms.App.69',
                                      message: '원장에서 읽은 항목이 여기에 표시됩니다.',
                                    },
                                  )}
                                </p>
                              </div>
                            }
                          >
                            {(account) => (
                              <div class="balance-feature">
                                <div class="balance-feature__top">
                                  <span>
                                    <Icon name="accounts" />
                                    {_(
                                      /* i18n */ { id: 'web.forms.App.62', message: '선택한 항목' },
                                    )}
                                  </span>
                                  <span>
                                    {to() ||
                                      _(
                                        /* i18n */ { id: 'web.forms.App.63', message: '전체 기간' },
                                      )}
                                  </span>
                                </div>
                                <h4>{account().name}</h4>
                                <p class="feature-path">{account().fullName}</p>
                                <div class="feature-balances">
                                  <Amounts values={account().balances} />
                                </div>
                                <div class="feature-meta">
                                  <span>
                                    {_(/* i18n */ { id: 'web.forms.App.64', message: '최근 거래' })}
                                  </span>
                                  <strong>
                                    {account().lastPostedDate ??
                                      _(
                                        /* i18n */ { id: 'web.forms.App.65', message: '아직 없음' },
                                      )}
                                  </strong>
                                </div>
                                <Button
                                  class="feature-action"
                                  variant="secondary"
                                  onClick={() => {
                                    setAccountId(account().id);
                                    setAccountQuery('');
                                    setQuery('');
                                    setScreen('transactions');
                                  }}
                                >
                                  {_(
                                    /* i18n */ {
                                      id: 'web.forms.App.66',
                                      message: '이 항목의 거래 ',
                                    },
                                  )}
                                  <Icon name="arrow" />
                                </Button>
                              </div>
                            )}
                          </Show>
                          <p class="overview-note">
                            <Icon name="info" />
                            {_(
                              /* i18n */ {
                                id: 'web.forms.App.70',
                                message: '잔액은 종료일까지의 누계입니다.',
                              },
                            )}
                            <br />
                            {_(
                              /* i18n */ {
                                id: 'web.forms.App.71',
                                message: '다른 자산은 합산하지 않습니다.',
                              },
                            )}
                          </p>
                        </aside>
                        <div class="accounts-ledger">
                          <div class="accounts-ledger__heading">
                            <h4>
                              {_(/* i18n */ { id: 'web.forms.App.72', message: '전체 항목 ' })}
                              <span>{visibleAccounts().length}</span>
                            </h4>
                            <label class="app-check">
                              <input
                                type="checkbox"
                                checked={subaccounts()}
                                onChange={(event) => setSubaccounts(event.currentTarget.checked)}
                              />
                              {_(/* i18n */ { id: 'web.forms.App.73', message: '하위 항목 포함' })}
                            </label>
                          </div>
                          <div class="list-toolbar account-search">
                            <span class="search-glyph">
                              <Icon name="search" />
                            </span>
                            <Field
                              label={_(/* i18n */ { id: 'web.forms.App.74', message: '항목 검색' })}
                              type="search"
                              maxlength={200}
                              placeholder={_(
                                /* i18n */ {
                                  id: 'web.forms.App.75',
                                  message: '항목 이름이나 경로 검색',
                                },
                              )}
                              value={accountQuery()}
                              onInput={(event) => setAccountQuery(event.currentTarget.value)}
                            />
                          </div>
                          <For each={groups()} keyed={(group) => group.name}>
                            {(group) => (
                              <section
                                class="account-group"
                                aria-label={`${group().name} ${accountGroupNoun(group().name)}`}
                              >
                                <div class="account-group__heading">
                                  <h5>{group().name}</h5>
                                  <span>
                                    {group().accounts.length}
                                    {_(/* i18n */ { id: 'web.forms.App.76', message: '개 ' })}
                                    {accountGroupNoun(group().name)}
                                  </span>
                                </div>
                                <For each={group().accounts} keyed={(account) => account.id}>
                                  {(account) => (
                                    <div
                                      class="app-account-branch"
                                      style={{
                                        '--account-indent': `${Math.min(account().depth - 1, 5) * 10}px`,
                                      }}
                                    >
                                      <AccountRow
                                        name={account().name}
                                        path={account().fullName}
                                        balances={account().balances}
                                        count={account().transactionCount}
                                        selected={featured()?.id === account().id}
                                        onClick={() => setSelectedAccount(account().id)}
                                      />
                                    </div>
                                  )}
                                </For>
                              </section>
                            )}
                          </For>
                          {!accounts.loading && !accounts.error && !visibleAccounts().length && (
                            <Empty
                              title={_(
                                /* i18n */ {
                                  id: 'web.forms.App.77',
                                  message: '찾는 항목이 없습니다',
                                },
                              )}
                            />
                          )}
                          <MoreButton {...accounts} />
                        </div>
                      </div>
                    </>
                  )}
                  {screen() === 'transactions' && (
                    <>
                      <form
                        class="app-filters"
                        onSubmit={(event) => {
                          event.preventDefault();
                          transactions.restart();
                        }}
                      >
                        <Field
                          label={_(/* i18n */ { id: 'web.forms.App.78', message: '거래 검색' })}
                          type="search"
                          value={query()}
                          maxlength={200}
                          placeholder={_(
                            /* i18n */ { id: 'web.forms.App.79', message: '내용·항목·태그 검색' },
                          )}
                          onInput={(event) => setQuery(event.currentTarget.value)}
                        />
                        <label class="field">
                          {_(/* i18n */ { id: 'web.forms.App.80', message: '항목' })}
                          <select
                            onChange={(event) => {
                              setAccountId(event.currentTarget.value);
                              setSelectedTransaction('');
                            }}
                          >
                            <option value="" selected={!accountId()}>
                              {_(/* i18n */ { id: 'web.forms.App.81', message: '전체 항목' })}
                            </option>
                            <For each={visibleAccounts()} keyed={(account) => account.id}>
                              {(account) => (
                                <option
                                  value={account().id}
                                  selected={account().id === accountId()}
                                >
                                  {account().fullName}
                                </option>
                              )}
                            </For>
                          </select>
                        </label>
                        <Field
                          label={_(/* i18n */ { id: 'web.forms.App.82', message: '태그 키' })}
                          value={tagKey()}
                          onInput={(event) => setTagKey(event.currentTarget.value)}
                          placeholder={_(
                            /* i18n */ { id: 'web.forms.App.83', message: '예: project' },
                          )}
                        />
                        <Field
                          label={_(/* i18n */ { id: 'web.forms.App.84', message: '태그 값' })}
                          value={tagValue()}
                          onInput={(event) => setTagValue(event.currentTarget.value)}
                          placeholder={_(
                            /* i18n */ { id: 'web.forms.App.85', message: '정확한 값' },
                          )}
                        />
                        <label class="app-check">
                          <input
                            type="checkbox"
                            checked={subaccounts()}
                            onChange={(event) => setSubaccounts(event.currentTarget.checked)}
                          />
                          {_(/* i18n */ { id: 'web.forms.App.86', message: '하위 항목 거래 포함' })}
                        </label>
                        <Button
                          variant="quiet"
                          onClick={() => {
                            setQuery('');
                            setAccountId('');
                            setTagKey('');
                            setTagValue('');
                          }}
                        >
                          {_(/* i18n */ { id: 'web.forms.App.87', message: '필터 지우기' })}
                        </Button>
                      </form>
                      <Show when={transactions.meta}>
                        {(detail) => (
                          <PeriodBalances
                            detail={detail()}
                            from={from()}
                            to={to()}
                            includeSubaccounts={subaccounts()}
                          />
                        )}
                      </Show>
                      <RemoteStatus {...transactions} count={transactions.rows?.length ?? 0} />
                      <For each={transactions.rows ?? []} keyed={(transaction) => transaction.id}>
                        {(transaction) => (
                          <div>
                            <TransactionRow
                              date={transaction().date}
                              description={transaction().description}
                              account={transaction()
                                .postings.map((posting) => posting.accountName)
                                .join(' → ')}
                              amount={transaction().postings[0].amount}
                              status={
                                transaction().status.toLowerCase() as
                                  | 'unmarked'
                                  | 'pending'
                                  | 'cleared'
                              }
                              selected={selectedTransaction() === transaction().id}
                              onClick={() =>
                                setSelectedTransaction(
                                  selectedTransaction() === transaction().id
                                    ? ''
                                    : transaction().id,
                                )
                              }
                            />
                            {selectedTransaction() === transaction().id && (
                              <div class="transaction-detail">
                                <div class="app-detail-heading">
                                  <span class="eyebrow">
                                    {_(
                                      /* i18n */ {
                                        id: 'web.forms.App.88',
                                        message: '항목별 내역 · ',
                                      },
                                    )}
                                    {transaction().postings.length}
                                    {_(/* i18n */ { id: 'web.forms.App.89', message: '개' })}
                                  </span>
                                  <Button
                                    variant="secondary"
                                    disabled={saving() || Boolean(pending())}
                                    onClick={() => copyTransaction(transaction())}
                                  >
                                    {_(
                                      /* i18n */ { id: 'web.forms.App.90', message: '거래 복사 ' },
                                    )}
                                    <Icon name="plus" />
                                  </Button>
                                </div>
                                <For each={transaction().postings} keyed={false}>
                                  {(posting) => (
                                    <div class="detail-posting">
                                      <span>
                                        {posting().accountName}
                                        {posting().memo && <small>{posting().memo}</small>}
                                      </span>
                                      <Money {...posting().amount} />
                                    </div>
                                  )}
                                </For>
                                <div class="detail-tags">
                                  <For each={transaction().tags}>
                                    {(tag) => (
                                      <Badge>
                                        {tag.key}: {tag.value}
                                      </Badge>
                                    )}
                                  </For>
                                  <span>
                                    {_(/* i18n */ { id: 'web.forms.App.91', message: '출처: ' })}
                                    {transaction().source}
                                    {transaction().code
                                      ? _(
                                          /* i18n */ {
                                            id: 'web.forms.App.92',
                                            message: ' · 참고 번호: {v0}',
                                            values: { v0: transaction().code },
                                          },
                                        )
                                      : ''}
                                    {transaction().createdAt
                                      ? _(
                                          /* i18n */ {
                                            id: 'web.forms.App.93',
                                            message: ' · 생성: {v0}',
                                            values: { v0: transaction().createdAt },
                                          },
                                        )
                                      : ''}
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </For>
                      {!transactions.loading &&
                        !transactions.error &&
                        !transactions.rows?.length && <Empty />}
                      <MoreButton {...transactions} />
                      <p class="list-footnote">
                        {_(
                          /* i18n */ {
                            id: 'web.forms.App.94',
                            message:
                              '목록 금액은 첫 번째 항목의 금액입니다. 거래를 선택하면 항목별 내역을 볼 수 있습니다.',
                          },
                        )}
                      </p>
                    </>
                  )}
                  {screen() === 'entry' && (
                    <form
                      novalidate
                      class="entry-form"
                      onSubmit={submitEntry}
                      onKeyDown={(event) => {
                        if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                          event.preventDefault();
                          event.currentTarget.requestSubmit();
                        }
                      }}
                    >
                      <div id="entry-error-summary" tabindex={-1}>
                        {Object.keys(entryErrors()).length > 0 && (
                          <Notice
                            tone="danger"
                            title={_(
                              /* i18n */ {
                                id: 'web.forms.App.95',
                                message: '수정이 필요한 항목이 있습니다',
                              },
                            )}
                          >
                            {Object.values(entryErrors()).map(localMessage).join(' · ')}
                          </Notice>
                        )}
                      </div>
                      {saveMessage() && (
                        <Notice
                          tone={saveSuccess() ? 'success' : pending() ? 'warning' : 'danger'}
                          title={
                            saveSuccess()
                              ? _(/* i18n */ { id: 'web.forms.App.96', message: '저장 완료' })
                              : pending()
                                ? _(
                                    /* i18n */ {
                                      id: 'web.forms.App.97',
                                      message: '저장 결과 확인 필요',
                                    },
                                  )
                                : _(
                                    /* i18n */ {
                                      id: 'web.forms.App.98',
                                      message: '저장하지 못했습니다',
                                    },
                                  )
                          }
                        >
                          {localMessage(saveMessage())}
                          <Show when={saveTransportError()}>
                            {(error) => <> {displayError(error())}</>}
                          </Show>
                        </Notice>
                      )}
                      {pending() && (
                        <p class="form-help">
                          {_(
                            /* i18n */ {
                              id: 'web.forms.App.99',
                              message:
                                '입력과 원장을 고정했습니다. 연결 설정에서 같은 원장의 토큰을 갱신할 수 있습니다. 아래 버튼은 같은 중복 방지 키로 원래 요청을 재시도합니다. 이 창을 닫으면 확인 정보가 사라집니다.',
                            },
                          )}
                        </p>
                      )}
                      <fieldset disabled={saving() || Boolean(pending())} class="app-fieldset">
                        <div class="entry-basics">
                          <Field
                            id="entry-date"
                            error={
                              entryErrors().date ? localMessage(entryErrors().date) : undefined
                            }
                            label={_(/* i18n */ { id: 'web.forms.App.100', message: '날짜' })}
                            type="date"
                            value={entry().date}
                            onInput={(event) =>
                              updateEntry((old) => ({ ...old, date: event.currentTarget.value }))
                            }
                            required
                          />
                          <Field
                            id="entry-description"
                            error={
                              entryErrors().description
                                ? localMessage(entryErrors().description)
                                : undefined
                            }
                            label={_(/* i18n */ { id: 'web.forms.App.101', message: '내용' })}
                            value={entry().description}
                            onInput={(event) =>
                              updateEntry((old) => ({
                                ...old,
                                description: event.currentTarget.value,
                              }))
                            }
                            maxlength={512}
                            required
                            placeholder={_(
                              /* i18n */ { id: 'web.forms.App.102', message: '어떤 거래였나요?' },
                            )}
                          />
                        </div>
                        <div class="app-entry-extra">
                          <Field
                            id="entry-code"
                            error={
                              entryErrors().code ? localMessage(entryErrors().code) : undefined
                            }
                            label={_(
                              /* i18n */ { id: 'web.forms.App.103', message: '참고 번호 (선택)' },
                            )}
                            hint={_(
                              /* i18n */ {
                                id: 'web.forms.App.104',
                                message:
                                  '영수증 번호나 주문 번호처럼 거래를 찾을 때 참고할 번호입니다. 없어도 됩니다.',
                              },
                            )}
                            maxlength={64}
                            value={entry().code}
                            onInput={(event) =>
                              updateEntry((old) => ({ ...old, code: event.currentTarget.value }))
                            }
                          />
                          <Field
                            id="entry-clientReference"
                            error={
                              entryErrors().clientReference
                                ? localMessage(entryErrors().clientReference)
                                : undefined
                            }
                            label={_(
                              /* i18n */ {
                                id: 'web.forms.App.105',
                                message: '외부 서비스 참조 (선택)',
                              },
                            )}
                            hint={_(
                              /* i18n */ {
                                id: 'web.forms.App.106',
                                message:
                                  '다른 서비스와 연결할 때 사용하는 별도 식별자입니다. 직접 입력하는 거래에서는 비워 두어도 됩니다.',
                              },
                            )}
                            maxlength={128}
                            value={entry().clientReference}
                            onInput={(event) =>
                              updateEntry((old) => ({
                                ...old,
                                clientReference: event.currentTarget.value,
                              }))
                            }
                          />
                        </div>
                        <label class="field">
                          {_(/* i18n */ { id: 'web.forms.App.107', message: '거래 종류' })}
                          <select
                            value={entryMode()}
                            onChange={(event) => {
                              setEntryMode(event.currentTarget.value as 'normal' | 'trade');
                              setEntryErrors({});
                            }}
                          >
                            <option value="normal">
                              {_(/* i18n */ { id: 'web.forms.App.108', message: '일반 거래' })}
                            </option>
                            <option value="trade">
                              {_(/* i18n */ { id: 'web.forms.App.109', message: '주식 매매' })}
                            </option>
                          </select>
                        </label>
                        <datalist id="ledger-account-options">
                          <For each={visibleAccounts()} keyed={(account) => account.id}>
                            {(account) => <option value={account().fullName} />}
                          </For>
                        </datalist>
                        {entryMode() === 'trade' ? (
                          <TradeFields
                            value={trade()}
                            onChange={(next) => {
                              setTrade(next);
                              setEntryErrors({});
                              setSaveMessage('');
                            }}
                            customValues={assetUnits.values()}
                            onCommit={assetUnits.remember}
                          />
                        ) : (
                          <>
                            <div class="form-divider">
                              <h4>
                                {_(/* i18n */ { id: 'web.forms.App.110', message: '항목별 내역' })}
                              </h4>
                              <Badge>
                                {entry().postings.length}
                                {_(/* i18n */ { id: 'web.forms.App.111', message: '개' })}
                              </Badge>
                            </div>
                            <p class="form-help">
                              {_(
                                /* i18n */ {
                                  id: 'web.forms.App.112',
                                  message:
                                    '돈이 오간 항목과 금액을 한 줄씩 입력하세요. 빠져나간 금액은 음수, 들어온 금액은 양수로 적습니다. 가격을 반영한 자산별 합계가 0이 되어야 합니다.',
                                },
                              )}
                            </p>
                            <p id="entry-asset-unit-help" class="form-help asset-unit-help">
                              {_(
                                /* i18n */ {
                                  id: 'web.forms.App.113',
                                  message:
                                    'KRW·USD 등 기본 통화를 검색하거나 BTC·AAPL·005930 같은 자산을 직접 입력할 수 있습니다. 검색에서 선택한 종목은 종목 ID로 저장하며, 직접 입력한 값은 그대로 저장합니다.',
                                },
                              )}
                            </p>
                            <For each={entry().postings} keyed={false}>
                              {(posting, i) => (
                                <section
                                  class="app-posting"
                                  aria-label={_(
                                    /* i18n */ {
                                      id: 'web.forms.App.114',
                                      message: '내역 {v0}',
                                      values: { v0: i + 1 },
                                    },
                                  )}
                                >
                                  <div class="app-posting-title">
                                    <strong>
                                      {_(/* i18n */ { id: 'web.forms.App.115', message: '내역 ' })}
                                      {i + 1}
                                    </strong>
                                    <Button
                                      variant="quiet"
                                      disabled={entry().postings.length <= 2}
                                      onClick={() =>
                                        updateEntry((old) => ({
                                          ...old,
                                          postings: old.postings.filter((_, index) => index !== i),
                                        }))
                                      }
                                      aria-label={_(
                                        /* i18n */ {
                                          id: 'web.forms.App.116',
                                          message: '내역 {v0} 삭제',
                                          values: { v0: i + 1 },
                                        },
                                      )}
                                    >
                                      {_(/* i18n */ { id: 'web.forms.App.117', message: '삭제' })}
                                    </Button>
                                  </div>
                                  <div class="app-posting-fields">
                                    <Field
                                      id={`entry-postings[${i}].accountName`}
                                      error={
                                        entryErrors()[`postings[${i}].accountName`]
                                          ? localMessage(
                                              entryErrors()[`postings[${i}].accountName`],
                                            )
                                          : undefined
                                      }
                                      label={_(
                                        /* i18n */ { id: 'web.forms.App.118', message: '항목' },
                                      )}
                                      list="ledger-account-options"
                                      value={posting().accountName}
                                      required
                                      onInput={(event) =>
                                        updateEntry((old) => ({
                                          ...old,
                                          postings: old.postings.map((p, index) =>
                                            index === i
                                              ? { ...p, accountName: event.currentTarget.value }
                                              : p,
                                          ),
                                        }))
                                      }
                                    />
                                    <Field
                                      id={`entry-postings[${i}].amount.value`}
                                      error={
                                        entryErrors()[`postings[${i}].amount.value`]
                                          ? localMessage(
                                              entryErrors()[`postings[${i}].amount.value`],
                                            )
                                          : undefined
                                      }
                                      label={_(
                                        /* i18n */ {
                                          id: 'web.forms.App.119',
                                          message: '금액 / 수량',
                                        },
                                      )}
                                      inputmode="decimal"
                                      autocomplete="off"
                                      spellcheck="false"
                                      value={posting().amount.value}
                                      required
                                      placeholder={_(
                                        /* i18n */ {
                                          id: 'web.forms.App.120',
                                          message: '예: -6500.00',
                                        },
                                      )}
                                      onInput={(event) =>
                                        updateEntry((old) => ({
                                          ...old,
                                          postings: old.postings.map((p, index) =>
                                            index === i
                                              ? {
                                                  ...p,
                                                  amount: {
                                                    ...p.amount,
                                                    value: event.currentTarget.value,
                                                  },
                                                }
                                              : p,
                                          ),
                                        }))
                                      }
                                    />
                                    <AssetUnitField
                                      requestContext={entry()}
                                      customValues={assetUnits.values()}
                                      onCommit={assetUnits.remember}
                                      aria-describedby="entry-asset-unit-help"
                                      id={`entry-postings[${i}].amount.commodity`}
                                      error={
                                        entryErrors()[`postings[${i}].amount.commodity`]
                                          ? localMessage(
                                              entryErrors()[`postings[${i}].amount.commodity`],
                                            )
                                          : undefined
                                      }
                                      label={_(
                                        /* i18n */ { id: 'web.forms.App.121', message: '자산' },
                                      )}
                                      value={posting().amount.commodity}
                                      required
                                      onValueChange={(commodity) =>
                                        updateEntry((old) => ({
                                          ...old,
                                          postings: old.postings.map((p, index) =>
                                            index === i
                                              ? { ...p, amount: { ...p.amount, commodity } }
                                              : p,
                                          ),
                                        }))
                                      }
                                      onInput={(event) =>
                                        updateEntry((old) => ({
                                          ...old,
                                          postings: old.postings.map((p, index) =>
                                            index === i
                                              ? {
                                                  ...p,
                                                  amount: {
                                                    ...p.amount,
                                                    commodity: event.currentTarget.value,
                                                  },
                                                }
                                              : p,
                                          ),
                                        }))
                                      }
                                    />
                                  </div>
                                  <Show when={posting().cost}>
                                    {(cost) => (
                                      <div class="app-posting-fields">
                                        <label class="field">
                                          {_(
                                            /* i18n */ {
                                              id: 'web.forms.App.122',
                                              message: '가격 방식',
                                            },
                                          )}
                                          <select
                                            value={cost().type}
                                            onChange={(event) =>
                                              updateEntry((old) => ({
                                                ...old,
                                                postings: old.postings.map((p, index) =>
                                                  index === i
                                                    ? {
                                                        ...p,
                                                        cost: {
                                                          ...p.cost!,
                                                          type: event.currentTarget.value as
                                                            | 'UNIT'
                                                            | 'TOTAL',
                                                        },
                                                      }
                                                    : p,
                                                ),
                                              }))
                                            }
                                          >
                                            <option value="UNIT">
                                              {_(
                                                /* i18n */ {
                                                  id: 'web.forms.App.123',
                                                  message: '단가',
                                                },
                                              )}
                                            </option>
                                            <option value="TOTAL">
                                              {_(
                                                /* i18n */ {
                                                  id: 'web.forms.App.124',
                                                  message: '총액',
                                                },
                                              )}
                                            </option>
                                          </select>
                                        </label>
                                        <Field
                                          label={_(
                                            /* i18n */ { id: 'web.forms.App.125', message: '가격' },
                                          )}
                                          value={cost().amount.value}
                                          inputmode="decimal"
                                          onInput={(event) =>
                                            updateEntry((old) => ({
                                              ...old,
                                              postings: old.postings.map((p, index) =>
                                                index === i
                                                  ? {
                                                      ...p,
                                                      cost: {
                                                        ...p.cost!,
                                                        amount: {
                                                          ...p.cost!.amount,
                                                          value: event.currentTarget.value,
                                                        },
                                                      },
                                                    }
                                                  : p,
                                              ),
                                            }))
                                          }
                                        />
                                        <AssetUnitField
                                          requestContext={entry()}
                                          label={_(
                                            /* i18n */ {
                                              id: 'web.forms.App.126',
                                              message: '가격 통화',
                                            },
                                          )}
                                          value={cost().amount.commodity}
                                          customValues={assetUnits.values()}
                                          onCommit={assetUnits.remember}
                                          onValueChange={(commodity) =>
                                            updateEntry((old) => ({
                                              ...old,
                                              postings: old.postings.map((p, index) =>
                                                index === i
                                                  ? {
                                                      ...p,
                                                      cost: {
                                                        ...p.cost!,
                                                        amount: { ...p.cost!.amount, commodity },
                                                      },
                                                    }
                                                  : p,
                                              ),
                                            }))
                                          }
                                          onInput={(event) =>
                                            updateEntry((old) => ({
                                              ...old,
                                              postings: old.postings.map((p, index) =>
                                                index === i
                                                  ? {
                                                      ...p,
                                                      cost: {
                                                        ...p.cost!,
                                                        amount: {
                                                          ...p.cost!.amount,
                                                          commodity: event.currentTarget.value,
                                                        },
                                                      },
                                                    }
                                                  : p,
                                              ),
                                            }))
                                          }
                                        />
                                      </div>
                                    )}
                                  </Show>
                                  <Field
                                    id={`entry-postings[${i}].memo`}
                                    error={
                                      entryErrors()[`postings[${i}].memo`]
                                        ? localMessage(entryErrors()[`postings[${i}].memo`])
                                        : undefined
                                    }
                                    label={_(
                                      /* i18n */ {
                                        id: 'web.forms.App.127',
                                        message: '내역 메모 (선택)',
                                      },
                                    )}
                                    maxlength={1000}
                                    value={posting().memo}
                                    onInput={(event) =>
                                      updateEntry((old) => ({
                                        ...old,
                                        postings: old.postings.map((p, index) =>
                                          index === i
                                            ? { ...p, memo: event.currentTarget.value }
                                            : p,
                                        ),
                                      }))
                                    }
                                  />
                                </section>
                              )}
                            </For>
                            <Button
                              variant="secondary"
                              class="app-add"
                              onClick={() =>
                                updateEntry((old) => ({
                                  ...old,
                                  postings: [
                                    ...old.postings,
                                    {
                                      accountName: '',
                                      memo: '',
                                      amount: {
                                        commodity: old.postings[0].amount.commodity,
                                        value: '',
                                      },
                                    },
                                  ],
                                }))
                              }
                            >
                              <Icon name="plus" />
                              {_(/* i18n */ { id: 'web.forms.App.128', message: '내역 추가' })}
                            </Button>
                            <div
                              class={`balance-check ${draft().balanced ? 'is-balanced' : ''}`}
                              role="status"
                            >
                              <Icon name={draft().balanced ? 'check' : 'alert'} />
                              <div>
                                {draft().balanced
                                  ? _(
                                      /* i18n */ {
                                        id: 'web.forms.App.129',
                                        message: '입력한 금액의 합계가 0입니다.',
                                      },
                                    )
                                  : _(
                                      /* i18n */ {
                                        id: 'web.forms.App.130',
                                        message: '입력한 금액의 합계를 확인해 주세요.',
                                      },
                                    )}
                                <For each={draft().sums} keyed={(sum) => sum.commodity}>
                                  {(sum) => (
                                    <span class="app-balance-sum">
                                      <Money
                                        commodity={
                                          sum().commodity ||
                                          _(
                                            /* i18n */ {
                                              id: 'web.forms.App.131',
                                              message: '자산 미입력',
                                            },
                                          )
                                        }
                                        value={sum().value}
                                      />
                                    </span>
                                  )}
                                </For>
                              </div>
                            </div>
                          </>
                        )}
                        <div class="form-divider">
                          <h4>{_(/* i18n */ { id: 'web.forms.App.132', message: '태그' })}</h4>
                          <Button
                            variant="quiet"
                            onClick={() =>
                              updateEntry((old) => ({
                                ...old,
                                tags: [...old.tags, { key: '', value: '' }],
                              }))
                            }
                          >
                            <Icon name="plus" />
                            {_(/* i18n */ { id: 'web.forms.App.133', message: '태그 추가' })}
                          </Button>
                        </div>
                        <For each={entry().tags} keyed={false}>
                          {(tag, i) => (
                            <div class="app-tag-entry">
                              <Field
                                id={`entry-tags[${i}].key`}
                                error={
                                  entryErrors()[`tags[${i}].key`]
                                    ? localMessage(entryErrors()[`tags[${i}].key`])
                                    : undefined
                                }
                                label={_(
                                  /* i18n */ {
                                    id: 'web.forms.App.134',
                                    message: '태그 {v0} 키',
                                    values: { v0: i + 1 },
                                  },
                                )}
                                value={tag().key}
                                onInput={(event) =>
                                  updateEntry((old) => ({
                                    ...old,
                                    tags: old.tags.map((t, index) =>
                                      index === i ? { ...t, key: event.currentTarget.value } : t,
                                    ),
                                  }))
                                }
                              />
                              <Field
                                id={`entry-tags[${i}].value`}
                                error={
                                  entryErrors()[`tags[${i}].value`]
                                    ? localMessage(entryErrors()[`tags[${i}].value`])
                                    : undefined
                                }
                                label={_(
                                  /* i18n */ {
                                    id: 'web.forms.App.135',
                                    message: '태그 {v0} 값',
                                    values: { v0: i + 1 },
                                  },
                                )}
                                value={tag().value}
                                onInput={(event) =>
                                  updateEntry((old) => ({
                                    ...old,
                                    tags: old.tags.map((t, index) =>
                                      index === i ? { ...t, value: event.currentTarget.value } : t,
                                    ),
                                  }))
                                }
                              />
                              <Button
                                variant="quiet"
                                aria-label={_(
                                  /* i18n */ {
                                    id: 'web.forms.App.136',
                                    message: '태그 {v0} 삭제',
                                    values: { v0: i + 1 },
                                  },
                                )}
                                onClick={() =>
                                  updateEntry((old) => ({
                                    ...old,
                                    tags: old.tags.filter((_, index) => index !== i),
                                  }))
                                }
                              >
                                {_(/* i18n */ { id: 'web.forms.App.137', message: '삭제' })}
                              </Button>
                            </div>
                          )}
                        </For>
                      </fieldset>
                      <div class="form-footer">
                        <p>
                          {pending()
                            ? _(
                                /* i18n */ {
                                  id: 'web.forms.App.138',
                                  message: '원래 요청의 저장 결과를 확인합니다.',
                                },
                              )
                            : _(
                                /* i18n */ {
                                  id: 'web.forms.App.139',
                                  message: '연결된 원장에 실제로 기록합니다.',
                                },
                              )}
                          <br />
                          <span>
                            {_(
                              /* i18n */ {
                                id: 'web.forms.App.140',
                                message: '⌘ / Ctrl + Enter로 저장',
                              },
                            )}
                          </span>
                        </p>
                        <Button type="submit" disabled={saving() || connecting()}>
                          {saving()
                            ? _(/* i18n */ { id: 'web.forms.App.141', message: '원장 확인 중…' })
                            : pending()
                              ? _(
                                  /* i18n */ {
                                    id: 'web.forms.App.142',
                                    message: '같은 요청으로 결과 확인',
                                  },
                                )
                              : _(/* i18n */ { id: 'web.forms.App.143', message: '거래 저장' })}
                          <Icon name="arrow" />
                        </Button>
                      </div>
                    </form>
                  )}
                  {screen() === 'prices' && (
                    <>
                      <form
                        class="app-filters app-price-filters"
                        onSubmit={(event) => {
                          event.preventDefault();
                          assetUnits.remember([commodity(), quoteCommodity()]);
                          prices.restart();
                        }}
                      >
                        <AssetUnitField
                          customValues={assetUnits.values()}
                          onCommit={assetUnits.remember}
                          aria-describedby="price-asset-unit-help"
                          label={_(/* i18n */ { id: 'web.forms.App.144', message: '자산' })}
                          value={commodity()}
                          placeholder={_(
                            /* i18n */ { id: 'web.forms.App.145', message: '예: USD, BTC' },
                          )}
                          onValueChange={setCommodity}
                          onInput={(event) => setCommodity(event.currentTarget.value)}
                        />
                        <AssetUnitField
                          customValues={assetUnits.values()}
                          onCommit={assetUnits.remember}
                          aria-describedby="price-asset-unit-help"
                          label={_(/* i18n */ { id: 'web.forms.App.146', message: '기준 자산' })}
                          value={quoteCommodity()}
                          placeholder={_(
                            /* i18n */ { id: 'web.forms.App.147', message: '예: KRW' },
                          )}
                          onValueChange={setQuoteCommodity}
                          onInput={(event) => setQuoteCommodity(event.currentTarget.value)}
                        />
                        <Button
                          variant="quiet"
                          onClick={() => {
                            setCommodity('');
                            setQuoteCommodity('');
                          }}
                        >
                          {_(/* i18n */ { id: 'web.forms.App.148', message: '필터 지우기' })}
                        </Button>
                      </form>
                      <p id="price-asset-unit-help" class="form-help asset-unit-help">
                        {_(
                          /* i18n */ {
                            id: 'web.forms.App.149',
                            message:
                              'KRW·USD 등 기본 통화를 검색하거나 BTC·AAPL·005930 같은 자산을 직접 입력할 수 있습니다. 1 자산의 시세를 기준 자산으로 표시합니다.',
                          },
                        )}
                      </p>
                      <RemoteStatus {...prices} count={prices.rows?.length ?? 0} />
                      <For each={prices.rows ?? []} keyed={false}>
                        {(price) => (
                          <div class="price-row">
                            <span class="row-copy price-asset-copy">
                              <strong>
                                <AssetIdentity commodity={price().commodity} />
                                <span class="muted"> / </span>
                                <AssetIdentity commodity={price().quoteCommodity} />
                              </strong>
                              <span>
                                {price().date} ·{' '}
                                {price().source ??
                                  _(/* i18n */ { id: 'web.forms.App.150', message: '출처 미기록' })}
                              </span>
                            </span>
                            <Money value={price().rate} commodity={price().quoteCommodity} />
                          </div>
                        )}
                      </For>
                      {!prices.loading && !prices.error && !prices.rows?.length && (
                        <Empty
                          title={_(
                            /* i18n */ {
                              id: 'web.forms.App.151',
                              message: '기록된 시세가 없습니다',
                            },
                          )}
                        />
                      )}
                      <MoreButton {...prices} />
                      <p class="list-footnote">
                        {_(
                          /* i18n */ {
                            id: 'web.forms.App.152',
                            message:
                              '1단위당 시세입니다. 잔액을 자동 환산하거나 서로 다른 자산을 합산하지 않습니다.',
                          },
                        )}
                      </p>
                    </>
                  )}

                  <div id="books-module-content" ref={setBooksTarget} />
                </div>
              </section>
            )}
            <footer class="app-footer">
              <span>
                {_(/* i18n */ { id: 'web.forms.App.153', message: 'hledger · 내 기록을 차분하게' })}
              </span>
              <a href={`${import.meta.env.BASE_URL}gallery/`}>
                {_(/* i18n */ { id: 'web.nav.gallery', message: '디자인 갤러리' })}{' '}
                <Icon name="arrow" />
              </a>
            </footer>
          </main>
        </div>
      </div>
    </AssetMetadataProvider>
  );
}
type Entry = {
  date: string;
  description: string;
  code: string;
  clientReference: string;
  postings: {
    accountName: string;
    memo: string;
    amount: { commodity: string; value: string };
    cost?: { type: 'UNIT' | 'TOTAL'; amount: { commodity: string; value: string } };
  }[];
  tags: { key: string; value: string }[];
};
function blankEntry(): Entry {
  return {
    date: today(),
    description: '',
    code: '',
    clientReference: '',
    postings: [
      { accountName: '', memo: '', amount: { commodity: 'KRW', value: '' } },
      { accountName: '', memo: '', amount: { commodity: 'KRW', value: '' } },
    ],
    tags: [],
  };
}
function PeriodBalances(props: {
  detail: AccountDetail;
  from: string;
  to: string;
  includeSubaccounts: boolean;
}) {
  const { _ } = useLingui();
  const zeroOpening = () => !props.from || props.from === '0001-01-01';
  const amounts = createMemo(() => {
    const amounts = new Map<string, { opening: string; movement: string }>();
    for (const amount of props.detail.opening)
      amounts.set(amount.commodity, {
        opening: zeroOpening() ? '0' : amount.value,
        movement: '0',
      });
    for (const amount of props.detail.movements) {
      const current = amounts.get(amount.commodity) ?? { opening: '0', movement: '0' };
      amounts.set(amount.commodity, { ...current, movement: amount.value });
    }
    return Array.from(amounts, ([commodity, amount]) => ({ commodity, ...amount }));
  });
  return (
    <section
      class="app-period"
      aria-label={_(/* i18n */ { id: 'web.forms.App.155', message: '항목 기간 잔액' })}
    >
      <div class="app-period-title">
        <strong>{props.detail.fullName}</strong>
        <span>
          {props.from || _(/* i18n */ { id: 'web.forms.App.156', message: '원장 시작' })} ~{' '}
          {props.to || _(/* i18n */ { id: 'web.forms.App.157', message: '전체 기간' })} ·{' '}
          {props.includeSubaccounts
            ? _(/* i18n */ { id: 'web.forms.App.158', message: '하위 항목 포함' })
            : _(/* i18n */ { id: 'web.forms.App.159', message: '항목 자체' })}
          {_(/* i18n */ { id: 'web.forms.App.160', message: ' · 금액은 날짜·항목 범위 기준' })}
        </span>
      </div>
      <For each={amounts()} keyed={(amount) => amount.commodity}>
        {(amount) => (
          <dl>
            <div>
              <dt>{_(/* i18n */ { id: 'web.forms.App.161', message: '기초' })}</dt>
              <dd>
                <Money commodity={amount().commodity} value={amount().opening} />
              </dd>
            </div>
            <div>
              <dt>{_(/* i18n */ { id: 'web.forms.App.162', message: '기간 증감' })}</dt>
              <dd>
                <Money commodity={amount().commodity} value={amount().movement} />
              </dd>
            </div>
            <div>
              <dt>{_(/* i18n */ { id: 'web.forms.App.163', message: '기말' })}</dt>
              <dd>
                <Money
                  commodity={amount().commodity}
                  value={addDecimals(amount().opening, amount().movement)}
                />
              </dd>
            </div>
          </dl>
        )}
      </For>
    </section>
  );
}
