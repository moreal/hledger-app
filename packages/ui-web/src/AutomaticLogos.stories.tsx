import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, createSignal, For, Show } from 'solid-js';
import { createJSXDecorator, type Meta, type StoryObj } from 'storybook-solidjs-vite';
import { tokens } from '../../design-tokens/src';
import { AssetIcon, type CatalogAsset } from './AssetIdentity';

type Counts = {
  processed: number;
  matched: number;
  ambiguous: number;
  missing: number;
  failed: number;
  total: number;
  bounded: boolean;
};
type Credit = {
  fingerprint: string;
  entity: string;
  imageUrl: string;
  sourcePage: string;
  license: string;
  artist: string;
};
type Preview = {
  version: 1;
  updatedAt: string;
  counts: Counts;
  records: Credit[];
  assets: CatalogAsset[];
};
type State =
  | { status: 'loading' }
  | { status: 'missing' | 'unavailable'; message: string }
  | { status: 'ready'; preview: Preview };
const fingerprint = (asset: CatalogAsset) =>
  JSON.stringify([asset.id, asset.name, asset.symbol, asset.exchange]);
const control: JSX.CSSProperties = {
  'min-height': '44px',
  padding: '10px 14px',
  border: '1px solid #cbd5e1',
  'border-radius': '10px',
  font: 'inherit',
  'font-size': '16px',
  background: '#fff',
  color: '#172b43',
};
const muted: JSX.CSSProperties = { color: '#65758b', 'line-height': 1.6 };
const safeUrl = (value: unknown, host: string) => {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' && url.hostname === host && !url.username && !url.password;
  } catch {
    return false;
  }
};
function readPreview(value: unknown): Preview {
  const data = value as Preview;
  if (
    data?.version !== 1 ||
    !Number.isFinite(Date.parse(data.updatedAt)) ||
    !data.counts ||
    !['processed', 'matched', 'ambiguous', 'missing', 'failed', 'total'].every(
      (key) =>
        Number.isSafeInteger(data.counts[key as keyof Counts]) &&
        Number(data.counts[key as keyof Counts]) >= 0,
    ) ||
    typeof data.counts.bounded !== 'boolean' ||
    !Array.isArray(data.assets) ||
    !Array.isArray(data.records)
  )
    throw new Error('미리보기 파일 형식이 올바르지 않습니다.');
  for (const record of data.records) {
    if (
      typeof record.fingerprint !== 'string' ||
      !['upload.wikimedia.org', 'thumb.wikimedia.org'].some((host) =>
        safeUrl(record.imageUrl, host),
      ) ||
      !safeUrl(record.sourcePage, 'commons.wikimedia.org') ||
      typeof record.license !== 'string' ||
      typeof record.artist !== 'string'
    )
      throw new Error('로고 출처 정보를 확인하지 못했습니다.');
  }
  const credits = new Map(data.records.map((record) => [record.fingerprint, record]));
  if (
    data.assets.length !== data.counts.matched ||
    data.assets.some(
      (asset) =>
        !asset ||
        typeof asset.id !== 'string' ||
        typeof asset.name !== 'string' ||
        typeof asset.symbol !== 'string' ||
        asset.kind !== 'STOCK' ||
        !credits.has(fingerprint(asset)),
    )
  )
    throw new Error('로고와 기업 목록이 일치하지 않습니다.');
  return data;
}
function CompanyCard(props: { asset: CatalogAsset; credit: Credit; commodity: string }) {
  const [imageState, setImageState] = createSignal<'loading' | 'loaded' | 'failed'>('loading');
  // This is an explicit display binding. A custom commodity never identifies a company by itself.
  const boundAsset = () => ({ ...props.asset, iconUrl: props.credit.imageUrl });
  return (
    <article
      style={{
        border: '1px solid #e3e7ed',
        'border-radius': '16px',
        overflow: 'hidden',
        'min-width': 0,
        background: '#fff',
      }}
    >
      <div
        style={{
          height: '130px',
          padding: '28px',
          'box-sizing': 'border-box',
          display: 'grid',
          'place-items': 'center',
          background: '#f7f9fc',
          overflow: 'hidden',
        }}
      >
        {imageState() === 'failed' ? (
          <span style={{ 'font-size': '28px', color: '#65758b' }}>
            {props.asset.iconText || props.asset.symbol.slice(0, 2)}
          </span>
        ) : (
          <img
            src={props.credit.imageUrl}
            alt={`${props.asset.name} 로고`}
            loading="lazy"
            referrerpolicy="no-referrer"
            onLoad={() => setImageState('loaded')}
            onError={() => setImageState('failed')}
            style={{
              width: '100%',
              'max-width': '100%',
              height: '74px',
              'min-height': 0,
              'object-fit': 'contain',
            }}
          />
        )}
      </div>
      <div style={{ padding: '20px', display: 'grid', gap: '10px' }}>
        <div style={{ display: 'flex', gap: '10px', 'align-items': 'center' }}>
          <AssetIcon commodity={props.commodity || props.asset.symbol} asset={boundAsset()} />
          <strong style={{ 'overflow-wrap': 'anywhere' }}>{props.asset.name}</strong>
        </div>
        <small style={muted}>
          {props.asset.exchange} · {props.asset.symbol}
        </small>
        {props.commodity && (
          <small style={{ ...muted, 'overflow-wrap': 'anywhere' }}>
            {props.commodity} → {props.asset.name} · 명시적 연결 예시
          </small>
        )}
        <small
          style={{ color: imageState() === 'failed' ? '#a34532' : '#476577', 'min-height': '18px' }}
        >
          {imageState() === 'loading'
            ? '이미지 불러오는 중'
            : imageState() === 'loaded'
              ? '✓ 이미지 로드 완료'
              : '이미지 로드 실패 · 문자 표시'}
        </small>
        <a
          href={props.credit.sourcePage}
          target="_blank"
          rel="noreferrer"
          style={{
            'min-height': '44px',
            display: 'flex',
            'align-items': 'center',
            'font-size': '13px',
          }}
        >
          Wikimedia Commons 출처 ↗
        </a>
        <small style={{ ...muted, 'overflow-wrap': 'anywhere' }}>
          {props.credit.license}
          <br />
          {props.credit.artist || '제작자 정보는 출처 페이지 참조'}
        </small>
      </div>
    </article>
  );
}
function AutomaticGallery() {
  const [state, setState] = createSignal<State>({ status: 'loading' });
  const [revision, setRevision] = createSignal(0);
  const [query, setQuery] = createSignal('');
  const [exchange, setExchange] = createSignal('');
  const [commodity, setCommodity] = createSignal('');
  const [limit, setLimit] = createSignal(48);
  createEffect(revision, () => {
    const controller = new AbortController();
    setState({ status: 'loading' });
    void fetch('/automatic-logos.json', {
      signal: controller.signal,
      credentials: 'omit',
      cache: 'no-store',
    })
      .then(async (response) => {
        if (response.status === 404) {
          setState({ status: 'missing', message: '아직 자동 로고 미리보기가 없습니다.' });
          return;
        }
        if (!response.ok)
          throw new Error(`미리보기를 불러오지 못했습니다 (HTTP ${response.status}).`);
        const preview = readPreview(await response.json());
        if (!controller.signal.aborted) setState({ status: 'ready', preview });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setState({
            status: 'unavailable',
            message: error instanceof Error ? error.message : '미리보기를 읽지 못했습니다.',
          });
      });
    return () => controller.abort();
  });
  const preview = () => {
    const current = state();
    return current.status === 'ready' ? current.preview : null;
  };
  const problem = () => {
    const current = state();
    return current.status === 'missing' || current.status === 'unavailable' ? current : null;
  };
  const credits = createMemo(
    () => new Map(preview()?.records.map((record) => [record.fingerprint, record])),
  );
  const filtered = () =>
    preview()?.assets.filter(
      (asset) =>
        (!exchange() || asset.exchange === exchange()) &&
        `${asset.name} ${asset.symbol} ${asset.exchange}`
          .toLocaleLowerCase()
          .includes(query().trim().toLocaleLowerCase()),
    ) ?? [];
  return (
    <main
      style={{ 'max-width': '1100px', margin: '0 auto', padding: '40px 24px', color: '#172b43' }}
    >
      <span
        style={{
          color: '#506c89',
          'font-size': '12px',
          'letter-spacing': '0.12em',
          'font-weight': 700,
        }}
      >
        AUTOMATIC COMPANY IDENTITIES
      </span>
      <h1 style={{ margin: '12px 0', 'font-size': '32px', 'letter-spacing': '-0.04em' }}>
        자동으로 찾은 기업 로고
      </h1>
      <p style={muted}>
        한국·미국 종목 목록을 공개 Wikidata·Wikimedia Commons 정보와 대조한 실제 저장 결과입니다.
        갤러리에는 일치한 기업만 표시합니다.
      </p>
      <button
        type="button"
        style={control}
        onClick={() => setRevision((value) => value + 1)}
        disabled={state().status === 'loading'}
      >
        미리보기 다시 읽기
      </button>
      {state().status === 'loading' && <p role="status">저장된 미리보기를 불러오는 중…</p>}
      <Show when={problem()}>
        {(problem) => (
          <section
            role="status"
            style={{
              padding: '24px',
              'margin-top': '24px',
              background: '#f7f9fc',
              'border-radius': '16px',
            }}
          >
            <h2 style={{ 'font-size': '20px' }}>
              {problem().status === 'missing' ? '미리보기 생성 필요' : '미리보기 사용 불가'}
            </h2>
            <p>{problem().message}</p>
            <p style={muted}>
              종목 목록 동기화 후 아래 명령으로 공개 로고를 갱신하고 이 페이지를 다시 읽어 주세요.
              API 키는 필요하지 않습니다.
            </p>
            <code
              style={{ display: 'block', 'overflow-wrap': 'anywhere', 'white-space': 'pre-wrap' }}
            >
              yarn logos:sync --preview apps/web/.storybook/public/automatic-logos.json
            </code>
          </section>
        )}
      </Show>
      <Show when={preview()}>
        {(preview) => (
          <>
            <p style={{ ...muted, 'font-size': '13px' }}>
              마지막 갱신:{' '}
              <time datetime={preview().updatedAt}>
                {new Date(preview().updatedAt).toLocaleString('ko-KR')}
              </time>{' '}
              · {preview().counts.bounded ? '일부 종목만 처리한 결과' : '전체 종목 처리 결과'}
            </p>
            <dl style={{ display: 'flex', 'flex-wrap': 'wrap', gap: '12px', margin: '24px 0' }}>
              <For
                each={
                  [
                    ['전체', preview().counts.total],
                    ['처리', preview().counts.processed],
                    ['일치', preview().counts.matched],
                    ['모호함', preview().counts.ambiguous],
                    ['없음', preview().counts.missing],
                    ['실패', preview().counts.failed],
                  ] as const
                }
              >
                {([label, count]) => (
                  <div
                    style={{ padding: '12px 20px', background: '#f7f9fc', 'border-radius': '12px' }}
                  >
                    <dt style={{ ...muted, 'font-size': '12px' }}>{label}</dt>
                    <dd
                      style={{
                        margin: '6px 0 0',
                        'font-size': '24px',
                        'font-variant-numeric': 'tabular-nums',
                      }}
                    >
                      {count.toLocaleString('ko-KR')}
                    </dd>
                  </div>
                )}
              </For>
            </dl>
            <p style={{ ...muted, 'font-size': '13px' }}>
              모호하거나 찾지 못한 기업은 로고를 추측하지 않습니다. 아래 작은 아이콘은 앱의
              AssetIcon이며, 사용자 단위도 기업에 명시적으로 연결한 경우에만 로고를 표시합니다.
            </p>
            <div style={{ display: 'flex', 'flex-wrap': 'wrap', gap: '12px', margin: '24px 0' }}>
              <label style={{ flex: '1 1 240px' }}>
                <span style={{ display: 'block', 'margin-bottom': '8px' }}>
                  회사명·종목 코드 검색
                </span>
                <input
                  type="search"
                  value={query()}
                  onInput={(event) => {
                    setQuery(event.currentTarget.value);
                    setLimit(48);
                  }}
                  style={{ ...control, width: '100%', 'box-sizing': 'border-box' }}
                />
              </label>
              <label>
                <span style={{ display: 'block', 'margin-bottom': '8px' }}>거래소</span>
                <select
                  onChange={(event) => {
                    setExchange(event.currentTarget.value);
                    setLimit(48);
                  }}
                  style={control}
                >
                  <option value="" selected={!exchange()}>
                    전체
                  </option>
                  <For
                    each={[
                      ...new Set(
                        preview()
                          .assets.map((asset) => asset.exchange)
                          .filter((value): value is string => Boolean(value)),
                      ),
                    ].sort()}
                  >
                    {(value) => <option selected={value === exchange()}>{value}</option>}
                  </For>
                </select>
              </label>
              <label>
                <span style={{ display: 'block', 'margin-bottom': '8px' }}>
                  사용자 단위 연결 예시
                </span>
                <input
                  value={commodity()}
                  maxlength={32}
                  placeholder="MY-SHARES"
                  onInput={(event) => setCommodity(event.currentTarget.value)}
                  style={control}
                />
              </label>
            </div>
            {commodity() && (
              <p style={{ display: 'flex', gap: '10px', 'align-items': 'center', ...muted }}>
                <AssetIcon commodity={commodity()} />
                연결 전 사용자 단위: {commodity()}
              </p>
            )}
            <p aria-live="polite" style={{ ...muted, 'font-size': '13px' }}>
              일치 기업 {preview().assets.length.toLocaleString('ko-KR')}개 중 검색 결과{' '}
              {filtered().length.toLocaleString('ko-KR')}개 · 현재{' '}
              {Math.min(limit(), filtered().length)}개 표시
            </p>
            {preview().assets.length === 0 ? (
              <p>
                갱신은 완료되었지만 일치한 로고가 없습니다. 위 집계에서 누락·모호함을 확인해 주세요.
              </p>
            ) : filtered().length === 0 ? (
              <p>검색 결과가 없습니다.</p>
            ) : (
              <div
                style={{
                  display: 'grid',
                  'grid-template-columns': 'repeat(auto-fit, minmax(min(100%, 250px), 1fr))',
                  gap: '16px',
                }}
              >
                <For each={filtered().slice(0, limit())} keyed={(asset) => asset.id}>
                  {(asset) => (
                    <CompanyCard
                      asset={asset()}
                      credit={credits().get(fingerprint(asset()))!}
                      commodity={commodity()}
                    />
                  )}
                </For>
              </div>
            )}
            {filtered().length > limit() && (
              <button
                type="button"
                style={{ ...control, 'margin-top': '24px' }}
                onClick={() => setLimit((value) => value + 48)}
              >
                48개 더 보기 ({filtered().length - limit()}개 남음)
              </button>
            )}
          </>
        )}
      </Show>
    </main>
  );
}
const meta = {
  title: 'Design System/Automatic Logos',
  parameters: { layout: 'fullscreen' },
  decorators: [
    createJSXDecorator((Story) => (
      <div class="ledger-app" style={{ 'font-family': tokens.fontFamily.web }}>
        <Story />
      </div>
    )),
  ],
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const SavedAutomaticResults: Story = { render: () => <AutomaticGallery /> };
