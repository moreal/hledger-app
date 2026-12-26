import { isPngDataUrl } from '../../domain/src/icon-url';
import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, createSignal, For, Show } from 'solid-js';
import { createJSXDecorator, type Meta, type StoryObj } from 'storybook-solidjs-vite';
import { tokens } from '../../design-tokens/src';
import { AssetIcon, type CatalogAsset } from './AssetIdentity';

type Counts = {
  processed: number;
  matched: number;
  missing: number;
  failed: number;
  total: number;
  bounded: boolean;
  reasons?: Record<string, number>;
};
type AutomaticAuthority = {
  reportDate?: string;
  reportTitle?: string;
  authorityChain?: { url: string; inputHash: string }[];
  homepage: string;
  evidenceUrl: string;
  inputHash: string;
  name: string;
  symbol: string;
  exchange: string;
  searchEvidenceUrl?: string;
  searchInputHash?: string;
};
type Credit = {
  automaticAuthority?: AutomaticAuthority;
  fingerprint: string;
  entity: string;
  imageUrl: string;
  sourcePage: string;
  license: string;
  source: 'official-website-icon';
  authoritySource: 'KIND';
  normalizedFormat?: string;
  originalImageUrl?: string;
  discoveryMethod?: string;
  originalHomepage?: string;
  homepageEvidenceUrls?: string[];
};
type Diagnostic = {
  automaticAuthority?: AutomaticAuthority;
  inputHash?: string;
  reason: string;
  stage?: string;
  url?: string;
  error?: string;
  status?: number | string;
  format?: string;
  identity?: { status: string; title?: string };
  attemptTrace?: Diagnostic[];
};
const reasonLabels: Record<string, string> = {
  'official-homepage-not-changed': '공식 자료에서 다른 안전한 주소를 찾지 못함',
  matched: '이번 점검 성공',
  'tls-error': '인증서 오류',
  timeout: '시간 초과',
  'dns-error': 'DNS 오류',
  'no-supported-icon': '사용 가능한 아이콘 선언 없음',
  'unsupported-or-invalid-icon': '지원하지 않거나 잘못된 이미지',
  'homepage-not-provided': '홈페이지 정보 없음',
  'unsafe-or-cross-host-url': '외부 호스트 이동·주소 제한',
  'identity-review-required': '기업 식별 검토 보류',
  'rejected-generic-icon': '일반 플랫폼·빈 아이콘 차단',
  'rejected-homepage': '기본·접근 제한 페이지',
  'request-failed': '기타 요청 오류',
};
const reasonLabel = (reason?: string) => {
  if (!reason) return '아직 점검하지 않음';
  const status = reason.match(/^http-(\d{3})$/)?.[1];
  if (status)
    return `HTTP ${status} · ${{ '404': '주소 없음', '403': '접근 거부', '406': '서버 요청 거부' }[status] ?? (status.startsWith('5') ? '서버 오류' : '요청 오류')}`;
  return (
    reasonLabels[reason] ??
    (
      {
        'official-authority-document': '공식 근거 자료 확인',
        'not-processed': '아직 점검하지 않음',
      } as Record<string, string>
    )[reason] ??
    `기타 사유 (${reason})`
  );
};
const stageLabels: Record<string, string> = {
  'kind-authority': 'KIND 공식 자료 조회',
  'official-homepage': '공식 자료의 홈페이지 요청',
  'official-homepage-resolution': '공식 홈페이지 주소 확인',
  'identity-review': '기업 식별 검토',
  'icon-review': '아이콘 검토',
  pending: '점검 대기',
  homepage: '홈페이지 요청',
  identity: '기업 식별',
  discovery: '아이콘 탐색',
  download: '이미지 다운로드',
  normalize: 'PNG 변환',
  authority: '공식 주소 확인',
  complete: '완료',
  'homepage-fetch': '홈페이지 요청',
  'icon-fetch': '아이콘 요청',
  'icon-normalization': '이미지 변환',
};
const stageLabel = (stage?: string) => (stage ? (stageLabels[stage] ?? stage) : '단계 기록 없음');
type Preview = {
  version: 1;
  updatedAt: string;
  counts: Counts;
  records: Credit[];
  assets: CatalogAsset[];
  allAssets?: (CatalogAsset & {
    diagnostic?: Diagnostic;
    originalHomepage?: string;
    authorityUrl?: string;
  })[];
  extraction?: unknown;
  reproducibility?: {
    rulesVersion?: string;
    method?: string;
    catalogSha256?: string;
    reviewMode?: string;
    mixedCachedResults?: boolean;
    provenanceScope?: string;
    offlineReviewedAt?: string;
    previousSnapshotSha256?: string;
    selectedCount?: number;
    retainedCount?: number;
    sources?: { source: string; sha256: string }[];
  };
  rules?: unknown;
  diagnostics?: Record<string, Diagnostic>;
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
// Remote images are browser-only: reject private destinations before displaying links or images.
const safeUrl = (value: unknown) => {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.port ||
      !host.includes('.') ||
      host.endsWith('.') ||
      /(?:^|\.)(?:localhost|local|internal|test|invalid|example)$/.test(host) ||
      host.includes(':') ||
      host.startsWith('[')
    )
      return false;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      const [a, b] = host.split('.').map(Number);
      if (
        a === 0 ||
        a === 10 ||
        a === 127 ||
        a >= 224 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && (b === 168 || b === 0)) ||
        (a === 100 && b >= 64 && b <= 127) ||
        (a === 198 && (b === 18 || b === 19))
      )
        return false;
    }
    return true;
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
    !['processed', 'matched', 'missing', 'failed', 'total'].every(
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
      !(safeUrl(record.imageUrl) || isPngDataUrl(record.imageUrl)) ||
      !safeUrl(record.sourcePage) ||
      !safeUrl(record.entity) ||
      typeof record.license !== 'string' ||
      record.source !== 'official-website-icon' ||
      record.authoritySource !== 'KIND'
    )
      throw new Error('홈페이지 아이콘 출처 정보를 확인하지 못했습니다.');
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
        (asset.exchange != null && typeof asset.exchange !== 'string') ||
        (asset.iconText != null && typeof asset.iconText !== 'string') ||
        !credits.has(fingerprint(asset)),
    )
  )
    throw new Error('아이콘과 기업 목록이 일치하지 않습니다.');
  if (
    new Set(data.assets.map(fingerprint)).size !== data.assets.length ||
    data.counts.matched !== data.records.length ||
    new Set(data.records.map((record) => record.fingerprint)).size !== data.records.length ||
    data.counts.processed !== data.counts.matched + data.counts.missing + data.counts.failed ||
    data.counts.processed > data.counts.total
  )
    throw new Error('아이콘 집계가 결과와 일치하지 않습니다.');
  if (
    data.allAssets &&
    (!Array.isArray(data.allAssets) ||
      data.allAssets.some(
        (asset) =>
          !asset ||
          typeof asset.id !== 'string' ||
          typeof asset.name !== 'string' ||
          typeof asset.symbol !== 'string' ||
          asset.kind !== 'STOCK',
      ) ||
      new Set(data.allAssets.map(fingerprint)).size !== data.allAssets.length ||
      data.assets.some(
        (asset) =>
          !data.allAssets!.some((candidate) => fingerprint(candidate) === fingerprint(asset)),
      ))
  )
    throw new Error('전체 기업 목록 형식이 올바르지 않습니다.');
  return data;
}
function CompanyCard(props: {
  asset: CatalogAsset;
  credit?: Credit;
  commodity: string;
  diagnostic?: Diagnostic;
}) {
  const [imageState, setImageState] = createSignal<'loading' | 'loaded' | 'failed'>('loading');
  // This is an explicit display binding. A custom commodity never identifies a company by itself.
  const automaticAuthority = () =>
    props.diagnostic?.automaticAuthority ?? props.credit?.automaticAuthority;
  const originalHomepage = () =>
    (props.asset as CatalogAsset & { originalHomepage?: string }).originalHomepage ??
    props.credit?.originalHomepage;
  const boundAsset = () => ({ ...props.asset, iconUrl: props.credit?.imageUrl ?? null });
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
        {!props.credit || imageState() === 'failed' ? (
          <span style={{ 'font-size': '28px', color: '#65758b' }}>
            {props.asset.iconText || props.asset.symbol.slice(0, 2)}
          </span>
        ) : (
          <img
            src={props.credit.imageUrl}
            alt={`${props.asset.name} 홈페이지 아이콘`}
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
        <small style={{ ...muted, color: props.credit ? '#276346' : '#8a4b32' }}>
          {props.credit ? '연결된 아이콘 있음' : '연결된 아이콘 없음'} ·{' '}
          {reasonLabel(props.diagnostic?.reason)}
        </small>
        {props.credit && props.diagnostic && props.diagnostic.reason !== 'matched' && (
          <p style={{ ...muted, margin: 0 }}>
            이전 성공 아이콘을 유지했습니다. 아래 진단은 최근 시도의 결과입니다.
          </p>
        )}
        {props.diagnostic && (
          <details>
            <summary>최근 점검 진단·원문 주소</summary>
            <dl style={{ 'font-size': '13px', 'overflow-wrap': 'anywhere' }}>
              <dt>사유</dt>
              <dd>{reasonLabel(props.diagnostic.reason)}</dd>
              <dt>실패·처리 단계</dt>
              <dd>
                {props.diagnostic.stage
                  ? (stageLabels[props.diagnostic.stage] ?? props.diagnostic.stage)
                  : '기록 없음'}
              </dd>
              {props.diagnostic.status != null && (
                <>
                  <dt>응답 상태</dt>
                  <dd>{props.diagnostic.status}</dd>
                </>
              )}
              {props.diagnostic.error && (
                <>
                  <dt>오류 원문</dt>
                  <dd>{props.diagnostic.error}</dd>
                </>
              )}
              {props.diagnostic.identity && (
                <>
                  <dt>기업 식별</dt>
                  <dd>
                    {props.diagnostic.identity.status}
                    {props.diagnostic.identity.title ? ` · ${props.diagnostic.identity.title}` : ''}
                  </dd>
                </>
              )}
              {props.diagnostic.url && (
                <>
                  <dt>점검한 원문 주소</dt>
                  <dd>
                    {safeUrl(props.diagnostic.url) ? (
                      <a href={props.diagnostic.url} target="_blank" rel="noreferrer">
                        {props.diagnostic.url} ↗
                      </a>
                    ) : (
                      <span>{props.diagnostic.url} (안전한 외부 링크로 열 수 없음)</span>
                    )}
                  </dd>
                </>
              )}
            </dl>
          </details>
        )}
        {props.diagnostic?.attemptTrace?.length ? (
          <details>
            <summary>홈페이지 시도 이력 ({props.diagnostic.attemptTrace.length}건)</summary>
            <ol style={{ 'padding-left': '22px', ...muted, 'font-size': '13px' }}>
              <For each={props.diagnostic.attemptTrace} keyed={false}>
                {(attempt) => (
                  <li style={{ 'margin-top': '8px', 'overflow-wrap': 'anywhere' }}>
                    {stageLabel(attempt().stage)} · {reasonLabel(attempt().reason)}
                    {attempt().status != null ? ` · 상태 ${attempt().status}` : ''}
                    {attempt().url && (
                      <div>
                        {safeUrl(attempt().url) ? (
                          <a href={attempt().url} target="_blank" rel="noreferrer">
                            {attempt().url} ↗
                          </a>
                        ) : (
                          <span>{attempt().url} (외부 링크 제한)</span>
                        )}
                      </div>
                    )}
                    {attempt().error && <div>{attempt().error}</div>}
                    {attempt().inputHash && (
                      <details>
                        <summary>입력 자료 SHA-256</summary>
                        <span>{attempt().inputHash}</span>
                      </details>
                    )}
                  </li>
                )}
              </For>
            </ol>
          </details>
        ) : null}
        <Show when={automaticAuthority()}>
          {(authority) => (
            <details open>
              <summary>공식 자료에서 자동 확인한 주소</summary>
              <p style={{ ...muted, 'font-size': '13px', 'overflow-wrap': 'anywhere' }}>
                {safeUrl(authority().homepage) ? (
                  <a href={authority().homepage} target="_blank" rel="noreferrer">
                    {authority().homepage} ↗
                  </a>
                ) : (
                  authority().homepage
                )}
                <br />
                확인한 기업: {authority().name} · {authority().symbol} · {authority().exchange}
              </p>
              <p style={{ ...muted, 'font-size': '13px' }}>
                조회한 공식 자료에서 기업명·종목 코드·거래소를 대조한 주소입니다. 자료의 작성일이나
                최신성을 보증하는 표시는 아닙니다.
              </p>
              {safeUrl(authority().evidenceUrl) && (
                <a href={authority().evidenceUrl} target="_blank" rel="noreferrer">
                  주소 확인 근거 자료 ↗
                </a>
              )}
              {(authority().reportTitle || authority().reportDate) && (
                <p style={{ ...muted, 'font-size': '13px' }}>
                  선택한 보고서: {authority().reportTitle ?? '제목 기록 없음'}
                  {authority().reportDate
                    ? ` · 자료에 기록된 날짜 ${authority().reportDate?.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3')}`
                    : ''}
                </p>
              )}
              <details>
                <summary>입력 자료 지문·검색 근거</summary>
                <For each={authority().authorityChain} keyed={false}>
                  {(source, index) => (
                    <div
                      style={{
                        'font-size': '12px',
                        'overflow-wrap': 'anywhere',
                        'margin-top': '10px',
                      }}
                    >
                      {safeUrl(source().url) ? (
                        <a href={source().url} target="_blank" rel="noreferrer">
                          공식 자료 확인 경로 {index + 1} ↗
                        </a>
                      ) : (
                        <span>{source().url} (외부 링크 제한)</span>
                      )}
                      <p style={muted}>SHA-256: {source().inputHash}</p>
                    </div>
                  )}
                </For>
                <p style={{ ...muted, 'font-size': '12px', 'overflow-wrap': 'anywhere' }}>
                  근거 자료 SHA-256: {authority().inputHash}
                </p>
                {authority().searchEvidenceUrl && safeUrl(authority().searchEvidenceUrl) && (
                  <a href={authority().searchEvidenceUrl} target="_blank" rel="noreferrer">
                    공식 검색 근거 ↗
                  </a>
                )}
                {authority().searchInputHash && (
                  <p style={{ ...muted, 'font-size': '12px', 'overflow-wrap': 'anywhere' }}>
                    검색 자료 SHA-256: {authority().searchInputHash}
                  </p>
                )}
              </details>
            </details>
          )}
        </Show>
        {originalHomepage() && (
          <small style={{ ...muted, 'overflow-wrap': 'anywhere' }}>
            KIND에 기록된 원본 홈페이지:{' '}
            {safeUrl(originalHomepage()) ? (
              <a href={originalHomepage()} target="_blank" rel="noreferrer">
                {originalHomepage()} ↗
              </a>
            ) : (
              <span>{originalHomepage()} (외부 링크 제한)</span>
            )}
          </small>
        )}
        {!props.credit && (
          <small style={muted}>
            홈페이지 정보 기준:{' '}
            <a
              href="https://kind.krx.co.kr/corpgeneral/corpList.do?method=loadInitPage"
              target="_blank"
              rel="noreferrer"
            >
              KIND 상장법인 목록 ↗
            </a>
          </small>
        )}
        {props.credit && (
          <>
            <small style={muted}>
              {props.credit.normalizedFormat
                ? `${props.credit.normalizedFormat.toUpperCase()} → PNG`
                : '기존 이미지'}{' '}
              ·{' '}
              {props.diagnostic?.identity?.status === 'verified'
                ? '홈페이지에서 기업명 확인'
                : '기업명 추가 확인 필요'}
            </small>
            {props.credit.discoveryMethod && (
              <small style={muted}>
                추출 위치:{' '}
                {(
                  {
                    'declared-icon': '페이지 아이콘 선언',
                    'manifest-icon': '웹 앱 manifest',
                    'favicon-fallback': '기업명 확인 후 표준 favicon 경로',
                    'organization-logo': '기업 구조화 데이터의 로고',
                    'header-logo': '기업명과 문맥을 확인한 머리글 로고',
                  } as Record<string, string>
                )[props.credit.discoveryMethod] ?? props.credit.discoveryMethod}
              </small>
            )}
            {props.credit.homepageEvidenceUrls?.length ? (
              <details>
                <summary>공식 주소 확인 근거</summary>
                <For each={props.credit.homepageEvidenceUrls.filter(safeUrl)} keyed={false}>
                  {(url) => (
                    <a
                      href={url()}
                      target="_blank"
                      rel="noreferrer"
                      style={{ display: 'block', 'overflow-wrap': 'anywhere', 'font-size': '12px' }}
                    >
                      {url()}
                    </a>
                  )}
                </For>
              </details>
            ) : null}
            {props.credit.originalImageUrl && safeUrl(props.credit.originalImageUrl) && (
              <a
                href={props.credit.originalImageUrl}
                target="_blank"
                rel="noreferrer"
                style={{ 'font-size': '13px' }}
              >
                원본 아이콘 ↗
              </a>
            )}
            {props.commodity && (
              <small style={{ ...muted, 'overflow-wrap': 'anywhere' }}>
                {props.commodity} → {props.asset.name} · 명시적 연결 예시
              </small>
            )}
            <small
              style={{
                color: imageState() === 'failed' ? '#a34532' : '#476577',
                'min-height': '18px',
              }}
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
              공식 홈페이지 ↗
            </a>
            <small style={{ ...muted, 'overflow-wrap': 'anywhere' }}>
              {props.credit.license}
              <br />
              홈페이지 정보 출처:{' '}
              <a
                href="https://kind.krx.co.kr/corpgeneral/corpList.do?method=loadInitPage"
                target="_blank"
                rel="noreferrer"
              >
                {props.credit.authoritySource}
              </a>
            </small>
          </>
        )}
      </div>
    </article>
  );
}
function HomepageGallery() {
  const [state, setState] = createSignal<State>({ status: 'loading' });
  const [revision, setRevision] = createSignal(0);
  const [query, setQuery] = createSignal('');
  const [exchange, setExchange] = createSignal('');
  const [commodity, setCommodity] = createSignal('');
  const [connection, setConnection] = createSignal('all');
  const [reason, setReason] = createSignal('');
  const [limit, setLimit] = createSignal(48);
  createEffect(revision, () => {
    const controller = new AbortController();
    setState({ status: 'loading' });
    void fetch('/homepage-logos.json', {
      signal: controller.signal,
      credentials: 'omit',
      cache: 'no-store',
    })
      .then(async (response) => {
        if (response.status === 404) {
          setState({ status: 'missing', message: '아직 홈페이지 아이콘 미리보기가 없습니다.' });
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
  const allAssets = () => preview()?.allAssets ?? preview()?.assets ?? [];
  const diagnosticFor = (asset: CatalogAsset) =>
    ('diagnostic' in asset ? (asset as { diagnostic?: Diagnostic }).diagnostic : undefined) ??
    preview()?.diagnostics?.[fingerprint(asset)];
  const filtered = () =>
    allAssets().filter(
      (asset) =>
        (!connection() ||
          connection() === 'all' ||
          (connection() === 'connected') === credits().has(fingerprint(asset))) &&
        (!reason() || (diagnosticFor(asset)?.reason ?? 'unprocessed') === reason()) &&
        (!exchange() || asset.exchange === exchange()) &&
        `${asset.name} ${asset.symbol} ${asset.exchange}`
          .toLocaleLowerCase()
          .includes(query().trim().toLocaleLowerCase()),
    );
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
        OFFICIAL HOMEPAGE ICONS
      </span>
      <h1 style={{ margin: '12px 0', 'font-size': '32px', 'letter-spacing': '-0.04em' }}>
        공식 홈페이지에서 찾은 아이콘
      </h1>
      <p style={muted}>
        한국 종목의 공식 홈페이지 정보로 찾은 웹사이트 아이콘입니다. 기업 로고의 정확성을 검증한
        결과가 아니며 Wikimedia Commons 로고와 별도로 표시합니다.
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
              종목 목록 동기화 후 아래 명령으로 홈페이지 아이콘을 갱신하고 이 페이지를 다시 읽어
              주세요. API 키는 필요하지 않습니다. 배포된 Storybook에서는 로컬 수집 결과를 의도적으로
              제외하므로 이 안내가 표시될 수 있습니다.
            </p>
            <code
              style={{ display: 'block', 'overflow-wrap': 'anywhere', 'white-space': 'pre-wrap' }}
            >
              corepack yarn logos:homepages --input /path/to/kind.xls --preview
              apps/web/.storybook/public/homepage-logos.json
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
            {preview().counts.reasons && (
              <details style={{ 'margin-bottom': '24px' }}>
                <summary>재점검 상세 원인</summary>
                <p style={muted}>
                  기존 성공 아이콘을 유지한 항목은 현재 진단 결과와 표시 여부가 다를 수 있습니다.
                </p>
                <dl
                  style={{
                    display: 'grid',
                    'grid-template-columns': 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: '12px',
                  }}
                >
                  <For each={Object.entries(preview().counts.reasons ?? {})}>
                    {([reason, count]) => (
                      <div>
                        <dt>
                          {(
                            {
                              matched: '이번 점검 성공',
                              'tls-error': '인증서 오류',
                              timeout: '시간 초과',
                              'dns-error': 'DNS 오류',
                              'no-supported-icon': '사용 가능한 선언 없음',
                              'unsupported-or-invalid-icon': '지원하지 않거나 잘못된 이미지',
                              'homepage-not-provided': '홈페이지 정보 없음',
                              'unsafe-or-cross-host-url': '외부 호스트 이동·주소 제한',
                              'identity-review-required': '기업 식별 검토 보류',
                              'rejected-generic-icon': '일반 플랫폼·빈 아이콘 차단',
                              'rejected-homepage': '기본·접근 제한 페이지',
                              'request-failed': '기타 요청 오류',
                            } as Record<string, string>
                          )[reason] ?? reason}
                        </dt>
                        <dd>{count}</dd>
                      </div>
                    )}
                  </For>
                </dl>
              </details>
            )}
            {!preview().allAssets && (
              <p style={muted}>
                이전 형식의 미리보기입니다. 연결된 기업만 포함되어 있으며 미연결 기업의 상세 목록은
                다시 생성하면 표시됩니다.
              </p>
            )}
            {Boolean(preview().extraction || preview().reproducibility || preview().rules) && (
              <details>
                <summary>추출 규칙·재현 정보</summary>
                <p style={muted}>
                  이번 실행의 설정·입력 지문입니다. 이전 캐시에서 유지한 결과가 함께 포함될 수 있어
                  모든 아이콘을 같은 규칙으로 추출했다는 증거는 아닙니다. 사이트 변경과 네트워크
                  상태에 따라 다음 실행 결과는 달라질 수 있습니다.
                </p>
                {preview().reproducibility?.reviewMode && (
                  <p style={muted}>
                    오프라인 검토 결과입니다. 추출 출처 정보는 이전 결과에서 이어받았으며, 이전
                    규칙으로 생성한 캐시가 포함될 수 있습니다.
                  </p>
                )}
                {preview().reproducibility?.mixedCachedResults && (
                  <p style={muted}>서로 다른 실행에서 유지한 캐시 결과가 섞여 있습니다.</p>
                )}
                {preview().reproducibility?.provenanceScope && (
                  <p style={{ ...muted, 'overflow-wrap': 'anywhere' }}>
                    출처 정보 범위: {preview().reproducibility?.provenanceScope}
                  </p>
                )}
                <Show when={preview().reproducibility}>
                  {(reproducibility) => (
                    <dl style={{ ...muted, 'overflow-wrap': 'anywhere' }}>
                      <dt>규칙 버전</dt>
                      <dd>{reproducibility().rulesVersion ?? '기록 없음'}</dd>
                      <dt>추출 방법</dt>
                      <dd>{reproducibility().method ?? '기록 없음'}</dd>
                      <dt>종목 목록 SHA-256</dt>
                      <dd>{reproducibility().catalogSha256 ?? '기록 없음'}</dd>
                      {reproducibility().previousSnapshotSha256 && (
                        <>
                          <dt>이전 스냅샷 SHA-256</dt>
                          <dd>{reproducibility().previousSnapshotSha256}</dd>
                        </>
                      )}
                      {reproducibility().selectedCount != null && (
                        <>
                          <dt>이번 실행 대상 수</dt>
                          <dd>{reproducibility().selectedCount}</dd>
                        </>
                      )}
                      {reproducibility().retainedCount != null && (
                        <>
                          <dt>이전 결과 유지 수</dt>
                          <dd>{reproducibility().retainedCount}</dd>
                        </>
                      )}
                      <For each={reproducibility().sources} keyed={false}>
                        {(source) => (
                          <div>
                            <dt>입력 출처: {source().source}</dt>
                            <dd>SHA-256: {source().sha256}</dd>
                          </div>
                        )}
                      </For>
                    </dl>
                  )}
                </Show>
                {Boolean(preview().extraction || preview().rules) && (
                  <pre style={{ 'white-space': 'pre-wrap', 'overflow-wrap': 'anywhere', ...muted }}>
                    {JSON.stringify(
                      { extraction: preview().extraction, rules: preview().rules },
                      null,
                      2,
                    )}
                  </pre>
                )}
              </details>
            )}
            <p style={{ ...muted, 'font-size': '13px' }}>
              아래 작은 아이콘은 앱의 AssetIcon입니다. 공식 홈페이지의 웹사이트 아이콘도 기업 로고와
              다를 수 있습니다. 사용자 단위는 기업에 명시적으로 연결한 경우에만 아이콘을 표시합니다.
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
                <span style={{ display: 'block', 'margin-bottom': '8px' }}>아이콘 연결</span>
                <select
                  value={connection()}
                  onChange={(event) => {
                    setConnection(event.currentTarget.value);
                    setLimit(48);
                  }}
                  style={control}
                >
                  <option value="all">전체 기업</option>
                  <option value="connected">연결됨</option>
                  <option value="unconnected">미연결</option>
                </select>
              </label>
              <label>
                <span style={{ display: 'block', 'margin-bottom': '8px' }}>최근 점검 사유</span>
                <select
                  onChange={(event) => {
                    setReason(event.currentTarget.value);
                    setLimit(48);
                  }}
                  style={control}
                >
                  <option value="" selected={!reason()}>
                    전체 사유
                  </option>
                  <For
                    each={[
                      ...new Set(
                        allAssets().map((asset) => diagnosticFor(asset)?.reason ?? 'unprocessed'),
                      ),
                    ].sort()}
                  >
                    {(value) => (
                      <option value={value} selected={value === reason()}>
                        {value === 'unprocessed' ? '아직 점검하지 않음' : reasonLabel(value)}
                      </option>
                    )}
                  </For>
                </select>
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
                        allAssets()
                          .map((asset) => asset.exchange)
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
              전체 목록 {allAssets().length.toLocaleString('ko-KR')}개 중 검색 결과{' '}
              {filtered().length.toLocaleString('ko-KR')}개 · 현재{' '}
              {Math.min(limit(), filtered().length)}개 표시
            </p>
            {allAssets().length === 0 ? (
              <p>표시할 기업이 없습니다. 위 집계에서 누락·실패를 확인해 주세요.</p>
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
                <For each={filtered().slice(0, limit())}>
                  {(asset) => (
                    <CompanyCard
                      asset={asset}
                      credit={credits().get(fingerprint(asset))}
                      commodity={commodity()}
                      diagnostic={diagnosticFor(asset)}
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
  title: 'Design System/Homepage Icons',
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
export const SavedHomepageResults: Story = { render: () => <HomepageGallery /> };
