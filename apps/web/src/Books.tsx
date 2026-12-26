import type { ComponentProps } from '@solidjs/web';
import { createSignal, For, omit, Show } from 'solid-js';
import { useLingui } from '../../../packages/i18n/src/solid';
import { blankDisposal, type BookController, type BookRequest } from './book-module';
import { normalizeBookCoverUrl } from '../../../packages/domain/src/book-cover-url';
import { normalizeIsbn } from '../../../packages/domain/src/books';
import { Badge, Button, Field, Money, Notice } from '../../../packages/ui-web/src/index';

function safeBookUrl(value?: string | null): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}
function safeBookCoverUrl(value?: string | null): string | undefined {
  return normalizeBookCoverUrl(value) ?? undefined;
}
type CoverCreditProps = {
  url?: string | null;
  isbn: string;
  source?: string | null;
  sourceUrl?: string | null;
};
function coverCredit(props: CoverCreditProps) {
  const cover = safeBookCoverUrl(props.url);
  if (!cover) return undefined;
  const coverLocation = new URL(cover);
  const aladin = coverLocation.hostname === 'image.aladin.co.kr';
  const openLibrary = coverLocation.hostname === 'covers.openlibrary.org';
  const yes24Id =
    coverLocation.hostname === 'image.yes24.com'
      ? /^\/goods\/(\d+)\/xl$/.exec(coverLocation.pathname)?.[1]
      : undefined;
  let canonicalIsbn: string;
  try {
    canonicalIsbn = normalizeIsbn(props.isbn);
  } catch {
    return undefined;
  }
  const provider = aladin ? 'Aladin' : yes24Id ? 'YES24' : openLibrary ? 'Open Library' : undefined;
  const fallback = aladin
    ? 'https://www.aladin.co.kr/'
    : yes24Id
      ? `https://www.yes24.com/Product/Goods/${yes24Id}`
      : openLibrary
        ? `https://openlibrary.org/isbn/${canonicalIsbn}`
        : 'https://www.nl.go.kr/';
  let link = fallback;
  const supplied = safeBookUrl(props.sourceUrl);
  // YES24 credits always use the exact canonical product route derived from the image.
  if (supplied && props.source && !yes24Id) {
    const location = new URL(supplied);
    const host = location.hostname;
    if (
      aladin
        ? host === 'www.aladin.co.kr' &&
          !location.port &&
          location.pathname === '/shop/wproduct.aspx' &&
          /^\?ItemId=\d+$/.test(location.search) &&
          !location.hash
        : openLibrary
          ? ['openlibrary.org', 'www.openlibrary.org'].includes(host)
          : ['nl.go.kr', 'www.nl.go.kr'].includes(host)
    )
      link = supplied;
  }
  return { provider, link };
}
function CoverCredit(props: CoverCreditProps) {
  const { _ } = useLingui();
  return (
    <Show when={coverCredit(props)}>
      {(credit) => (
        <p class="form-help">
          {_(/* i18n */ { id: 'web.books.3', message: '표지 출처:' })}{' '}
          <a href={credit().link} target="_blank" rel="noreferrer">
            {credit().provider ?? _(/* i18n */ { id: 'web.books.2', message: '국립중앙도서관' })}
          </a>
        </p>
      )}
    </Show>
  );
}
function BookCover(props: { url?: string | null; title: string }) {
  const { _ } = useLingui();
  const source = () => safeBookCoverUrl(props.url);
  const [failedSource, setFailedSource] = createSignal<string>();
  return (
    <div class="book-cover">
      {source() && source() !== failedSource() ? (
        <img
          src={source()}
          alt={_(
            /* i18n */ {
              id: 'books.coverAlt',
              message: '{title} 표지',
              values: { title: props.title || _(/* i18n */ { id: 'web.books.4', message: '책' }) },
            },
          )}
          width={96}
          height={144}
          loading="lazy"
          referrerpolicy="no-referrer"
          onError={() => setFailedSource(source())}
        />
      ) : (
        <span>{_(/* i18n */ { id: 'web.books.5', message: '표지 없음' })}</span>
      )}
    </div>
  );
}

