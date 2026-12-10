/**
 * Compara os itens de uma nota com ofertas da Amazon e da Shopee.
 *
 * cache por produto → normalize (só o que faltou) → busca (mesmo produto + similares)
 * → classify → custo por unidade → melhor oferta e economia por item → resumo da nota.
 */
import { mapWithConcurrency } from './concurrency.ts';
import type { CandidateOffer, ItemForMatching, Matcher, NormalizedItem, OfferVerdict } from './matching.ts';
import { isSoldByWeight } from './matching.ts';
import { round2, round4 } from './money.ts';
import { type QueryKind, type RawOffer, type SearchFn, SearchLimitError, type Store } from './prices.ts';
import { type CachedOffer, type CachedProduct, type ProductCache, productKey } from './product-cache.ts';

const SEARCH_CONCURRENCY = 4;
/** Por motor: com Google Shopping + Amazon, a Amazon direta não fica atrás das 10 do Google. */
const RESULTS_PER_ENGINE = 10;
const MAX_CANDIDATES = 30;
const MAX_OFFERS_PER_KIND = 5;
/** Oferta que sai por menos de 25% do preço pago quase sempre é comparação errada. */
const MIN_PRICE_RATIO = 0.25;
const MAX_UNITS_EQUIVALENT = 48;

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

interface Query {
  kind: QueryKind;
  q: string;
}

/** A mesma consulta pode rodar em motores diferentes conforme o tipo, então o tipo entra na chave. */
const queryKey = ({ kind, q }: Query) => `${kind}:${q.toLowerCase().replace(/\s+/g, ' ').trim()}`;

