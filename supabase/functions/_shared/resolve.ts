/**
 * Do item ao produto com ofertas classificadas, com o cache por produto primeiro.
 *
 * cache por produto → normalize (só o que faltou) → busca (mesmo produto + similares)
 * → classify → grava no cache.
 *
 * Usado pela comparação de notas (compare.ts) e pelo produto escaneado na prateleira
 * (lookup.ts): os dois gravam e leem o mesmo cache.
 */
import { mapWithConcurrency } from './concurrency.ts';
import type { CandidateOffer, ItemForMatching, Matcher, NormalizedItem, OfferVerdict } from './matching.ts';
import { isSoldByWeight } from './matching.ts';
import { type QueryKind, type RawOffer, type SearchFn, SearchLimitError } from './prices.ts';
import { type CachedOffer, type CachedProduct, type ProductCache, productKey } from './product-cache.ts';

const SEARCH_CONCURRENCY = 4;
/** Por motor: com Google Shopping + Amazon, a Amazon direta não fica atrás das 10 do Google. */
const RESULTS_PER_ENGINE = 10;
const MAX_CANDIDATES = 30;
/** Ofertas que já vieram de outra busca (ex.: pelo código de barras) entram além do limite, até esse tanto. */
const MAX_EXTRA_CANDIDATES = 6;
const MAX_UNITS_EQUIVALENT = 48;
const MAX_OFFERS_PER_KIND = 5;

export interface ResolveDeps {
  matcher: Matcher;
  search: SearchFn;
  productCache?: ProductCache;
  /** false = só busca o mesmo produto (1 busca por item em vez de 2). Padrão: true. */
  searchSimilars?: boolean;
}

export interface ResolveOptions {
  /** Entradas do cache já lidas por quem chamou, para não ler de novo. */
  cached?: Map<string, CachedProduct>;
  /** Ofertas já buscadas para um item (por índice), que entram primeiro entre as candidatas. */
  extraOffers?: Map<number, RawOffer[]>;
}

export interface ResolvedProduct {
  offers: CachedOffer[];
  /** Quando os preços foram consultados (pode ser de uma busca anterior, via cache). */
  fetchedAt: string;
}

