/**
 * Produto escaneado na prateleira: do código de barras às ofertas da Amazon e da Shopee.
 *
 * 1. Busca interna: o cache por produto (de qualquer nota ou escaneamento, de qualquer
 *    usuário, nos últimos PRICE_CACHE_DAYS) responde na hora, sem SerpApi nem Claude.
 * 2. Sem cache, a API de preços. O produto é identificado pela descrição de um cupom já
 *    importado com o mesmo código; se nenhum tiver, por uma busca do próprio código de
 *    barras. Daí segue o mesmo caminho da comparação de notas (resolve.ts), e o
 *    resultado vai para o cache.
 *
 * O preço da prateleira não entra aqui: o app compara com o que o usuário digitar.
 */
import { AppError } from './errors.ts';
import { canonicalGtin } from './gtin.ts';
import { isMultipackTitle } from './matcher-heuristic.ts';
import type { ItemForMatching, Matcher, NormalizedItem } from './matching.ts';
import { round2, round4 } from './money.ts';
import { type RawOffer, type SearchFn, SearchLimitError, type Store } from './prices.ts';
import { type CachedOffer, type ProductCache, productKey } from './product-cache.ts';
import { cheapestPerKind, resolveProducts, unitCostOf, usableFromCache } from './resolve.ts';

export interface ProductCatalog {
  /** Descrição de um cupom já importado (de qualquer usuário) com esse código de barras. */
  findDescription(gtin: string): Promise<string | null>;
}

export interface LookupDeps {
  matcher: Matcher;
  /** null quando a SerpApi não está configurada: só a busca interna responde. */
  search: SearchFn | null;
  productCache: ProductCache;
  catalog: ProductCatalog;
  searchSimilars?: boolean;
}

export interface LookupOffer {
  match: 'exact' | 'similar';
  store: Store;
  title: string;
  url: string;
  thumbnail: string | null;
  delivery: string | null;
  price: number;
  shipping: number | null;
  /** Quantas unidades do produto escaneado a oferta equivale (kit com 3 = 3). */
  units_equivalent: number;
  /** (preço + frete) / units_equivalent: comparável com o preço da prateleira. */
  unit_cost: number;
  fetched_at: string;
}

export interface LookupResult {
  gtin: string;
  /**
   * compared: há ofertas · no_offers: produto conhecido, nenhuma oferta comparável ·
   * not_eligible: produto que não se compra online · not_found: código sem anúncio na Amazon nem na Shopee
   */
  status: 'compared' | 'no_offers' | 'not_eligible' | 'not_found';
  /** cache: produto já pesquisado (busca interna) · search: buscado agora na API */
  source: 'cache' | 'search';
  product: { name: string; brand: string | null; generic_name: string | null; size_label: string | null } | null;
  /** Mais baratas primeiro, até 5 do mesmo produto e 5 similares. */
  offers: LookupOffer[];
  /** Identificado ou classificado pelas regras simples porque o Claude falhou agora. */
  simplified: boolean;
}

export async function lookupProduct(gtin: string, deps: LookupDeps): Promise<LookupResult> {
  const code = canonicalGtin(gtin);
  const key = productKey({ gtin: code, description: '' });

  // 1. Busca interna
  const cached = await deps.productCache.getMany([key]);
  const hit = cached.get(key);
  if (hit && usableFromCache(hit, deps.matcher)) {
    return toResult(code, 'cache', hit.normalized, hit.offers, hit.fetchedAt, false);
  }

  // 2. API de preços
  const search = deps.search;
  if (!search) throw new AppError('search_disabled', 'A busca de preços não está configurada no servidor.', 503);

  let description = await deps.catalog.findDescription(code);
  let byBarcode: RawOffer[] = [];
  if (!description) {
    byBarcode = await searchOrFail(() => search(code, 'exact'));
    if (byBarcode.length === 0) {
      return { gtin: code, status: 'not_found', source: 'search', product: null, offers: [], simplified: false };
    }
    // Título de anúncio como descrição; de preferência um que não seja kit (o código é de uma embalagem).
    description = (byBarcode.find((o) => !isMultipackTitle(o.title)) ?? byBarcode[0]).title;
  }

  const item: ItemForMatching = { index: 0, description, gtin: code, quantity: 1, unit: 'UN', unitPrice: null };
  const resolved = await resolveProducts([item], { ...deps, search }, {
    cached,
    extraOffers: new Map([[0, byBarcode]]),
  });
  if (resolved.pending.has(0)) throw unavailable(resolved.searchLimitReached);

  const { index: _index, ...identity } = resolved.normalized.get(0)!;
  const product = resolved.products.get(0);
  return toResult(
    code,
    'search',
    identity,
    product?.offers ?? [],
    product?.fetchedAt ?? new Date().toISOString(),
    resolved.simplifiedCount > 0,
  );
}

function toResult(
  gtin: string,
  source: LookupResult['source'],
  identity: Omit<NormalizedItem, 'index'>,
  offers: CachedOffer[],
  fetchedAt: string,
  simplified: boolean,
): LookupResult {
  const product = {
    name: identity.productName,
    brand: identity.brand,
    generic_name: identity.genericName,
    size_label: identity.sizeLabel,
  };
  if (!identity.onlineEligible) return { gtin, status: 'not_eligible', source, product, offers: [], simplified };

  const priced = offers
    .map((o) => toLookupOffer(o, fetchedAt))
    .filter((o): o is LookupOffer => o !== null)
    .sort((a, b) => a.unit_cost - b.unit_cost);
  const list = cheapestPerKind(priced);
  return { gtin, status: list.length ? 'compared' : 'no_offers', source, product, offers: list, simplified };
}

function toLookupOffer(offer: CachedOffer, fetchedAt: string): LookupOffer | null {
  const unitCost = unitCostOf(offer);
  if (unitCost == null) return null;
  return {
    match: offer.match,
    store: offer.store,
    title: offer.title,
    url: offer.url,
    thumbnail: offer.thumbnail,
    delivery: offer.delivery,
    price: round2(offer.price),
    shipping: offer.shipping == null ? null : round2(offer.shipping),
    units_equivalent: round4(offer.unitsEquivalent),
    unit_cost: round4(unitCost),
    fetched_at: fetchedAt,
  };
}

async function searchOrFail(run: () => Promise<RawOffer[]>): Promise<RawOffer[]> {
  try {
    return await run();
  } catch (err) {
    console.error('barcode search failed', err);
    throw unavailable(err instanceof SearchLimitError);
  }
}

function unavailable(limitReached: boolean): AppError {
  return limitReached
    ? new AppError('search_limit', 'O limite de buscas de preço acabou por agora. Tente de novo mais tarde.', 503)
    : new AppError('search_failed', 'Não conseguimos buscar os preços agora. Tente de novo em instantes.', 503);
}
