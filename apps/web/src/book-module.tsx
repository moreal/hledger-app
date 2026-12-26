import { Portal } from '@solidjs/web';
import type { MessageDescriptor } from '@lingui/core';
import {
  createEffect,
  createMemo,
  createSignal,
  lazy,
  Loading,
  onSettled,
  Show,
  untrack,
} from 'solid-js';
import { translateError, useLingui } from '../../../packages/i18n/src/solid';
import {
  createLedgerClient,
  isValidBookConfirmation,
  newIdempotencyKey,
  subtractDecimals,
  type BooksQuery,
  type PurchaseBookInput,
  type DisposeBookInput,
} from '../../../packages/client/index';
import { normalizeBookCoverUrl } from '../../../packages/domain/src/book-cover-url';
import { normalizeIsbn } from '../../../packages/domain/src/books';

import { Button, Notice } from '../../../packages/ui-web/src/index';
import { ExplicitBookLookup } from './book-lookup';
import {
  acceptsBooksFeature,
  updateBooksFeature,
  inspectPending,
  readPending,
} from './book-recovery';
type BookNotice = string | MessageDescriptor;

type Client = ReturnType<typeof createLedgerClient>;
type Book = NonNullable<BooksQuery['books']>[number];
export type BookRequest =
  | { kind: 'purchase'; input: PurchaseBookInput }
  | { kind: 'dispose'; input: DisposeBookInput };
const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const blankPurchase = () => ({
  date: today(),
  isbn: '',
  title: '',
  authors: '',
  coverUrl: '',
  price: '',
  currency: 'KRW',
  assetAccount: 'assets:books',
  cashAccount: '',
});
export const blankDisposal = () => ({
  date: today(),
  kind: 'SELL',
  proceeds: '',
  fee: '0',
  cashAccount: '',
  gainAccount: 'income:books',
  lossAccount: 'expenses:books',
  feeAccount: 'expenses:fees',
});
const amount = (value: string) => /^\d+(?:\.\d+)?$/.test(value) && value.length <= 100;

