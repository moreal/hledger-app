const asset = (symbol: string, name: string, exchange: string) => ({
  id: `krx:${symbol}`,
  symbol,
  name,
  kind: 'STOCK',
  exchange,
  isin: null,
  source: 'krx',
  sourceUrl: '',
  asOf: null,
  iconText: name.slice(0, 2),
  iconUrl: null,
});
const fingerprint = (item: ReturnType<typeof asset>) =>
  JSON.stringify([item.id, item.name, item.symbol, item.exchange]);
const samsung = asset('005930', '삼성전자', 'KOSPI');
const kakao = asset('035720', '카카오', 'KOSPI');
const unmatched = asset('123450', '가상바이오', 'KOSDAQ');
const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

export const automaticLogos = {
  version: 1,
  updatedAt: '2026-10-20T03:00:00Z',
  counts: {
    processed: 5,
    matched: 2,
    ambiguous: 1,
    missing: 1,
    failed: 1,
    total: 1200,
    bounded: true,
  },
  records: [samsung, kakao].map((item) => ({
    fingerprint: fingerprint(item),
    entity: 'https://www.wikidata.org/wiki/Q1',
    imageUrl: 'https://upload.wikimedia.org/logo.svg',
    sourcePage: 'https://commons.wikimedia.org/wiki/File:Logo.svg',
    license: 'Public domain',
    artist: item === samsung ? 'Example artist' : '',
  })),
  assets: [samsung, kakao],
};

export const homepageLogos = {
  version: 1,
  updatedAt: '2026-10-20T03:00:00Z',
  counts: {
    processed: 3,
    matched: 2,
    missing: 1,
    failed: 0,
    total: 3,
    bounded: false,
    reasons: { matched: 1, timeout: 1, 'homepage-not-provided': 1 },
  },
  records: [
    {
      fingerprint: fingerprint(samsung),
      entity: 'https://www.samsung.com/',
      imageUrl: png,
      sourcePage: 'https://www.samsung.com/sec/',
      license: '상표권은 각 기업에 있습니다.',
      source: 'official-website-icon',
      authoritySource: 'KIND',
      normalizedFormat: 'svg',
      originalImageUrl: 'https://www.samsung.com/favicon.svg',
      discoveryMethod: 'declared-icon',
      originalHomepage: 'https://www.samsung.com/',
      homepageEvidenceUrls: ['https://kind.krx.co.kr/evidence/1'],
    },
    {
      fingerprint: fingerprint(kakao),
      entity: 'https://www.kakaocorp.com/',
      imageUrl: 'https://www.kakaocorp.com/icon.png',
      sourcePage: 'https://www.kakaocorp.com/',
      license: '상표권은 각 기업에 있습니다.',
      source: 'official-website-icon',
      authoritySource: 'KIND',
    },
  ],
  assets: [samsung, kakao],
  allAssets: [
    {
      ...samsung,
      diagnostic: {
        reason: 'matched',
        stage: 'complete',
        identity: { status: 'verified', title: '삼성전자' },
        automaticAuthority: {
          homepage: 'https://www.samsung.com/',
          evidenceUrl: 'https://kind.krx.co.kr/evidence/1',
          inputHash: 'a1b2c3',
          name: '삼성전자',
          symbol: '005930',
          exchange: 'KOSPI',
          reportTitle: '사업보고서',
          reportDate: '20260315',
          authorityChain: [{ url: 'https://kind.krx.co.kr/chain/1', inputHash: 'd4e5f6' }],
          searchEvidenceUrl: 'https://kind.krx.co.kr/search/1',
          searchInputHash: '0a0b0c',
        },
      },
    },
    {
      ...kakao,
      diagnostic: {
        reason: 'timeout',
        stage: 'homepage',
        url: 'https://www.kakaocorp.com/',
        error: 'Timed out',
        status: 504,
        attemptTrace: [
          { stage: 'homepage', reason: 'http-503', status: 503, url: 'http://10.0.0.1/' },
          { reason: 'timeout', url: 'https://www.kakaocorp.com/', error: 'Timed out' },
        ],
      },
    },
    {
      ...unmatched,
      originalHomepage: 'http://localhost/',
      diagnostic: { reason: 'homepage-not-provided', stage: 'kind-authority' },
    },
  ],
  reproducibility: {
    rulesVersion: '3',
    method: 'static-html',
    catalogSha256: 'abc123',
    selectedCount: 3,
    retainedCount: 1,
    mixedCachedResults: true,
    sources: [{ source: 'KIND', sha256: 'def456' }],
  },
  rules: { version: 3 },
};
