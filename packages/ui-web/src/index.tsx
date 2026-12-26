import { useLingui } from '../../i18n/src/solid';
import { formatAssetQuantity } from '../../domain/src/asset-quantity';
export { CurrencyIcon } from './CurrencyIcon';
import type { ComponentProps, JSX } from '@solidjs/web';
import { children, createUniqueId, For, omit, Show } from 'solid-js';
import { AssetIdentity, useAssetMetadata } from './AssetIdentity';
export { AssetIdentity, AssetIcon, AssetMetadataProvider, useAssetMetadata } from './AssetIdentity';

export type IconName =
  | 'accounts'
  | 'transactions'
  | 'plus'
  | 'prices'
  | 'sync'
  | 'search'
  | 'layers'
  | 'arrow'
  | 'chevron'
  | 'check'
  | 'info'
  | 'alert';
const iconPaths: Record<IconName, () => JSX.Element> = {
  accounts: () => <path d="M4 5h16v14H4zM4 9h16M9 9v10" />,
  transactions: () => <path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4" />,
  plus: () => <path d="M12 5v14M5 12h14" />,
  prices: () => <path d="m4 17 6-6 4 3 6-9m-6 0h6v6" />,
  sync: () => <path d="M20 10a8 8 0 0 0-14-4L3 9m0-5v5h5M4 14a8 8 0 0 0 14 4l3-3m0 5v-5h-5" />,
  search: () => (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m16 16 4 4" />
    </>
  ),
  layers: () => <path d="m12 3 10 5-10 5L2 8l10-5Zm-9 9 9 5 9-5M3 16l9 5 9-5" />,
  arrow: () => <path d="M4 12h16m-6-6 6 6-6 6" />,
  chevron: () => <path d="m9 5 7 7-7 7" />,
  check: () => <path d="m5 12 4 4L19 6" />,
  info: () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6m0-10v.01" />
    </>
  ),
  alert: () => <path d="M12 3 2 21h20L12 3ZM12 9v5m0 3v.01" />,
};
export function Icon(props: { name: IconName; class?: string }) {
  return (
    <svg
      class={`icon ${props.class ?? ''}`}
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.7"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {iconPaths[props.name]()}
    </svg>
  );
}

export function Button(
  props: ComponentProps<'button'> & { variant?: 'primary' | 'secondary' | 'quiet' },
) {
  return (
    <button
      {...omit(props, 'variant', 'class', 'type')}
      type={props.type ?? 'button'}
      class={`button button--${props.variant ?? 'primary'} ${props.class ?? ''}`}
    />
  );
}

export function Field(
  props: ComponentProps<'input'> & { label: string; hint?: string; error?: string },
) {
  const generatedId = createUniqueId();
  const inputId = () => props.id ?? generatedId;
  const hintId = () => `${inputId()}-hint`;
  const errorId = () => `${inputId()}-error`;
  const descriptions = () =>
    [props['aria-describedby'], props.hint ? hintId() : '', props.error ? errorId() : '']
      .filter(Boolean)
      .join(' ') || undefined;
  return (
    <div class={`field ${props.class ?? ''}`}>
      <label for={inputId()}>{props.label}</label>
      <input
        {...omit(props, 'label', 'hint', 'error', 'class', 'id')}
        id={inputId()}
        aria-invalid={props.error ? 'true' : undefined}
        aria-describedby={descriptions()}
      />
      <Show when={props.hint}>
        <span id={hintId()} class="field__hint">
          {props.hint}
        </span>
      </Show>
      <Show when={props.error}>
        <span id={errorId()} class="field__error" role="alert">
          <Icon name="alert" />
          {props.error}
        </span>
      </Show>
    </div>
  );
}