function safeBookCoverUrl(value?: string | null): string | undefined {
  return normalizeBookCoverUrl(value) ?? undefined;
}
export const booksModule = { moduleId: 'books', version: 1, load: () => import('./Books') };
export const builtInBookModules = [booksModule] as const;
export function useBookController(props: {
  client: Client;
  revision: number;
  disabled: boolean;
  enabled: boolean;
  lookupAllowed: boolean;
  onPendingChange: (pending: boolean) => void;
  onChanged: () => void;
  onCapabilityRefresh: () => void;
}) {
  const { _ } = useLingui();
  function displayNotice(value: unknown): string {
    if (typeof value === 'string') return value;
    if (value && typeof value === 'object' && 'id' in value) return _(value as MessageDescriptor);
    return translateError(value);
  }
  const storageKey = untrack(() => `hledger.book-request:${props.client.identity}`);
  const recovery = readPending(storageKey);
  const [pending, setPending] = createSignal<BookRequest | null>(recovery.request);
  const [storageError, setStorageError] = createSignal<BookNotice>(recovery.error);
  const [purchase, setPurchase] = createSignal(blankPurchase());
  let automaticAuthors: string[] | null = null;
  let manualMetadata = { title: false, authors: false };
  const lookupRequest = new ExplicitBookLookup();
  const [lookup, setLookup] = createSignal<{
    status: 'idle' | 'loading' | 'found' | 'missing' | 'unavailable';
    isbn?: string;
    sourceUrl?: string | null;
    coverSource?: string | null;
    coverSourceUrl?: string | null;
    attribution?: string | null;
  }>({ status: 'idle' });
  const [disposal, setDisposal] = createSignal(blankDisposal());
  const [selected, setSelected] = createSignal('');
  const [books, setBooks] = createSignal<Book[]>([]);
  const [loading, setLoading] = createSignal(false);
  const [loadError, setLoadError] = createSignal<BookNotice>('');
  const [message, setMessage] = createSignal<BookNotice>('');
  const [saving, setSaving] = createSignal(false);
  const [status, setStatus] = createSignal('ALL');
  let busy = false;
  createEffect(
    () => Boolean(pending() || saving() || storageError()),
    (unresolved) => {
      props.onPendingChange(unresolved);
    },
  );
  createEffect(
    () => ({ client: props.client, revision: props.revision, enabled: props.enabled }),
    ({ client, enabled }) => {
      if (!enabled) return;
      let active = true;
      setLoading(true);
      setLoadError('');
      client
        .books()
        .then((result) => {
          if (!active) return;
          if (result.data?.books) setBooks(result.data.books);
          if (result.errors?.some((error) => error.extensions?.code === 'FEATURE_DISABLED'))
            props.onCapabilityRefresh();
          setLoadError(
            result.errors?.map((error) => error.message).join(' · ') ||
              (!result.data?.books
                ? /* i18n */ { id: 'web.books.6', message: '책 목록을 확인하지 못했습니다.' }
                : ''),
          );
        })
        .catch(() => {
          if (active)
            setLoadError(
              /* i18n */ {
                id: 'web.books.7',
                message: '책 목록을 읽지 못했습니다. 연결 상태를 확인해 주세요.',
              },
            );
        })
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    },
  );
  const book = () => books().find((item) => item.id === selected());
  const locked = createMemo(
    () => !props.enabled || props.disabled || saving() || Boolean(pending() || storageError()),
  );
  const normalizedIsbn = createMemo(() => {
    try {
      return normalizeIsbn(purchase().isbn);
    } catch {
      return '';
    }
  });
  createEffect(
    () => ({
      client: props.client,
      isbn: normalizedIsbn(),
      allowed: props.lookupAllowed && !locked(),
    }),
    ({ allowed }) => {
      if (!allowed) {
        lookupRequest.cancel();
        setLookup((current) => (current.status === 'loading' ? { status: 'idle' } : current));
      }
      return () => {
        lookupRequest.cancel();
      };
    },
  );
  function startLookup() {
    const isbn = normalizedIsbn();
    const client = props.client;
    if (!props.lookupAllowed || !isbn || locked()) return;
    setLookup({ status: 'loading', isbn });
    void lookupRequest.start(
      () => client.bookMetadata(isbn),
      (result) => {
        if (locked() || busy) return;
        const metadata = result.data?.bookMetadata;
        if (result.errors?.some((error) => error.extensions?.code === 'FEATURE_DISABLED'))
          props.onCapabilityRefresh();
        if (result.errors?.length || !metadata || metadata.status === 'UNAVAILABLE') {
          setLookup({ status: 'unavailable', isbn });
          return;
        }
        if (metadata.status !== 'FOUND' || !metadata.book || metadata.book.isbn !== isbn) {
          setLookup({ status: 'missing', isbn });
          return;
        }
        const found = metadata.book;
        automaticAuthors = found.authors;
        setLookup({
          status: 'found',
          isbn,
          sourceUrl: found.sourceUrl,
          coverSource: found.coverSource,
          coverSourceUrl: found.coverSourceUrl,
          attribution: found.attribution,
        });
        setPurchase((current) => ({
          ...current,
          title: manualMetadata.title ? current.title : found.title,
          authors: manualMetadata.authors ? current.authors : found.authors.join('; '),
          coverUrl: safeBookCoverUrl(found.coverUrl) ?? '',
        }));
      },
      () => {
        if (!locked() && !busy) setLookup({ status: 'unavailable', isbn });
      },
    );
  }
  function updatePurchase(key: keyof ReturnType<typeof purchase>, value: string) {
    if (locked()) return;
    if (key === 'title' || key === 'authors') manualMetadata[key] = true;
    if (key === 'isbn') {
      let nextIsbn = '';
      try {
        nextIsbn = normalizeIsbn(value);
      } catch {
        /* Partial input clears stale metadata. */
      }
      if (nextIsbn !== normalizedIsbn()) {
        automaticAuthors = null;
        lookupRequest.cancel();
        setLookup({ status: 'idle' });
        setPurchase((current) => ({
          ...current,
          isbn: value,
          title: manualMetadata.title ? current.title : '',
          authors: manualMetadata.authors ? current.authors : '',
          coverUrl: '',
        }));
        return;
      }
    }
    setPurchase((current) => ({ ...current, [key]: value }));
  }
  const settlement = createMemo(() => {
    const held = book();
    const { proceeds, fee } = disposal();
    if (!held || !amount(proceeds) || !amount(fee)) return undefined;
    const net = subtractDecimals(proceeds, fee);
    return { net, gain: subtractDecimals(net, held.purchasePrice.value) };
  });
  async function send(request: BookRequest) {
    if (
      busy ||
      !props.enabled ||
      props.disabled ||
      storageError() ||
      (pending() && JSON.stringify(pending()) !== JSON.stringify(request))
    )
      return;
    // Persist the exact request and key before any network write, including retries.
    try {
      localStorage.setItem(storageKey, JSON.stringify(request));
    } catch {
      setStorageError(
        /* i18n */ {
          id: 'web.books.8',
          message:
            '확인 정보를 브라우저에 보관하지 못해 요청을 보내지 않았습니다. 저장소 접근을 복구한 뒤 다시 열어 주세요.',
        },
      );
      return;
    }
    const client = props.client;
    const wasPending = pending() !== null;
    busy = true;
    setSaving(true);
    setPending(request);
    props.onPendingChange(true);
    setMessage('');
    try {
      const result =
        request.kind === 'purchase'
          ? await client.purchaseBook(request.input)
          : await client.disposeBook(request.input);
      props.onCapabilityRefresh();
      const payload =
        result.data &&
        ('purchaseBook' in result.data ? result.data.purchaseBook : result.data.disposeBook);
      if (isValidBookConfirmation(payload, request.input.idempotencyKey)) {
        try {
          localStorage.removeItem(storageKey);
        } catch {
          setStorageError(
            /* i18n */ {
              id: 'web.books.9',
              message:
                '저장은 확인했지만 재시도 정보를 지우지 못했습니다. 브라우저 저장소를 복구해 주세요.',
            },
          );
        }
        setPending(null);
        automaticAuthors = null;
        manualMetadata = { title: false, authors: false };
        setPurchase(blankPurchase());
        setSelected('');
        setDisposal(blankDisposal());
        setMessage(/* i18n */ { id: 'web.books.10', message: '책 기록을 원장에 저장했습니다.' });
        props.onChanged();
      } else if (
        !wasPending &&
        payload?.errors.length &&
        !payload.book &&
        !payload.errors.some((error) => error.code === 'FEATURE_DISABLED')
      ) {
        try {
          localStorage.removeItem(storageKey);
          setPending(null);
        } catch {
          setStorageError(
            /* i18n */ {
              id: 'web.books.11',
              message:
                '거부된 요청의 확인 정보를 지우지 못했습니다. 브라우저 저장소를 복구해 주세요.',
            },
          );
        }
        setMessage(payload.errors.map((error) => error.message).join(' · '));
      } else {
        // Even a rejected retry must not replace an earlier unknown write.
        setMessage(
          /* i18n */ {
            id: 'web.books.unconfirmed',
            message: '저장 결과를 확인해야 합니다. 같은 요청으로 다시 확인해 주세요.{detail}',
            values: {
              detail: payload?.errors.length
                ? ` ${payload.errors.map((error) => error.message).join(' · ')}`
                : '',
            },
          },
        );
      }
    } catch {
      props.onCapabilityRefresh();
      setMessage(
        /* i18n */ {
          id: 'web.books.12',
          message:
            '저장 결과가 불명확합니다. 입력과 요청 키를 보관했습니다. 같은 요청으로 결과를 확인해 주세요.',
        },
      );
    } finally {
      busy = false;
      setSaving(false);
    }
  }
  function submitPurchase(event: SubmitEvent) {
    event.preventDefault();
    if (locked()) return;
    try {
      normalizeIsbn(purchase().isbn);
    } catch {
      setMessage(
        /* i18n */ { id: 'web.books.13', message: '유효한 ISBN-10 또는 ISBN-13을 입력해 주세요.' },
      );
      return;
    }
    if (
      !purchase().title.trim() ||
      [...purchase().title.trim()].length > 200 ||
      !purchase().date ||
      !amount(purchase().price) ||
      !/[1-9]/.test(purchase().price) ||
      !purchase().currency.trim() ||
      !purchase().assetAccount.trim() ||
      !purchase().cashAccount.trim()
    ) {
      setMessage(
        /* i18n */ {
          id: 'web.books.14',
          message: '제목, 날짜, 양수인 구입 금액, 통화와 계좌를 입력해 주세요.',
        },
      );
      return;
    }
    const authors =
      !manualMetadata.authors && automaticAuthors
        ? automaticAuthors
        : purchase()
            .authors.split(';')
            .map((name) => name.trim())
            .filter(Boolean);
    if (authors.length > 20 || authors.some((name) => name.length > 200)) {
      setMessage(
        /* i18n */ {
          id: 'web.books.15',
          message: '저자는 20명까지, 각 이름은 200자까지 입력해 주세요.',
        },
      );
      return;
    }
    void send({
      kind: 'purchase',
      input: {
        idempotencyKey: newIdempotencyKey(),
        date: purchase().date,
        isbn: purchase().isbn,
        title: purchase().title.trim(),
        authors,
        ...(purchase().coverUrl ? { coverUrl: purchase().coverUrl } : {}),
        purchasePrice: { value: purchase().price, commodity: purchase().currency.trim() },
        assetAccount: purchase().assetAccount.trim(),
        cashAccount: purchase().cashAccount.trim(),
      },
    });
  }
  function submitDisposal(event: SubmitEvent) {
    event.preventDefault();
    const held = book();
    if (locked() || !held) return;
    const sell = disposal().kind === 'SELL';
    if (
      !disposal().date ||
      !disposal().lossAccount.trim() ||
      (sell &&
        (!amount(disposal().proceeds) ||
          !amount(disposal().fee) ||
          !disposal().cashAccount.trim() ||
          !disposal().gainAccount.trim() ||
          (/[1-9]/.test(disposal().fee) && !disposal().feeAccount.trim())))
    ) {
      setMessage(
        /* i18n */ {
          id: 'web.books.16',
          message: '처분 날짜와 손실 비용 항목, 판매 금액과 필요한 계좌를 확인해 주세요.',
        },
      );
      return;
    }
    void send({
      kind: 'dispose',
      input: {
        idempotencyKey: newIdempotencyKey(),
        copyId: held.id,
        date: disposal().date,
        kind: sell ? 'SELL' : 'DISCARD',
        lossAccount: disposal().lossAccount.trim(),
        ...(sell
          ? {
              cashAccount: disposal().cashAccount.trim(),
              saleProceeds: { value: disposal().proceeds, commodity: held.purchasePrice.commodity },
              fee: disposal().fee,
              feeAccount: disposal().feeAccount.trim(),
              gainAccount: disposal().gainAccount.trim(),
            }
          : {}),
      },
    });
  }
  async function recover() {
    const request = pending();
    const client = props.client;
    if (!request || saving() || storageError()) return;
    setSaving(true);
    try {
      if (
        await inspectPending(
          request,
          storageKey,
          async (request) => (await client.bookRequestStatus(request)).data?.bookRequestStatus,
          localStorage,
        )
      ) {
        setPending(null);
        props.onChanged();
      }
    } catch {
      /* Unknown outcomes retain the exact durable request. */
    } finally {
      setSaving(false);
    }
  }
  return {
    displayNotice,
    storageError,
    message,
    pending,
    saving,
    send,
    purchase,
    updatePurchase,
    disposal,
    setDisposal,
    setSelected,
    books,
    loading,
    loadError,
    locked,
    normalizedIsbn,
    lookup,
    startLookup,
    settlement,
    book,
    status,
    setStatus,
    submitPurchase,
    submitDisposal,
    setMessage,
    disabled: () => props.disabled,
    recover,
  };
}
export type BookController = ReturnType<typeof useBookController>;

