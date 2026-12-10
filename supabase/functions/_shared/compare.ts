/**
 * Compara os itens de uma nota com ofertas da Amazon e da Shopee.
 *
 * produto de cada item (resolve.ts: cache → identificação → busca → classificação)
 * → custo por unidade → melhor oferta e economia por item → resumo da nota.
 */
import type { ItemForMatching, Matcher } from './matching.ts';
import { round2, round4 } from './money.ts';
import type { SearchFn, Store } from './prices.ts';
import type { CachedOffer, ProductCache } from './product-cache.ts';
import { cheapestPerKind, resolveProducts, unitCostOf } from './resolve.ts';

/** Oferta que sai por menos de 25% do preço pago quase sempre é comparação errada. */
const MIN_PRICE_RATIO = 0.25;

export interface DbItem {
  id: string;
  position: number;
  description: string;
  gtin: string | null;
  quantity: number;
  unit: string;
  unit_price: number;
  total_price: number;
}

export interface NewOffer {
  item_id: string;
  match: 'exact' | 'similar';
  store: Store;
  title: string;
  url: string;
  thumbnail: string | null;
  delivery: string | null;
  price: number;
  shipping: number | null;
  units_equivalent: number;
  unit_cost: number;
  source: string;
  /** Quando o preço foi consultado (pode ser de uma nota anterior, via cache). */
  fetched_at: string;
}

export interface SavedOffer extends NewOffer {
  id: string;
}

export interface ItemResult {
  id: string;
  display_name: string;
  brand: string | null;
  generic_name: string | null;
  size_label: string | null;
  /** pending = a busca falhou ou o limite da SerpApi acabou; entra na próxima atualização. */
  match_status: 'pending' | 'not_eligible' | 'no_offers' | 'compared';
  best_exact_offer_id: string | null;
  best_any_offer_id: string | null;
  savings_exact: number;
  savings_any: number;
}

export interface CompareSummary {
  savings_exact: number;
  savings_any: number;
  cheaper_exact_count: number;
  cheaper_any_count: number;
}

export interface CompareResult {
  summary: CompareSummary;
  /** Itens elegíveis que ficaram sem comparação (busca falhou). */
  pendingCount: number;
  /** Itens elegíveis comparados (do cache ou buscados agora). */
  comparedCount: number;
  /** Itens resolvidos pelo cache, sem busca nem Claude. */
  fromCacheCount: number;
  /** Buscas pedidas à SerpApi (as que estavam no cache de buscas não custam). */
  searchCount: number;
  /** O limite de buscas da SerpApi acabou no meio da comparação. */
  searchLimitReached: boolean;
  /**
   * Produtos que caíram nas regras simples porque o Claude falhou (sem crédito, fora do ar...).
   * Sempre 0 quando o app roda só com as regras simples, por não ter chave da Anthropic.
   */
  simplifiedCount: number;
}

export interface CompareRepo {
  loadItems(receiptId: string): Promise<DbItem[]>;
  /** Apaga as ofertas antigas da nota e grava as novas, devolvendo-as com id. */
  replaceOffers(receiptId: string, offers: NewOffer[]): Promise<SavedOffer[]>;
  saveItemResults(results: ItemResult[]): Promise<void>;
}

export interface CompareDeps {
  repo: CompareRepo;
  matcher: Matcher;
  search: SearchFn;
  productCache?: ProductCache;
  /** false = só busca o mesmo produto (1 busca por item em vez de 2). Padrão: true. */
  searchSimilars?: boolean;
}

