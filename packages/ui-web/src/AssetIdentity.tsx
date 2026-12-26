import { isPngDataUrl } from '../../domain/src/icon-url';
import type { JSX } from '@solidjs/web';
import { createContext, createEffect, createSignal, Show, untrack, useContext } from 'solid-js';
import type { AssetFieldsFragment, LedgerClient } from '../../client/index';
import { getAssetUnitOptions } from '../../domain/src/asset-units';
import { CurrencyIcon } from './CurrencyIcon';
import { getCurrencyIcon } from '../../design-tokens/src/currency-icons';

export type CatalogAsset = AssetFieldsFragment;
type Metadata = {
  readonly client: LedgerClient | null;
  readonly bindings: ReadonlyMap<string, CatalogAsset>;
  readonly error: string;
  setBinding: (commodity: string, assetId: string | null) => Promise<boolean>;
};
const emptyBindings = new Map<string, CatalogAsset>();
const AssetMetadataContext = createContext<Metadata | null>(null);
const message = (error: unknown) =>
  error instanceof Error ? error.message : '이름 연결을 저장하지 못했습니다.';

/** Display metadata is scoped to the authenticated client, never to transaction drafts. */
export function AssetMetadataProvider(props: {
  client: LedgerClient | null;
  revision?: number;
  children: JSX.Element;
}) {
  const [state, setState] = createSignal<{
    client: LedgerClient | null;
    bindings: ReadonlyMap<string, CatalogAsset>;
    error: string;
  }>({ client: null, bindings: emptyBindings, error: '' });
  const [refresh, setRefresh] = createSignal(0);
  const activeClient = () => untrack(() => props.client);
  let readGeneration = 0;
  const writes = new Map<string, LedgerClient>();
  createEffect(
    () => ({ client: props.client, revision: props.revision, refresh: refresh() }),
    ({ client }) => {
      const serial = ++readGeneration;
      if (!client) return;
      void client
        .assetBindings()
        .then((result) => {
          if (activeClient() !== client || serial !== readGeneration) return;
          if (result.errors?.length || !result.data?.assetBindings)
            throw new Error(
              result.errors?.map((item) => item.message).join(' · ') ||
                '이름 연결 정보를 읽지 못했습니다.',
            );
          setState({
            client,
            bindings: new Map(
              result.data.assetBindings.map((binding) => [binding.commodity, binding.asset]),
            ),
            error: '',
          });
        })
        .catch((error: unknown) => {
          if (activeClient() === client && serial === readGeneration)
            setState((old) => ({
              client,
              bindings: old.client === client ? old.bindings : emptyBindings,
              error: message(error),
            }));
        });
      return () => {
        readGeneration++;
      };
    },
  );
  async function setBinding(commodity: string, assetId: string | null) {
    const client = activeClient();
    if (!client) return false;
    if (!commodity.trim() || commodity.length > 32)
      throw new Error('자산을 1~32자로 입력해 주세요.');
    if (writes.get(commodity) === client)
      throw new Error('이 단위의 이름 연결을 저장 중입니다. 잠시 후 다시 시도해 주세요.');
    writes.set(commodity, client);
    readGeneration++;
    try {
      const result = await client.setAssetBinding({ commodity, assetId });
      if (activeClient() !== client) return false;
      const saved = result.data?.setAssetBinding;
      if (
        result.errors?.length ||
        !saved ||
        saved.commodity !== commodity ||
        (assetId === null
          ? saved.binding !== null
          : saved.binding?.asset.id !== assetId || saved.binding.commodity !== commodity)
      )
        throw new Error(
          result.errors?.map((item) => item.message).join(' · ') ||
            '이름 연결 저장을 확인하지 못했습니다. 입력은 그대로 유지합니다.',
        );
      setState((old) => {
        const bindings = new Map(old.client === client ? old.bindings : emptyBindings);
        if (saved.binding) bindings.set(commodity, saved.binding.asset);
        else bindings.delete(commodity);
        return { client, bindings, error: '' };
      });
      setRefresh((value) => value + 1);
      return true;
    } finally {
      if (writes.get(commodity) === client) writes.delete(commodity);
    }
  }
  const current = () =>
    state().client === props.client ? state() : { bindings: emptyBindings, error: '' };
  return (
    <AssetMetadataContext
      value={{
        get client() {
          return props.client;
        },
        get bindings() {
          return current().bindings;
        },
        get error() {
          return current().error;
        },
        setBinding,
      }}
    >
      {props.children}
    </AssetMetadataContext>
  );
}

export const useAssetMetadata = () => useContext(AssetMetadataContext);
const currencyNames = new Map(
  getAssetUnitOptions().map((option) => [
    option.value,
    option.label.split(' · ').slice(1).join(' · '),
  ]),
);
export function assetDisplayName(commodity: string, asset?: CatalogAsset) {
  return asset?.name ?? currencyNames.get(commodity) ?? commodity;
}

export function AssetIcon(props: { commodity: string; asset?: CatalogAsset; class?: string }) {
  const [failedUrl, setFailedUrl] = createSignal('');
  const url = () =>
    props.asset?.iconUrl &&
    (props.asset.iconUrl.startsWith('https://') ||
      /^\/(?![/\\])/.test(props.asset.iconUrl) ||
      isPngDataUrl(props.asset.iconUrl))
      ? props.asset.iconUrl
      : '';
  const currency = () =>
    props.asset
      ? props.asset.kind === 'CURRENCY'
      : getCurrencyIcon(props.commodity).kind === 'currency';
  const image = () => (url() !== failedUrl() ? url() : '');
  const text = () => (props.asset?.iconText || props.commodity.trim()).slice(0, 2) || '·';
  return (
    <Show
      when={image() || !currency()}
      fallback={
        <CurrencyIcon commodity={props.asset?.symbol ?? props.commodity} class={props.class} />
      }
    >
      <span
        class={`asset-icon asset-icon--${props.asset?.kind.toLowerCase() ?? (currency() ? 'currency' : 'custom')} ${props.class ?? ''}`}
        aria-hidden="true"
      >
        <Show when={image()} fallback={text()}>
          <img
            src={image()}
            alt=""
            loading="lazy"
            referrerpolicy="no-referrer"
            onError={() => setFailedUrl(url())}
          />
        </Show>
      </span>
    </Show>
  );
}
export function AssetIdentity(props: { commodity: string }) {
  const metadata = useAssetMetadata();
  const asset = () => metadata?.bindings.get(props.commodity);
  const name = () => assetDisplayName(props.commodity, asset());
  return (
    <span class="asset-identity" title={props.commodity}>
      <AssetIcon commodity={props.commodity} asset={asset()} />
      <span class="asset-identity__copy">
        <span>{name()}</span>
        {name() !== props.commodity && <small>{asset()?.symbol ?? props.commodity}</small>}
      </span>
    </span>
  );
}
