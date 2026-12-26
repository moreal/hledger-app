import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { createSignal, For } from 'solid-js';
import { LedgerTransportError } from '../../../packages/client/index.ts';
import { translateError, useLingui } from '../../../packages/i18n/src/solid.ts';
import { Field, Notice } from '../../../packages/ui-web/src/index';

function LanguagePreview(props: { count: number }) {
  const { _, locale } = useLingui();
  const [draft, setDraft] = createSignal('Example coffee');
  const navigation = () => [
    _(/* i18n */ { id: 'nav.accounts', message: '항목' }),
    _(/* i18n */ { id: 'nav.transactions', message: '거래' }),
    _(/* i18n */ { id: 'nav.entry', message: '입력' }),
    _(/* i18n */ { id: 'nav.prices', message: '시세' }),
    _(/* i18n */ { id: 'nav.books', message: '책' }),
  ];
  return (
    <main
      class="ledger-app"
      lang={locale()}
      style={{ 'max-width': '720px', margin: '0 auto', display: 'grid', gap: '24px' }}
    >
      <header style={{ display: 'grid', gap: '20px', 'padding-block': '16px' }}>
        <div class="brand">
          <span class="brand-mark" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <h1>hledger</h1>
        </div>
        <nav
          style={{
            display: 'flex',
            gap: '20px',
            'flex-wrap': 'wrap',
            color: 'var(--color-muted)',
            'font-size': 'var(--type-label-size)',
          }}
        >
          <For each={navigation()} keyed={false}>
            {(label) => <span>{label()}</span>}
          </For>
        </nav>
      </header>
      <section
        style={{
          display: 'grid',
          gap: '16px',
          padding: '24px',
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          'border-radius': 'var(--radius-panel)',
        }}
      >
        <h2>{_(/* i18n */ { id: 'story.connection', message: '연결 설정' })}</h2>
        <p>
          {_(
            /* i18n */ {
              id: 'story.connectionHelp',
              message: '서버 주소와 접근 토큰을 입력해 주세요.',
            },
          )}
        </p>
        <p>
          {_(/* i18n */ { id: 'story.language', message: '언어' })}:{' '}
          {locale() === 'en' ? 'English' : '한국어'}
        </p>
      </section>
      <section
        style={{
          display: 'grid',
          gap: '16px',
          padding: '24px',
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          'border-radius': 'var(--radius-panel)',
        }}
      >
        <h2>{_(/* i18n */ { id: 'nav.entry', message: '입력' })}</h2>
        <Field
          label={_(/* i18n */ { id: 'story.description', message: '거래 내용' })}
          value={draft()}
          onInput={(event) => setDraft(event.currentTarget.value)}
        />
        <p role="status">
          {_(
            /* i18n */ {
              id: 'story.transactionCount',
              message: '{count, plural, one {거래 #개} other {거래 #개}}',
              values: { count: props.count },
            },
          )}
        </p>
        <code style={{ 'overflow-wrap': 'anywhere', color: 'var(--color-muted)' }}>
          assets:example:cash · KRW · 1000.00
        </code>
      </section>
      <Notice
        tone="danger"
        title={translateError(new LedgerTransportError('Synthetic network failure', 'network'))}
      />
    </main>
  );
}

const meta = {
  title: 'App/Language',
  component: LanguagePreview,
  args: { count: 2 },
  argTypes: { count: { control: { type: 'number', min: 0, step: 1 } } },
  parameters: {
    docs: {
      description: {
        component:
          'Switch 한국어 / English in the toolbar. Edit the draft, then switch languages to verify that it is preserved. The count control exercises English singular/plural; account names, asset IDs and exact amounts remain data.',
      },
    },
  },
} satisfies Meta<typeof LanguagePreview>;
export default meta;
type Story = StoryObj<typeof meta>;
export const NavigationSettingsAndErrors: Story = {};
export const OneTransaction: Story = { args: { count: 1 } };
export const NoTransactions: Story = { args: { count: 0 } };
