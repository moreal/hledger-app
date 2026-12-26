import {
  currencyIconSizes,
  getCurrencyIcon,
  type CurrencyIconSize,
} from '../../design-tokens/src/currency-icons';
import { tokens } from '../../design-tokens/src';

export interface CurrencyIconProps {
  commodity: string;
  size?: CurrencyIconSize | number;
  /** Omit beside visible text; provide when this icon conveys identity alone. */
  label?: string;
  class?: string;
}

export function CurrencyIcon(props: CurrencyIconProps) {
  const icon = () => getCurrencyIcon(props.commodity);
  const dimension = () => {
    const size = props.size ?? 28;
    if (typeof size !== 'number') return currencyIconSizes[size];
    return Number.isFinite(size) ? Math.max(16, size) : currencyIconSizes.medium;
  };
  return (
    <span
      class={props.class}
      role={props.label ? 'img' : undefined}
      aria-label={props.label}
      aria-hidden={props.label ? undefined : 'true'}
      data-currency-kind={icon().kind}
      title={icon().code}
      style={{
        display: 'inline-flex',
        'flex-direction': 'column',
        'justify-content': 'center',
        'align-items': 'center',
        'flex-shrink': 0,
        width: `${dimension()}px`,
        height: `${dimension()}px`,
        'border-radius': `${dimension() * 0.31}px`,
        background: icon().background,
        color: icon().foreground,
        'font-family': tokens.fontFamily.web,
        'vertical-align': 'middle',
        overflow: 'hidden',
        'line-height': 1,
      }}
    >
      <span
        aria-hidden="true"
        style={{ 'font-size': `${dimension() * 0.39}px`, 'font-weight': 600, 'line-height': 1.1 }}
      >
        {icon().glyph}
      </span>
      <span
        aria-hidden="true"
        style={{
          'font-size': `${dimension() * 0.215}px`,
          'font-weight': 600,
          'line-height': 1.15,
          'max-width': '90%',
          overflow: 'hidden',
          'white-space': 'nowrap',
          'text-overflow': 'ellipsis',
          'letter-spacing': '.02em',
        }}
      >
        {icon().code || '·'}
      </span>
    </span>
  );
}