/** As primeiras `n` ofertas de cada motor, na ordem em que vieram. */
function firstPerEngine(offers: RawOffer[], n: number): RawOffer[] {
  const taken = new Map<string, number>();
  return offers.filter((o) => {
    const count = (taken.get(o.source) ?? 0) + 1;
    taken.set(o.source, count);
    return count <= n;
  });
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
  const keyOf = new Map(items.map((it) => [it.position, productKey(it)]));
  const dbItemOf = new Map(items.map((it) => [it.position, it]));
  const usingHeuristic = deps.matcher.name === 'heuristic';

  // 0. Produtos já conhecidos. Resultado das regras simples não vale quando o Claude está ligado.
  const cached = deps.productCache && items.length
    ? await deps.productCache.getMany([...new Set(keyOf.values())])
    : new Map<string, CachedProduct>();
  const fromCache = new Map<number, CachedProduct>();
  for (const it of forMatching) {
    const product = cached.get(keyOf.get(it.index)!);
    if (product && (usingHeuristic || product.matcher !== 'heuristic')) fromCache.set(it.index, product);
  }
  const misses = forMatching.filter((it) => !fromCache.has(it.index));

  // 1. Identificação só do que não estava no cache
  const byIndex = new Map<number, NormalizedItem>();
  if (misses.length) for (const n of await deps.matcher.normalize(misses)) byIndex.set(n.index, n);
  for (const [index, product] of fromCache) byIndex.set(index, { ...product.normalized, index });

  const eligible = new Set(
    forMatching.filter((it) => byIndex.get(it.index)?.onlineEligible && !isSoldByWeight(it)).map((it) => it.index),
  );
  const isEligible = (it: ItemForMatching) => eligible.has(it.index);
  const queriesOf = (n: NormalizedItem): Query[] => {
    const list: Query[] = [{ kind: 'exact', q: n.exactQuery }];
    if (deps.searchSimilars !== false && n.similarQuery) list.push({ kind: 'similar', q: n.similarQuery });
    return list.filter(({ q }) => !!q);
  };
  const toSearch = misses.filter(isEligible);

  // 2. Buscas (sem repetir a mesma consulta). Se o limite da SerpApi acabar, para de buscar.
  const queries = new Map<string, Query>();
  for (const it of toSearch) for (const query of queriesOf(byIndex.get(it.index)!)) queries.set(queryKey(query), query);
  const resultsByQuery = new Map<string, RawOffer[]>();
  let searchLimitReached = false;
  await mapWithConcurrency([...queries], SEARCH_CONCURRENCY, async ([key, { kind, q }]) => {
    if (searchLimitReached) return;
    try {
      resultsByQuery.set(key, await deps.search(q, kind));
    } catch (err) {
      if (err instanceof SearchLimitError) searchLimitReached = true;
      console.error(`search failed for "${q}"`, err);
    }
  });
  const searchedOk = (it: ItemForMatching) =>
    queriesOf(byIndex.get(it.index)!).every((q) => resultsByQuery.has(queryKey(q)));
  const searched = toSearch.filter(searchedOk);
  const pending = new Set(toSearch.filter((it) => !searchedOk(it)).map((it) => it.index));

  // 3. Candidatas por item
  const candidatesByItem = new Map<number, Array<RawOffer & { id: string }>>();
  for (const it of searched) {
    const seen = new Set<string>();
    const list: Array<RawOffer & { id: string }> = [];
    for (const query of queriesOf(byIndex.get(it.index)!)) {
      for (const offer of firstPerEngine(resultsByQuery.get(queryKey(query)) ?? [], RESULTS_PER_ENGINE)) {
        if (seen.has(offer.url) || list.length >= MAX_CANDIDATES) continue;
        seen.add(offer.url);
        list.push({ ...offer, id: `${it.index}:${list.length}` });
      }
    }
    if (list.length) candidatesByItem.set(it.index, list);
  }

  // 4. Classificação
  const batches = searched
    .filter((it) => candidatesByItem.has(it.index))
    .map((it) => ({
      item: { ...it, ...byIndex.get(it.index)! },
      offers: candidatesByItem.get(it.index)!.map(
        (o): CandidateOffer => ({ id: o.id, store: o.store, title: o.title, price: o.price }),
      ),
    }));
  const verdicts = batches.length ? await deps.matcher.classify(batches) : [];
  const verdictById = new Map(verdicts.map((v) => [v.offerId, v]));

  // 5. Produto de cada item: do cache ou recém-buscado. O que foi buscado agora vai para o cache.
  const now = new Date().toISOString();
  const products = new Map<number, { offers: CachedOffer[]; fetchedAt: string }>();
  const toCache = new Map<string, { key: string } & Omit<CachedProduct, 'fetchedAt'>>();
  for (const it of forMatching) {
    const hit = fromCache.get(it.index);
    if (hit) {
      products.set(it.index, { offers: hit.offers, fetchedAt: hit.fetchedAt });
      continue;
    }
    const n = byIndex.get(it.index);
    if (!n || pending.has(it.index)) continue;
    const { index: _index, ...normalized } = n;
    const key = keyOf.get(it.index)!;

    if (!isEligible(it)) {
      // Hortifrúti, padaria etc.: guarda a identificação para não perguntar de novo.
      // Item a peso não entra: outra compra do mesmo produto pode ser por unidade.
      if (!n.onlineEligible) toCache.set(key, { key, normalized, offers: [], matcher: cacheMatcher(deps.matcher, n, []) });
      continue;
    }

    const itemVerdicts: OfferVerdict[] = [];
    const offers: CachedOffer[] = [];
    for (const candidate of candidatesByItem.get(it.index) ?? []) {
      const verdict = verdictById.get(candidate.id);
      if (!verdict) continue;
      itemVerdicts.push(verdict);
      if (verdict.match === 'unrelated') continue;
      const { id: _id, ...offer } = candidate;
      offers.push({ ...offer, match: verdict.match, unitsEquivalent: verdict.unitsEquivalent });
    }
    products.set(it.index, { offers, fetchedAt: now });
    toCache.set(key, { key, normalized, offers, matcher: cacheMatcher(deps.matcher, n, itemVerdicts) });
  }

  // 6. Ofertas aceitas, com o preço pago nesta nota
  const newOffers: NewOffer[] = [];
  for (const it of forMatching) {
    const product = products.get(it.index);
    if (!product || !isEligible(it)) continue;
    const dbItem = dbItemOf.get(it.index)!;
    const accepted = product.offers
      .map((o) => toOffer(dbItem, o, product.fetchedAt))
      .filter((o): o is NewOffer => o !== null)
      .sort((a, b) => a.unit_cost - b.unit_cost);
    newOffers.push(
      ...accepted.filter((o) => o.match === 'exact').slice(0, MAX_OFFERS_PER_KIND),
      ...accepted.filter((o) => o.match === 'similar').slice(0, MAX_OFFERS_PER_KIND),
    );
  }
  const saved = await deps.repo.replaceOffers(receiptId, newOffers);

  // 7. Resultado por item
  const results: ItemResult[] = items.map((dbItem) => {
    const n = byIndex.get(dbItem.position);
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

  if (deps.productCache && toCache.size) {
    try {
      await deps.productCache.setMany([...toCache.values()]);
    } catch (err) {
      console.error('product cache save failed', err);
    }
  }

  return {
    summary: summarize(results),
    pendingCount: pending.size,
    comparedCount: eligible.size - pending.size,
    fromCacheCount: [...fromCache.keys()].filter((index) => eligible.has(index)).length,
    searchCount: queries.size,
    searchLimitReached,
    // Do cache só vem resultado do Claude (o das regras é ignorado com ele ligado), então basta olhar o que foi feito agora.
    simplifiedCount: usingHeuristic
      ? 0
      : [...toCache.values()].filter((e) => e.normalized.onlineEligible && e.matcher === 'heuristic').length,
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

/** Resultado em que o Claude falhou e as regras simples assumiram fica marcado como 'heuristic'. */
function cacheMatcher(matcher: Matcher, n: NormalizedItem, verdicts: OfferVerdict[]): string {
  return n.byHeuristic || verdicts.some((v) => v.byHeuristic) ? 'heuristic' : matcher.name;
}

function toOffer(item: DbItem, offer: CachedOffer, fetchedAt: string): NewOffer | null {
  const units = offer.unitsEquivalent;
  if (!Number.isFinite(units) || units <= 0 || units > MAX_UNITS_EQUIVALENT) return null;
  const unitCost = (offer.price + (offer.shipping ?? 0)) / units;
  if (unitCost < Number(item.unit_price) * MIN_PRICE_RATIO) return null;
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
    units_equivalent: round4(units),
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