const LazyBooks = lazy(() => booksModule.load().then((module) => ({ default: module.Books })));
export function BookModuleHost(props: {
  client: Client;
  ledgerId: string;
  revision: number;
  settings: boolean;
  visible: boolean;
  disabled: boolean;
  contentTarget: Element | undefined;
  onPendingChange: (pending: boolean) => void;
  onChanged: () => void;
  onEnabled: (enabled: boolean) => void;
}) {
  const { _ } = useLingui();
  const [feature, setFeature] =
    createSignal<Awaited<ReturnType<Client['ledgerFeatures']>>['data']>();
  const [featureError, setFeatureError] = createSignal(false);
  const [changing, setChanging] = createSignal(false);
  const [operationError, setOperationError] = createSignal(false);
  let refreshSerial = 0;
  function refresh() {
    const serial = ++refreshSerial;
    const { client, ledgerId } = untrack(() => ({
      client: props.client,
      ledgerId: props.ledgerId,
    }));
    setFeature(undefined);
    void client
      .ledgerFeatures()
      .then((result) => {
        if (serial !== refreshSerial) return;
        if (
          result.errors?.length ||
          result.data?.ledgerFeatures.ledgerId !== ledgerId ||
          !acceptsBooksFeature(result.data?.ledgerFeatures.books)
        ) {
          setFeatureError(true);
          return;
        }
        setFeature(result.data);
        setFeatureError(false);
      })
      .catch(() => {
        if (serial === refreshSerial) setFeatureError(true);
      });
  }
  const capabilities = () => {
    const books = feature()?.ledgerFeatures.books;
    return acceptsBooksFeature(books) ? books : undefined;
  };
  const enabled = createMemo(
    () =>
      capabilities()?.enabled === true &&
      capabilities()?.moduleId === booksModule.moduleId &&
      capabilities()?.canRead === true,
  );
  const lookupAllowed = createMemo(
    () => props.visible && !props.settings && capabilities()?.canLookupMetadata === true,
  );
  const controller = useBookController({
    get client() {
      return props.client;
    },
    get revision() {
      return props.revision;
    },
    get enabled() {
      return enabled();
    },
    get lookupAllowed() {
      return lookupAllowed();
    },
    get disabled() {
      return props.disabled || changing() || !capabilities()?.canWrite;
    },
    onPendingChange: (pending) => props.onPendingChange(pending),
    onChanged: () => props.onChanged(),
    onCapabilityRefresh: refresh,
  });
  const unresolved = () =>
    Boolean(controller.pending() || controller.storageError() || controller.saving());
  createEffect(
    () => ({ client: props.client, ledgerId: props.ledgerId, revision: props.revision }),
    () => {
      refresh();
      return () => {
        refreshSerial++;
      };
    },
  );
  createEffect(enabled, (enabled) => {
    props.onEnabled(enabled);
  });
  onSettled(() => {
    window.addEventListener('online', refresh);
    return () => window.removeEventListener('online', refresh);
  });
  async function toggle() {
    const current = capabilities();
    const client = props.client;
    const next = !enabled();
    if (!current || changing() || (!next && unresolved())) return;
    setChanging(true);
    setOperationError(false);
    const updated = await updateBooksFeature(
      () => client.setBooksEnabled(next, current.version, unresolved()),
      refresh,
    );
    setOperationError(!updated);
    setChanging(false);
  }
  return (
    <>
      {props.settings && (
        <section>
          <h3>{_(/* i18n */ { id: 'books.module.optional', message: '선택 기능 · 책' })}</h3>
          <Button
            disabled={!capabilities() || changing() || (enabled() && unresolved())}
            onClick={() => void toggle()}
          >
            {enabled()
              ? _(/* i18n */ { id: 'books.module.disable', message: '책 기능 끄기' })
              : _(/* i18n */ { id: 'books.module.enable', message: '책 기능 켜기' })}
          </Button>
          {(featureError() || operationError()) && (
            <p role="alert">
              {_(
                /* i18n */ {
                  id: 'books.module.capabilityError',
                  message: '책 기능 상태를 확인하지 못했습니다. 다시 연결해 주세요.',
                },
              )}
            </p>
          )}
        </section>
      )}
      {(controller.pending() || controller.storageError()) && (
        <section>
          <Notice
            title={_(
              /* i18n */ { id: 'books.recovery.required', message: '책 요청 결과 확인 필요' },
            )}
          >
            {controller.displayNotice(controller.storageError()) ||
              _(
                /* i18n */ {
                  id: 'books.recovery.retained',
                  message:
                    '같은 요청과 키를 보관했습니다. 결과가 불명확하면 책 기능을 켠 뒤 명시적으로 다시 보내세요.',
                },
              )}
          </Notice>
          <Button
            disabled={
              !controller.pending() || controller.saving() || Boolean(controller.storageError())
            }
            onClick={() => void controller.recover()}
          >
            {_(/* i18n */ { id: 'books.recovery.inspect', message: '저장 결과만 확인' })}
          </Button>
        </section>
      )}
      <Show when={enabled() && props.visible && !props.settings && props.contentTarget}>
        {(target) => (
          <Portal mount={target()}>
            <Loading>
              <LazyBooks controller={controller} />
            </Loading>
          </Portal>
        )}
      </Show>
    </>
  );
}
