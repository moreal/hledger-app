import type { I18n } from '@lingui/core';
import { createSignal } from 'solid-js';
import {
  formatTradeValidation as formatTradeValidationUntracked,
  i18n,
  resolveLocale,
  translateError as translateErrorUntracked,
  type AppLocale,
} from './index.ts';

const [locale, setLocale] = createSignal<AppLocale>(resolveLocale(i18n.locale));
i18n.on('change', () => setLocale(resolveLocale(i18n.locale)));

function tracked<Args extends unknown[], Result>(read: (...args: Args) => Result) {
  return (...args: Args): Result => {
    locale();
    return read(...args);
  };
}

/** The active language. Text read through this module updates in place when it changes. */
export { locale };
export const translate = tracked(i18n._.bind(i18n)) as I18n['_'];
export const translateError = tracked(translateErrorUntracked);
export const formatTradeValidation = tracked(formatTradeValidationUntracked);

export function useLingui() {
  return { _: translate, locale };
}
