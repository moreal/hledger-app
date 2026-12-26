import { createSignal, For } from 'solid-js';
import { createJSXDecorator, type Meta, type StoryObj } from 'storybook-solidjs-vite';
import { tokens } from '../../design-tokens/src';
import { companyLogos } from '../../domain/src/company-logos';
import { AssetIcon, type CatalogAsset } from './AssetIdentity';

type CompanyLogo = (typeof companyLogos)[number];
const asAsset = (logo: CompanyLogo): CatalogAsset => ({
  id: `company:${logo.exchange}:${logo.symbol}`,
  symbol: logo.symbol,
  name: logo.name,
  kind: 'STOCK',
  exchange: logo.exchange,
  isin: null,
  source: 'public-logo-registry',
  sourceUrl: logo.sourcePage,
  asOf: null,
  iconText: logo.name.slice(0, 2),
  iconUrl: logo.imageUrl,
});

function LogoCard(props: { logo: CompanyLogo }) {
  const [status, setStatus] = createSignal<'loading' | 'loaded' | 'failed'>('loading');
  const asset = () => asAsset(props.logo);
  return (
    <article
      style={{
        border: '1px solid #e3e7ed',
        'border-radius': '16px',
        overflow: 'hidden',
        background: '#fff',
        'min-width': 0,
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
        {status() === 'failed' ? (
          <span style={{ 'font-size': '28px', color: '#65758b' }}>{asset().iconText}</span>
        ) : (
          <img
            src={props.logo.imageUrl}
            alt={`${props.logo.name} 로고`}
            referrerpolicy="no-referrer"
            onLoad={() => setStatus('loaded')}
            onError={() => setStatus('failed')}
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
      <div style={{ padding: '20px', display: 'grid', gap: '12px' }}>
        <div style={{ display: 'flex', gap: '10px', 'align-items': 'center' }}>
          <AssetIcon commodity={props.logo.symbol} asset={asset()} />
          <strong>{props.logo.name}</strong>
        </div>
        <div style={{ color: '#65758b', 'font-size': '13px' }}>
          {props.logo.exchange} · {props.logo.symbol}
        </div>
        <div
          role="status"
          style={{
            'font-size': '12px',
            color: status() === 'failed' ? '#a34532' : '#476577',
            'min-height': '18px',
          }}
        >
          {status() === 'loading'
            ? '이미지 불러오는 중'
            : status() === 'loaded'
              ? '✓ 실제 이미지 로드 완료'
              : '이미지 로드 실패 · 문자 대체 표시'}
        </div>
        <a
          href={props.logo.sourcePage}
          target="_blank"
          rel="noreferrer"
          style={{
            'min-height': '44px',
            display: 'flex',
            'align-items': 'center',
            'font-size': '13px',
          }}
        >
          이미지 출처 ↗
        </a>
        <small style={{ color: '#65758b', 'overflow-wrap': 'anywhere', 'line-height': 1.5 }}>
          {props.logo.license}
        </small>
      </div>
    </article>
  );
}

function CompanyGallery() {
  const [query, setQuery] = createSignal('');
  const [market, setMarket] = createSignal('all');
  const shown = () =>
    companyLogos.filter(
      (logo) =>
        (market() === 'all' || logo.exchange === market()) &&
        `${logo.name} ${logo.symbol} ${logo.exchange}`
          .toLocaleLowerCase()
          .includes(query().toLocaleLowerCase().trim()),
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
        COMPANY IDENTITIES
      </span>
      <h1 style={{ margin: '12px 0', 'font-size': '32px', 'letter-spacing': '-0.04em' }}>
        장부 속 기업을 한눈에
      </h1>
      <p style={{ color: '#65758b', 'line-height': 1.7 }}>
        한국과 미국 기업의 공개 로고. 카드 안의 작은 아이콘은 앱에서 사용하는 AssetIcon입니다.
      </p>
      <p style={{ color: '#65758b', 'font-size': '13px' }}>
        API 키 없이 공개 이미지를 불러옵니다. 네트워크 또는 출처 상태에 따라 문자로 대체될 수
        있습니다.
      </p>
      <div style={{ display: 'flex', gap: '12px', 'flex-wrap': 'wrap', margin: '28px 0 20px' }}>
        <label style={{ flex: '1 1 240px' }}>
          <span style={{ display: 'block', 'font-size': '12px', 'margin-bottom': '8px' }}>
            회사명 또는 종목 코드
          </span>
          <input
            type="search"
            value={query()}
            onInput={(event) => setQuery(event.currentTarget.value)}
            placeholder="삼성전자, AAPL…"
            style={{
              width: '100%',
              'box-sizing': 'border-box',
              'min-height': '44px',
              'border-radius': '10px',
              border: '1px solid #cbd5e1',
              padding: '10px 14px',
              'font-size': '16px',
            }}
          />
        </label>
        <label>
          <span style={{ display: 'block', 'font-size': '12px', 'margin-bottom': '8px' }}>
            거래소
          </span>
          <select
            value={market()}
            onChange={(event) => setMarket(event.currentTarget.value)}
            style={{
              'min-height': '44px',
              padding: '10px 14px',
              'border-radius': '10px',
              border: '1px solid #cbd5e1',
              'font-size': '16px',
            }}
          >
            <option value="all">전체 거래소</option>
            <For each={[...new Set(companyLogos.map((logo) => logo.exchange))]}>
              {(exchange) => <option>{exchange}</option>}
            </For>
          </select>
        </label>
      </div>
      <p aria-live="polite" style={{ 'font-size': '13px', color: '#65758b' }}>
        {shown().length}개 기업
      </p>
      <div
        style={{
          display: 'grid',
          'grid-template-columns': 'repeat(auto-fit, minmax(min(100%, 250px), 1fr))',
          gap: '16px',
        }}
      >
        <For each={shown()}>{(logo) => <LogoCard logo={logo} />}</For>
      </div>
      {shown().length === 0 && <p style={{ padding: '32px' }}>검색 결과가 없습니다.</p>}
    </main>
  );
}

function ExplicitBinding() {
  const logo = companyLogos[0];
  return (
    <section style={{ padding: '32px', display: 'grid', gap: '20px', 'max-width': '600px' }}>
      <h2>사용자 단위와 회사 연결</h2>
      <p>
        단위 이름으로 회사를 추측하지 않습니다. 같은 단위도 명시적으로 연결된 경우에만 회사 로고를
        표시합니다.
      </p>
      <div style={{ display: 'flex', 'align-items': 'center', gap: '12px' }}>
        <AssetIcon commodity="MY-SHARES" asset={asAsset(logo)} />
        <span>MY-SHARES → {logo.name} · 명시적 연결</span>
      </div>
      <div style={{ display: 'flex', 'align-items': 'center', gap: '12px' }}>
        <AssetIcon commodity={logo.symbol} />
        <span>{logo.symbol} · 연결 없는 종목 코드</span>
      </div>
      <div style={{ display: 'flex', 'align-items': 'center', gap: '12px' }}>
        <AssetIcon commodity="UNKNOWN" />
        <span>UNKNOWN · 미등록 단위</span>
      </div>
    </section>
  );
}

const meta = {
  title: 'Design System/Company Logos',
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
export const KoreaAndUnitedStates: Story = { render: () => <CompanyGallery /> };
export const ExplicitCommodityBinding: Story = { render: () => <ExplicitBinding /> };
