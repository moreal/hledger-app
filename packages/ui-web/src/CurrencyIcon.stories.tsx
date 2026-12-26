import { createSignal, For } from 'solid-js';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { currencyIcons, type CurrencyIconSize } from '../../design-tokens/src/currency-icons';
import { tokens } from '../../design-tokens/src';
import { CurrencyIcon } from './CurrencyIcon';

const meta = {
  title: 'Identity/CurrencyIcon',
  component: CurrencyIcon,
  args: { commodity: 'KRW', size: 'large', label: '대한민국 원 KRW' },
  argTypes: { size: { control: 'select', options: ['small', 'medium', 'large'] } },
  parameters: { layout: 'padded' },
} satisfies Meta<typeof CurrencyIcon>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Playground: Story = {};

function CurrencyCatalog() {
  const [query, setQuery] = createSignal('');
  const [size, setSize] = createSignal<CurrencyIconSize>('large');
  const shown = () =>
    currencyIcons.filter((icon) =>
      `${icon.code} ${icon.name} ${icon.glyph}`
        .toLowerCase()
        .includes(query().trim().toLowerCase()),
    );
  return (
    <section
      style={{
        'font-family': tokens.fontFamily.web,
        color: tokens.colors.text,
        'max-width': '1100px',
      }}
    >
      <h1 style={{ 'font-size': '24px' }}>통화 아이콘</h1>
      <p style={{ color: tokens.colors.muted }}>
        공통 네이비 팔레트 · 기호와 ISO 코드를 함께 표시합니다.
      </p>
      <div
        style={{
          display: 'flex',
          'flex-wrap': 'wrap',
          gap: '12px',
          'align-items': 'center',
          'margin-bottom': '24px',
        }}
      >
        <label>
          통화 검색{' '}
          <input
            value={query()}
            onInput={(event) => setQuery(event.currentTarget.value)}
            placeholder="USD, dollar, ₩"
            type="search"
            style={{
              'min-height': '44px',
              'font-size': '16px',
              border: `1px solid ${tokens.colors.borderStrong}`,
              'border-radius': '10px',
              padding: '0 12px',
            }}
          />
        </label>
        <label>
          크기{' '}
          <select
            value={size()}
            onChange={(event) => setSize(event.currentTarget.value as CurrencyIconSize)}
            style={{ 'min-height': '44px', 'font-size': '16px' }}
          >
            <option value="small">Small · 24</option>
            <option value="medium">Medium · 32</option>
            <option value="large">Large · 48</option>
          </select>
        </label>
        <span role="status">
          {shown().length} / {currencyIcons.length}
        </span>
      </div>
      <div
        style={{
          display: 'grid',
          'grid-template-columns': 'repeat(auto-fill, minmax(175px, 1fr))',
          gap: '12px',
        }}
      >
        <For each={shown()}>
          {(icon) => (
            <div
              style={{
                display: 'flex',
                gap: '12px',
                'align-items': 'center',
                padding: '16px',
                'border-radius': '16px',
                border: `1px solid ${tokens.colors.border}`,
                'min-width': 0,
              }}
            >
              <CurrencyIcon commodity={icon.code} size={size()} />
              <div style={{ 'min-width': 0 }}>
                <strong>{icon.code}</strong>
                <div
                  style={{
                    'font-size': '13px',
                    color: tokens.colors.muted,
                    'margin-top': '4px',
                    'overflow-wrap': 'anywhere',
                  }}
                >
                  {icon.name}
                </div>
              </div>
            </div>
          )}
        </For>
      </div>
      {shown().length === 0 && <p>일치하는 통화가 없습니다.</p>}
    </section>
  );
}
export const AllCurrencies: Story = { render: () => <CurrencyCatalog /> };
export const SizesAndSharedSymbols: Story = {
  render: () => (
    <div style={{ display: 'flex', 'flex-wrap': 'wrap', gap: '24px' }}>
      <For each={['KRW', 'USD', 'CAD', 'AUD', 'EUR', 'JPY', 'CNY', 'GBP', 'INR']}>
        {(code) => (
          <div style={{ display: 'flex', gap: '8px', 'align-items': 'center' }}>
            <For each={['small', 'medium', 'large'] as const}>
              {(size) => <CurrencyIcon commodity={code} size={size} label={`${code} ${size}`} />}
            </For>
          </div>
        )}
      </For>
    </div>
  ),
};
export const CustomCommodities: Story = {
  render: () => (
    <div style={{ display: 'flex', 'flex-wrap': 'wrap', gap: '24px' }}>
      <For each={['usd', 'BTC', '005930', '삼성전자', 'MY VERY LONG CUSTOM COMMODITY', '']}>
        {(code) => (
          <div style={{ display: 'flex', 'align-items': 'center', gap: '8px' }}>
            <CurrencyIcon commodity={code} size="large" />
            <span>{code || '(빈 단위)'}</span>
          </div>
        )}
      </For>
    </div>
  ),
};