export async function compareReceipt(receiptId: string, deps: CompareDeps): Promise<CompareResult> {
  const items = await deps.repo.loadItems(receiptId);
  const forMatching: ItemForMatching[] = items.map((it) => ({
    index: it.position,
    description: it.description,
    gtin: it.gtin,
    quantity: Number(it.quantity),
    unit: it.unit,
    unitPrice: Number(it.unit_price),
  }));
  const dbItemOf = new Map(items.map((it) => [it.position, it]));

  const { normalized, eligible, pending, products, fromCache, searchCount, searchLimitReached, simplifiedCount } =
    await resolveProducts(forMatching, deps);
  const isEligible = (it: ItemForMatching) => eligible.has(it.index);

  // Ofertas aceitas, com o preço pago nesta nota
  const newOffers: NewOffer[] = [];
  for (const it of forMatching) {
    const product = products.get(it.index);
    if (!product || !isEligible(it)) continue;
    const dbItem = dbItemOf.get(it.index)!;
    const accepted = product.offers
      .map((o) => toOffer(dbItem, o, product.fetchedAt))
      .filter((o): o is NewOffer => o !== null)
      .sort((a, b) => a.unit_cost - b.unit_cost);
    newOffers.push(...cheapestPerKind(accepted));
  }
  const saved = await deps.repo.replaceOffers(receiptId, newOffers);

  // Resultado por item
  const results: ItemResult[] = items.map((dbItem) => {
    const n = normalized.get(dbItem.position);
    const offers = saved.filter((o) => o.item_id === dbItem.id);
    const best = pickBest(dbItem, offers);
    return {
      id: dbItem.id,
      display_name: n?.productName ?? dbItem.description,
      brand: n?.brand ?? null,
      generic_name: n?.genericName ?? null,
      size_label: n?.sizeLabel ?? null,
      match_status: pending.has(dbItem.position)
        ? 'pending'
        : !eligible.has(dbItem.position)
        ? 'not_eligible'
        : offers.length
        ? 'compared'
        : 'no_offers',
      ...best,
    };
  });
  await deps.repo.saveItemResults(results);

  return {
    summary: summarize(results),
    pendingCount: pending.size,
    comparedCount: eligible.size - pending.size,
    fromCacheCount: [...fromCache].filter((index) => eligible.has(index)).length,
    searchCount,
    searchLimitReached,
    simplifiedCount,
  };
}

/** Aviso mostrado na nota pronta, ou null se correu tudo bem. Com aviso, "Atualizar preços" é liberado na hora. */
export function statusDetail(
  result: Pick<CompareResult, 'pendingCount' | 'searchLimitReached' | 'simplifiedCount'>,
): string | null {
  const notices: string[] = [];
  if (result.pendingCount > 0) {
    const items = result.pendingCount === 1 ? '1 item ficou' : `${result.pendingCount} itens ficaram`;
    notices.push(
      result.searchLimitReached
        ? `${items} sem comparação porque o limite de buscas de preço acabou. Toque em Atualizar preços mais tarde.`
        : `${items} sem comparação por uma falha na busca de preços. Toque em Atualizar preços para tentar de novo.`,
    );
  }
  if (result.simplifiedCount > 0) {
    const products = result.simplifiedCount === 1 ? '1 produto foi comparado' : `${result.simplifiedCount} produtos foram comparados`;
    notices.push(
      `${products} de forma simplificada, por uma falha na identificação: outras marcas e kits podem faltar ou estar imprecisos. Toque em Atualizar preços mais tarde.`,
    );
  }
  return notices.length ? notices.join(' ') : null;
}

function toOffer(item: DbItem, offer: CachedOffer, fetchedAt: string): NewOffer | null {
  const unitCost = unitCostOf(offer);
  if (unitCost == null || unitCost < Number(item.unit_price) * MIN_PRICE_RATIO) return null;
  return {
    item_id: item.id,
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
    source: offer.source,
    fetched_at: fetchedAt,
  };
}

/** Melhor oferta "mesmo produto" e melhor oferta em geral (mesmo produto ou similar). */
export function pickBest(
  item: Pick<DbItem, 'unit_price' | 'quantity'>,
  offers: Array<Pick<SavedOffer, 'id' | 'match' | 'unit_cost'>>,
): Pick<ItemResult, 'best_exact_offer_id' | 'best_any_offer_id' | 'savings_exact' | 'savings_any'> {
  const cheapest = (list: typeof offers) =>
    list.reduce<(typeof offers)[number] | null>((min, o) => (!min || o.unit_cost < min.unit_cost ? o : min), null);
  const bestExact = cheapest(offers.filter((o) => o.match === 'exact'));
  const bestAny = cheapest(offers);
  const savingsFor = (o: (typeof offers)[number] | null) =>
    o ? Math.max(0, round2((Number(item.unit_price) - o.unit_cost) * Number(item.quantity))) : 0;
  return {
    best_exact_offer_id: bestExact?.id ?? null,
    best_any_offer_id: bestAny?.id ?? null,
    savings_exact: savingsFor(bestExact),
    savings_any: savingsFor(bestAny),
  };
}

export function summarize(results: Array<Pick<ItemResult, 'savings_exact' | 'savings_any'>>): CompareSummary {
  return {
    savings_exact: round2(results.reduce((acc, r) => acc + r.savings_exact, 0)),
    savings_any: round2(results.reduce((acc, r) => acc + r.savings_any, 0)),
    cheaper_exact_count: results.filter((r) => r.savings_exact > 0).length,
    cheaper_any_count: results.filter((r) => r.savings_any > 0).length,
  };
}