export function Books(props: { controller: BookController }) {
  const { _ } = useLingui();
  const {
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
    disabled,
  } = props.controller;
  const pendingLabel = (request: BookRequest) =>
    request.kind === 'purchase'
      ? _(
          /* i18n */ {
            id: 'web.books.pendingPurchase',
            message: '책 구입 · {title}',
            values: { title: request.input.title },
          },
        )
      : request.input.kind === 'SELL'
        ? _(
            /* i18n */ {
              id: 'web.books.pendingSale',
              message: '책 판매 · {copyId}',
              values: { copyId: request.input.copyId },
            },
          )
        : _(
            /* i18n */ {
              id: 'web.books.pendingDiscard',
              message: '책 폐기 · {copyId}',
              values: { copyId: request.input.copyId },
            },
          );
  const PurchaseField = (
    field: Omit<ComponentProps<typeof Field>, 'value' | 'onInput'> & {
      name: keyof ReturnType<typeof purchase>;
    },
  ) => (
    <Field
      required
      {...omit(field, 'name')}
      value={purchase()[field.name]}
      onInput={(event) => updatePurchase(field.name, event.currentTarget.value)}
    />
  );
  const DisposalField = (
    field: Omit<ComponentProps<typeof Field>, 'value' | 'onInput'> & {
      name: keyof ReturnType<typeof disposal>;
    },
  ) => (
    <Field
      required
      {...omit(field, 'name')}
      value={disposal()[field.name]}
      onInput={(event) => {
        const value = event.currentTarget.value;
        setDisposal((current) => ({ ...current, [field.name]: value }));
      }}
    />
  );
  return (
    <section
      class="books-view"
      aria-label={_(/* i18n */ { id: 'web.books.17', message: '책 관리' })}
    >
      {Boolean(storageError()) && (
        <Notice
          tone="danger"
          title={_(/* i18n */ { id: 'web.books.18', message: '책 요청 확인 정보 보관 필요' })}
        >
          {displayNotice(storageError())}
        </Notice>
      )}
      {Boolean(message()) && (
        <div role="status">
          <Notice
            tone={pending() ? 'warning' : 'neutral'}
            title={
              pending()
                ? _(/* i18n */ { id: 'web.books.19', message: '저장 결과 확인 필요' })
                : _(/* i18n */ { id: 'web.books.20', message: '책 기록 안내' })
            }
          >
            {displayNotice(message())}
          </Notice>
        </div>
      )}
      <Show when={pending()}>
        {(request) => (
          <div class="app-posting">
            <p>
              {_(/* i18n */ { id: 'web.books.21', message: '확인 중인 요청:' })}{' '}
              {pendingLabel(request())} · {request().input.date}
            </p>
            <p class="form-help">
              {_(
                /* i18n */ {
                  id: 'web.books.24',
                  message:
                    '입력을 고정했습니다. 다른 화면으로 이동하거나 다시 연결해도 같은 요청으로 결과를 확인합니다.',
                },
              )}
            </p>
            <Button
              disabled={saving() || disabled() || Boolean(storageError())}
              onClick={() => void send(request())}
            >
              {saving()
                ? _(/* i18n */ { id: 'web.books.25', message: '원장 확인 중…' })
                : _(/* i18n */ { id: 'web.books.26', message: '같은 요청으로 결과 확인' })}
            </Button>
          </div>
        )}
      </Show>
      <form onSubmit={submitPurchase} class="app-posting">
        <h4>{_(/* i18n */ { id: 'web.books.27', message: '책 구입 기록' })}</h4>
        <p class="form-help">
          {_(
            /* i18n */ {
              id: 'web.books.28',
              message:
                '구입 금액을 책 자산으로 보관합니다. 같은 ISBN도 구입할 때마다 별개의 한 권으로 등록합니다.',
            },
          )}
        </p>
        <fieldset disabled={locked()} class="app-fieldset">
          <div class="app-entry-extra">
            <PurchaseField
              name="date"
              label={_(/* i18n */ { id: 'web.books.29', message: '구입 날짜' })}
              type="date"
            />
            <PurchaseField name="isbn" label="ISBN" placeholder="978…" maxlength={32} />
            <PurchaseField
              name="title"
              label={_(/* i18n */ { id: 'web.books.30', message: '책 제목' })}
              maxlength={200}
            />
            <PurchaseField
              name="authors"
              label={_(/* i18n */ { id: 'web.books.31', message: '저자 (선택)' })}
              required={false}
              hint={_(
                /* i18n */ {
                  id: 'web.books.32',
                  message: '여러 저자는 세미콜론(;)으로 구분해 주세요.',
                },
              )}
            />
            <PurchaseField
              name="price"
              label={_(/* i18n */ { id: 'web.books.33', message: '구입 금액 (장부가액)' })}
              inputmode="decimal"
            />
            <PurchaseField
              name="currency"
              label={_(/* i18n */ { id: 'web.books.34', message: '구입 결제 자산' })}
              maxlength={32}
            />
            <PurchaseField
              name="assetAccount"
              label={_(/* i18n */ { id: 'web.books.35', message: '책 자산 계좌' })}
            />
            <PurchaseField
              name="cashAccount"
              label={_(/* i18n */ { id: 'web.books.36', message: '결제 계좌' })}
            />
          </div>
          <div class="book-metadata" aria-live="polite">
            {purchase().isbn && <BookCover url={purchase().coverUrl} title={purchase().title} />}
            <div>
              {lookup().status === 'loading' && (
                <p role="status">
                  {_(
                    /* i18n */ {
                      id: 'web.books.37',
                      message: 'ISBN으로 책 정보를 찾고 있습니다… 직접 입력해도 됩니다.',
                    },
                  )}
                </p>
              )}
              {lookup().status === 'found' && (
                <p class="form-help">
                  {_(
                    /* i18n */ {
                      id: 'web.books.38',
                      message: '책 정보를 불러왔습니다. 제목과 저자를 확인하고 수정해 주세요.',
                    },
                  )}
                  {lookup().attribution && <> {lookup().attribution}</>}
                  {safeBookUrl(lookup().sourceUrl) && (
                    <>
                      {' '}
                      <a href={safeBookUrl(lookup().sourceUrl)} target="_blank" rel="noreferrer">
                        {_(/* i18n */ { id: 'web.books.39', message: '서지 정보 출처' })}
                      </a>
                    </>
                  )}
                </p>
              )}
              <CoverCredit
                url={purchase().coverUrl}
                isbn={purchase().isbn}
                source={lookup().coverSource}
                sourceUrl={lookup().coverSourceUrl}
              />
              {lookup().status === 'missing' && (
                <p class="form-help">
                  {_(
                    /* i18n */ {
                      id: 'web.books.40',
                      message:
                        '이 ISBN의 책 정보를 찾지 못했습니다. 제목과 저자를 직접 입력해 주세요.',
                    },
                  )}
                </p>
              )}
              {lookup().status === 'unavailable' && (
                <p class="form-help">
                  {_(
                    /* i18n */ {
                      id: 'web.books.41',
                      message:
                        '책 정보 조회가 잠시 어렵습니다. 제목과 저자를 직접 입력해 기록할 수 있습니다.',
                    },
                  )}
                </p>
              )}
              {!normalizedIsbn() && purchase().isbn && (
                <p class="form-help">
                  {_(
                    /* i18n */ {
                      id: 'web.books.42',
                      message: '유효한 ISBN을 입력한 뒤 책 정보 찾기를 눌러 주세요.',
                    },
                  )}
                </p>
              )}
              {normalizedIsbn() && lookup().status !== 'loading' && (
                <Button variant="quiet" onClick={startLookup}>
                  {_(/* i18n */ { id: 'web.books.43', message: '책 정보 다시 찾기' })}
                </Button>
              )}
            </div>
          </div>
          <div class="form-footer">
            <p>{_(/* i18n */ { id: 'web.books.44', message: '책 자산 증가 / 결제 계좌 출금' })}</p>
            <Button type="submit">
              {_(/* i18n */ { id: 'web.books.45', message: '한 권 구입 기록' })}
            </Button>
          </div>
        </fieldset>
      </form>
      <div class="form-divider">
        <h4>
          {_(
            /* i18n */ {
              id: 'web.books.count',
              message: '책 목록 · {count}권',
              values: { count: books().length },
            },
          )}
        </h4>
        <label class="field">
          {_(/* i18n */ { id: 'web.books.48', message: '보유 상태' })}
          <select value={status()} onChange={(event) => setStatus(event.currentTarget.value)}>
            <option value="ALL">{_(/* i18n */ { id: 'web.books.49', message: '전체' })}</option>
            <option value="HELD">{_(/* i18n */ { id: 'web.books.50', message: '보유' })}</option>
            <option value="SOLD">{_(/* i18n */ { id: 'web.books.51', message: '판매' })}</option>
            <option value="DISCARDED">
              {_(/* i18n */ { id: 'web.books.52', message: '폐기' })}
            </option>
          </select>
        </label>
      </div>
      {loading() && (
        <p role="status">{_(/* i18n */ { id: 'web.books.53', message: '책을 읽고 있습니다…' })}</p>
      )}
      {Boolean(loadError()) && (
        <Notice
          tone="danger"
          title={_(/* i18n */ { id: 'web.books.54', message: '책 목록을 읽지 못했습니다' })}
        >
          {displayNotice(loadError())}
        </Notice>
      )}
      {!loading() && !loadError() && !books().length && (
        <p class="form-help">
          {_(
            /* i18n */ {
              id: 'web.books.55',
              message: '아직 등록한 책이 없습니다. ISBN과 제목을 입력해 첫 책을 기록하세요.',
            },
          )}
        </p>
      )}
      <For
        each={books().filter((item) => status() === 'ALL' || item.status === status())}
        keyed={(item) => item.id}
      >
        {(item) => (
          <article class="app-posting">
            <div class="app-detail-heading">
              <div class="book-identity">
                <BookCover url={item().coverUrl} title={item().title} />
                <div>
                  <h4>{item().title}</h4>
                  {item().authors.length > 0 && (
                    <p class="form-help">{item().authors.join(' · ')}</p>
                  )}
                  <CoverCredit url={item().coverUrl} isbn={item().isbn} />
                </div>
              </div>
              <Badge>
                {item().status === 'HELD'
                  ? _(/* i18n */ { id: 'web.books.56', message: '보유' })
                  : item().status === 'SOLD'
                    ? _(/* i18n */ { id: 'web.books.57', message: '판매' })
                    : _(/* i18n */ { id: 'web.books.58', message: '폐기' })}
              </Badge>
            </div>
            <p class="form-help">
              ISBN {item().isbn} {_(/* i18n */ { id: 'web.books.59', message: '· 개별 책' })}{' '}
              {item().id}
              <br />
              {_(/* i18n */ { id: 'web.books.60', message: '구입' })} {item().purchaseDate} ·{' '}
              {item().assetAccount}
            </p>
            <p>
              {_(/* i18n */ { id: 'web.books.61', message: '구입 장부가액:' })}{' '}
              <Money {...item().purchasePrice} />
            </p>
            <Show when={item().saleProceeds}>
              {(proceeds) => (
                <p>
                  {_(/* i18n */ { id: 'web.books.62', message: '판매 금액 (수수료 전):' })}{' '}
                  <Money {...proceeds()} />
                </p>
              )}
            </Show>
            <Show when={item().realizedGain}>
              {(realizedGain) => (
                <p>
                  {item().status === 'DISCARDED'
                    ? _(/* i18n */ { id: 'web.books.63', message: '폐기 손실' })
                    : _(/* i18n */ { id: 'web.books.64', message: '실현 손익 (수수료 반영)' })}
                  : <Money {...realizedGain()} />
                </p>
              )}
            </Show>
            {item().disposalDate && (
              <p>
                {_(/* i18n */ { id: 'web.books.65', message: '처분' })} {item().disposalDate}
              </p>
            )}
            {item().status === 'HELD' && (
              <Button
                variant="secondary"
                disabled={locked()}
                onClick={() => {
                  setSelected(item().id);
                  setDisposal(blankDisposal());
                  setMessage('');
                }}
              >
                {_(/* i18n */ { id: 'web.books.66', message: '이 책 판매·폐기' })}
              </Button>
            )}
          </article>
        )}
      </For>
      <Show when={book()}>
        {(held) => (
          <form class="app-posting" onSubmit={submitDisposal}>
            <h4>
              {held().title} {_(/* i18n */ { id: 'web.books.67', message: '· 처분 기록' })}
            </h4>
            <fieldset class="app-fieldset" disabled={locked()}>
              <div class="app-entry-extra">
                <label class="field">
                  {_(/* i18n */ { id: 'web.books.68', message: '처분 구분' })}
                  <select
                    value={disposal().kind}
                    onChange={(event) => {
                      const kind = event.currentTarget.value;
                      setDisposal((current) => ({ ...current, kind }));
                    }}
                  >
                    <option value="SELL">
                      {_(/* i18n */ { id: 'web.books.69', message: '판매' })}
                    </option>
                    <option value="DISCARD">
                      {_(/* i18n */ { id: 'web.books.70', message: '폐기' })}
                    </option>
                  </select>
                </label>
                <DisposalField
                  name="date"
                  label={_(/* i18n */ { id: 'web.books.71', message: '처분 날짜' })}
                  type="date"
                />
                {disposal().kind === 'SELL' && (
                  <>
                    <DisposalField
                      name="proceeds"
                      label={_(
                        /* i18n */ {
                          id: 'web.books.saleCurrency',
                          message: '판매 금액 (수수료 전, {commodity})',
                          values: { commodity: held().purchasePrice.commodity },
                        },
                      )}
                      inputmode="decimal"
                    />
                    <DisposalField
                      name="fee"
                      label={_(/* i18n */ { id: 'web.books.72', message: '판매 수수료' })}
                      inputmode="decimal"
                    />
                    <DisposalField
                      name="cashAccount"
                      label={_(/* i18n */ { id: 'web.books.73', message: '판매대금 입금 계좌' })}
                    />
                    <DisposalField
                      name="feeAccount"
                      label={_(/* i18n */ { id: 'web.books.74', message: '수수료 비용 항목' })}
                    />
                    <DisposalField
                      name="gainAccount"
                      label={_(/* i18n */ { id: 'web.books.75', message: '처분 이익 수익 항목' })}
                    />
                  </>
                )}
                <DisposalField
                  name="lossAccount"
                  label={
                    disposal().kind === 'SELL'
                      ? _(/* i18n */ { id: 'web.books.76', message: '처분 손실 비용 항목' })
                      : _(/* i18n */ { id: 'web.books.77', message: '폐기 손실 비용 항목' })
                  }
                />
              </div>
              <div class="transaction-detail" aria-live="polite">
                <h4>{_(/* i18n */ { id: 'web.books.78', message: '처분 미리보기' })}</h4>
                <p>
                  {_(/* i18n */ { id: 'web.books.79', message: '책 자산에서 제거할 장부가액:' })}{' '}
                  <Money {...held().purchasePrice} />
                </p>
                {disposal().kind === 'SELL' ? (
                  <Show
                    when={settlement()}
                    fallback={
                      <p>
                        {_(
                          /* i18n */ {
                            id: 'web.books.84',
                            message: '판매 금액과 수수료를 입력하면 손익을 확인할 수 있습니다.',
                          },
                        )}
                      </p>
                    }
                  >
                    {(result) => (
                      <>
                        <p>
                          {result().net.startsWith('-')
                            ? _(/* i18n */ { id: 'web.books.80', message: '처분으로 추가 출금' })
                            : _(/* i18n */ { id: 'web.books.81', message: '판매대금 순 입금' })}
                          :{' '}
                          <Money value={result().net} commodity={held().purchasePrice.commodity} />
                        </p>
                        <p>
                          {_(/* i18n */ { id: 'web.books.82', message: '수수료:' })}{' '}
                          <Money
                            value={disposal().fee}
                            commodity={held().purchasePrice.commodity}
                          />
                        </p>
                        <p>
                          {_(
                            /* i18n */ {
                              id: 'web.books.83',
                              message: '실현 손익 (판매 금액 − 수수료 − 장부가액):',
                            },
                          )}{' '}
                          <Money value={result().gain} commodity={held().purchasePrice.commodity} />
                        </p>
                      </>
                    )}
                  </Show>
                ) : (
                  <p>
                    {_(/* i18n */ { id: 'web.books.85', message: '폐기 손실:' })}{' '}
                    <Money {...held().purchasePrice} />{' '}
                    {_(/* i18n */ { id: 'web.books.86', message: '· 현금 이동 없음' })}
                  </p>
                )}
              </div>
              <div class="form-footer">
                <p>
                  {_(
                    /* i18n */ { id: 'web.books.87', message: '선택한 한 권만 원장에 기록합니다.' },
                  )}
                </p>
                <Button type="submit">
                  {disposal().kind === 'SELL'
                    ? _(/* i18n */ { id: 'web.books.88', message: '판매 기록' })
                    : _(/* i18n */ { id: 'web.books.89', message: '폐기 기록' })}
                </Button>
              </div>
            </fieldset>
          </form>
        )}
      </Show>
    </section>
  );
}