export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';
export function Badge(props: { children: JSX.Element; tone?: Tone }) {
  return (
    <span class={`badge badge--${props.tone ?? 'neutral'}`}>
      <span class="badge__dot" aria-hidden="true" />
      {props.children}
    </span>
  );
}
export function Notice(props: {
  title: string;
  children?: JSX.Element;
  tone?: Tone;
  action?: JSX.Element;
}) {
  const body = children(() => props.children);
  const tone = () => props.tone ?? 'neutral';
  return (
    <div class={`notice notice--${tone()}`} role={tone() === 'danger' ? 'alert' : 'status'}>
      <Icon
        name={
          tone() === 'danger' || tone() === 'warning'
            ? 'alert'
            : tone() === 'success'
              ? 'check'
              : 'info'
        }
      />
      <div class="notice__body">
        <strong>{props.title}</strong>
        <Show when={body()}>
          <p>{body()}</p>
        </Show>
      </div>
      {props.action}
    </div>
  );
}
export function Money(props: { value: string; commodity: string; class?: string }) {
  const metadata = useAssetMetadata();
  return (
    <span class={`money ${metadata ? 'money--asset' : ''} ${props.class ?? ''}`}>
      <Show when={metadata}>
        <AssetIdentity commodity={props.commodity} />
      </Show>
      <span class="money__amount">
        {formatAssetQuantity(props.value, props.commodity, metadata?.bindings.get(props.commodity))}
      </span>
    </span>
  );
}
export function AccountRow(props: {
  name: string;
  path: string;
  depth?: number;
  balances: readonly { value: string; commodity: string }[];
  count: number;
  selected?: boolean;
  onClick?: () => void;
}) {
  const { _ } = useLingui();
  const content = () => (
    <>
      <span class="account-row__identity">
        <span class="account-glyph">
          <Icon name="accounts" />
        </span>
        <span class="row-copy">
          <strong>{props.name}</strong>
          <span>{props.path}</span>
        </span>
      </span>
      <span class="account-row__numbers">
        <For each={props.balances} keyed={false}>
          {(balance) => <Money {...balance()} />}
        </For>
        <span class="row-meta">
          {_(
            /* i18n */ {
              id: 'ui.accounts.transactionCount',
              message: '거래 {count}건',
              values: { count: props.count },
            },
          )}
        </span>
      </span>
      <Show when={props.onClick}>
        <Icon class="row-chevron" name="chevron" />
      </Show>
    </>
  );
  return (
    <Show when={props.onClick} fallback={<div class="account-row">{content()}</div>}>
      <button
        type="button"
        class={`account-row ${props.selected ? 'is-selected' : ''}`}
        aria-pressed={props.selected ? 'true' : 'false'}
        onClick={props.onClick}
      >
        {content()}
      </button>
    </Show>
  );
}
export function TransactionRow(props: {
  date: string;
  description: string;
  account: string;
  amount: { value: string; commodity: string };
  status: 'unmarked' | 'pending' | 'cleared';
  selected?: boolean;
  onClick?: () => void;
}) {
  const { _ } = useLingui();
  const content = () => (
    <>
      <span class="transaction-date">
        {props.date.slice(5).replace('-', '.')}
        <span>{props.date.slice(0, 4)}</span>
      </span>
      <span class="row-copy">
        <strong>{props.description}</strong>
        <span>{props.account}</span>
      </span>
      <span class="transaction-row__end">
        <Money {...props.amount} />
        <span class="row-meta">
          {props.status === 'cleared'
            ? _(/* i18n */ { id: 'ui.transactions.status.cleared', message: '확인 완료' })
            : props.status === 'pending'
              ? _(/* i18n */ { id: 'ui.transactions.status.pending', message: '확인 대기' })
              : _(/* i18n */ { id: 'ui.transactions.status.unmarked', message: '미표시' })}
        </span>
      </span>
      <Show when={props.onClick}>
        <Icon class="row-chevron" name="chevron" />
      </Show>
    </>
  );
  return (
    <Show when={props.onClick} fallback={<div class="transaction-row">{content()}</div>}>
      <button
        type="button"
        class={`transaction-row ${props.selected ? 'is-selected' : ''}`}
        aria-expanded={props.selected ? 'true' : 'false'}
        onClick={props.onClick}
      >
        {content()}
      </button>
    </Show>
  );
}
export function PostingRow(props: {
  index: number;
  account: string;
  amount: string;
  commodity: string;
  onAccountChange?: (value: string) => void;
  onAmountChange?: (value: string) => void;
  accountError?: string;
  amountError?: string;
  disabled?: boolean;
}) {
  const { _ } = useLingui();
  return (
    <div class="posting-row">
      <span class="posting-index" aria-hidden="true">
        {String(props.index).padStart(2, '0')}
      </span>
      <Field
        id={`posting-${props.index}-account`}
        label={_(
          /* i18n */ {
            id: 'ui.postings.accountLabel',
            message: '내역 {index} 항목',
            values: { index: props.index },
          },
        )}
        error={props.accountError}
        value={props.account}
        onInput={(event) => props.onAccountChange?.(event.currentTarget.value)}
        readonly={!props.onAccountChange}
        disabled={props.disabled}
        required
        maxlength={512}
      />
      <Field
        id={`posting-${props.index}-amount`}
        label={_(
          /* i18n */ {
            id: 'ui.postings.amountLabel',
            message: '내역 {index} 금액 / 수량 ({commodity})',
            values: { index: props.index, commodity: props.commodity },
          },
        )}
        error={props.amountError}
        hint={_(/* i18n */ { id: 'ui.postings.amountHint', message: '예: 6500 또는 -6500.00' })}
        value={props.amount}
        onInput={(event) => props.onAmountChange?.(event.currentTarget.value)}
        readonly={!props.onAmountChange}
        disabled={props.disabled}
        inputmode="decimal"
        autocomplete="off"
        spellcheck="false"
        required
      />
    </div>
  );
}