export interface Resolution {
  /** Identificação de cada item, do cache ou do matcher. */
  normalized: Map<number, NormalizedItem>;
  /** Itens comparáveis online. */
  eligible: Set<number>;
  /** Itens elegíveis sem comparação: a busca falhou ou o limite da SerpApi acabou. */
  pending: Set<number>;
  /** Ofertas classificadas dos itens resolvidos (do cache ou buscados agora). */
  products: Map<number, ResolvedProduct>;
  /** Itens que vieram do cache, sem busca nem Claude. */
  fromCache: Set<number>;
  /** Buscas pedidas à SerpApi (as que estavam no cache de buscas não custam). */
  searchCount: number;
  /** O limite de buscas da SerpApi acabou no meio do caminho. */
  searchLimitReached: boolean;
  /** Produtos que caíram nas regras simples porque o Claude falhou (0 quando o app roda só com as regras). */
  simplifiedCount: number;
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

/** Resultado das regras simples não vale quando o Claude está ligado. */
export function usableFromCache(product: CachedProduct, matcher: Matcher): boolean {
  return matcher.name === 'heuristic' || product.matcher !== 'heuristic';
}

/** (preço + frete) / unidades equivalentes; null quando a equivalência não faz sentido. */
export function unitCostOf(offer: Pick<CachedOffer, 'price' | 'shipping' | 'unitsEquivalent'>): number | null {
  const units = offer.unitsEquivalent;
  if (!Number.isFinite(units) || units <= 0 || units > MAX_UNITS_EQUIVALENT) return null;
  return (offer.price + (offer.shipping ?? 0)) / units;
}

/** As mais baratas de cada tipo (mesmo produto e similares), de uma lista já ordenada por custo. */
export function cheapestPerKind<T extends { match: 'exact' | 'similar' }>(sorted: T[]): T[] {
  return [
    ...sorted.filter((o) => o.match === 'exact').slice(0, MAX_OFFERS_PER_KIND),
    ...sorted.filter((o) => o.match === 'similar').slice(0, MAX_OFFERS_PER_KIND),
  ];
}

export async function resolveProducts(
  items: ItemForMatching[],
  deps: ResolveDeps,
  opts: ResolveOptions = {},
): Promise<Resolution> {
  const keyOf = new Map(items.map((it) => [it.index, productKey(it)]));
  const usingHeuristic = deps.matcher.name === 'heuristic';

  // 0. Produtos já conhecidos
  const cached = opts.cached ??
    (deps.productCache && items.length
      ? await deps.productCache.getMany([...new Set(keyOf.values())])
      : new Map<string, CachedProduct>());
  const fromCache = new Map<number, CachedProduct>();
  for (const it of items) {
    const product = cached.get(keyOf.get(it.index)!);
    if (product && usableFromCache(product, deps.matcher)) fromCache.set(it.index, product);
  }
  const misses = items.filter((it) => !fromCache.has(it.index));

  // 1. Identificação só do que não estava no cache
  const normalized = new Map<number, NormalizedItem>();
  if (misses.length) for (const n of await deps.matcher.normalize(misses)) normalized.set(n.index, n);
  for (const [index, product] of fromCache) normalized.set(index, { ...product.normalized, index });

  const eligible = new Set(
    items.filter((it) => normalized.get(it.index)?.onlineEligible && !isSoldByWeight(it)).map((it) => it.index),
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
  for (const it of toSearch) for (const query of queriesOf(normalized.get(it.index)!)) queries.set(queryKey(query), query);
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
    queriesOf(normalized.get(it.index)!).every((q) => resultsByQuery.has(queryKey(q)));
  const searched = toSearch.filter(searchedOk);
  const pending = new Set(toSearch.filter((it) => !searchedOk(it)).map((it) => it.index));

  // 3. Candidatas por item
  const candidatesByItem = new Map<number, Array<RawOffer & { id: string }>>();
  for (const it of searched) {
    const extra = firstPerEngine(opts.extraOffers?.get(it.index) ?? [], RESULTS_PER_ENGINE).slice(0, MAX_EXTRA_CANDIDATES);
    const groups = [
      extra,
      ...queriesOf(normalized.get(it.index)!).map((query) =>
        firstPerEngine(resultsByQuery.get(queryKey(query)) ?? [], RESULTS_PER_ENGINE)
      ),
    ];
    const limit = MAX_CANDIDATES + extra.length;
    const seen = new Set<string>();
    const list: Array<RawOffer & { id: string }> = [];
    for (const group of groups) {
      for (const offer of group) {
        if (seen.has(offer.url) || list.length >= limit) continue;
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
      item: { ...it, ...normalized.get(it.index)! },
      offers: candidatesByItem.get(it.index)!.map(
        (o): CandidateOffer => ({ id: o.id, store: o.store, title: o.title, price: o.price }),
      ),
    }));
  const verdicts = batches.length ? await deps.matcher.classify(batches) : [];
  const verdictById = new Map(verdicts.map((v) => [v.offerId, v]));

  // 5. Produto de cada item: do cache ou recém-buscado. O que foi buscado agora vai para o cache.
  const now = new Date().toISOString();
  const products = new Map<number, ResolvedProduct>();
  const toCache = new Map<string, { key: string } & Omit<CachedProduct, 'fetchedAt'>>();
  for (const it of items) {
    const hit = fromCache.get(it.index);
    if (hit) {
      products.set(it.index, { offers: hit.offers, fetchedAt: hit.fetchedAt });
      continue;
    }
    const n = normalized.get(it.index);
    if (!n || pending.has(it.index)) continue;
    const { index: _index, ...identity } = n;
    const key = keyOf.get(it.index)!;

    if (!isEligible(it)) {
      // Hortifrúti, padaria etc.: guarda a identificação para não perguntar de novo.
      // Item a peso não entra: outra compra do mesmo produto pode ser por unidade.
      if (!n.onlineEligible) {
        toCache.set(key, { key, normalized: identity, offers: [], matcher: cacheMatcher(deps.matcher, n, []) });
      }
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
    toCache.set(key, { key, normalized: identity, offers, matcher: cacheMatcher(deps.matcher, n, itemVerdicts) });
  }

  if (deps.productCache && toCache.size) {
    try {
      await deps.productCache.setMany([...toCache.values()]);
    } catch (err) {
      console.error('product cache save failed', err);
    }
  }

  return {
    normalized,
    eligible,
    pending,
    products,
    fromCache: new Set(fromCache.keys()),
    searchCount: queries.size,
    searchLimitReached,
    // Do cache só vem resultado do Claude (o das regras é ignorado com ele ligado), então basta olhar o que foi feito agora.
    simplifiedCount: usingHeuristic
      ? 0
      : [...toCache.values()].filter((e) => e.normalized.onlineEligible && e.matcher === 'heuristic').length,
  };
}

/** Resultado em que o Claude falhou e as regras simples assumiram fica marcado como 'heuristic'. */
function cacheMatcher(matcher: Matcher, n: NormalizedItem, verdicts: OfferVerdict[]): string {
  return n.byHeuristic || verdicts.some((v) => v.byHeuristic) ? 'heuristic' : matcher.name;
}
