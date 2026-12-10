/**
 * Busca de preços online via SerpApi.
 *
 * - google_shopping (gl=br): traz ofertas de várias lojas; ficamos só com Amazon e Shopee.
 * - amazon (amazon.com.br): busca direta na Amazon Brasil.
 *
 * Cada busca bem-sucedida custa 1 crédito da SerpApi (mesmo sem resultados); o cache
 * evita repetir a mesma consulta dentro de `cacheHours`. No plano grátis o limite é
 * 250 buscas por mês e 50 por hora: ao estourar, a SerpApi responde 429.
 */
import { parseBrNumber } from './money.ts';

export type Store = 'amazon' | 'shopee';
export type Engine = 'google_shopping' | 'amazon';

export interface RawOffer {
  store: Store;
  title: string;
  url: string;
  thumbnail: string | null;
  price: number;
  /** null = a busca não informou o frete */
  shipping: number | null;
  delivery: string | null;
  source: Engine;
}

export interface SearchCache {
  get(key: string, maxAgeHours: number): Promise<unknown | null>;
  set(key: string, engine: Engine, query: string, results: unknown): Promise<void>;
}

/** exact = busca do mesmo produto · similar = busca de outras marcas */
export type QueryKind = 'exact' | 'similar';

export type SearchFn = (query: string, kind?: QueryKind) => Promise<RawOffer[]>;

/** Limite de buscas da SerpApi atingido (do mês ou da hora). Não adianta continuar buscando agora. */
export class SearchLimitError extends Error {
  override name = 'SearchLimitError';
}

const LIMIT_MESSAGE = /run out of searches|searches? (per|an) hour|throughput|rate limit|too many requests/i;

const SERPAPI_URL = 'https://serpapi.com/search.json';

export function storeFromSource(source: string | null | undefined): Store | null {
  if (!source) return null;
  if (/amazon/i.test(source)) return 'amazon';
  if (/shopee/i.test(source)) return 'shopee';
  return null;
}

/** "Frete grátis" → 0 · "R$ 12,90 de frete" → 12.9 · sem informação → null */
export function parseShipping(delivery: string | null | undefined): number | null {
  if (!delivery) return null;
  if (/gr[aá]tis|free/i.test(delivery)) return 0;
  const m = /R\$\s*([\d.]+,\d{2}|\d+)/.exec(delivery);
  return m ? parseBrNumber(m[1]) : null;
}

type Json = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function mapGoogleShopping(json: unknown): RawOffer[] {
  const results = (json as Json)?.shopping_results;
  if (!Array.isArray(results)) return [];
  const offers: RawOffer[] = [];
  for (const r of results as Json[]) {
    const store = storeFromSource(str(r.source));
    const title = str(r.title);
    const url = str(r.product_link) ?? str(r.link);
    const price = num(r.extracted_price) ?? parseBrNumber(str(r.price));
    if (!store || !title || !url || price == null || price <= 0) continue;
    const delivery = str(r.delivery);
    offers.push({
      store,
      title,
      url,
      thumbnail: str(r.thumbnail),
      price,
      shipping: parseShipping(delivery),
      delivery,
      source: 'google_shopping',
    });
  }
  return offers;
}

export function mapAmazon(json: unknown): RawOffer[] {
  const results = (json as Json)?.organic_results;
  if (!Array.isArray(results)) return [];
  const offers: RawOffer[] = [];
  for (const r of results as Json[]) {
    if (r.sponsored === true) continue;
    const title = str(r.title);
    const url = str(r.link_clean) ?? str(r.link);
    const price = num(r.extracted_price) ?? parseBrNumber(str(r.price));
    if (!title || !url || price == null || price <= 0) continue;
    const delivery = Array.isArray(r.delivery)
      ? (r.delivery as unknown[]).filter((d): d is string => typeof d === 'string').join(' · ') || null
      : str(r.delivery);
    offers.push({
      store: 'amazon',
      title,
      url,
      thumbnail: str(r.thumbnail),
      price,
      shipping: parseShipping(delivery),
      delivery,
      source: 'amazon',
    });
  }
  return offers;
}

export interface SerpApiOptions {
  apiKey: string;
  engines: Engine[];
  cache?: SearchCache;
  cacheHours?: number;
  fetchImpl?: typeof fetch;
}

export function createSerpApiSearch(opts: SerpApiOptions): SearchFn {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const cacheHours = opts.cacheHours ?? 24;

  async function runEngine(engine: Engine, query: string): Promise<RawOffer[]> {
    const key = `${engine}:${query.toLowerCase().replace(/\s+/g, ' ').trim()}`;
    let json = opts.cache ? await opts.cache.get(key, cacheHours) : null;

    if (json == null) {
      const params = new URLSearchParams({ api_key: opts.apiKey, engine });
      if (engine === 'google_shopping') {
        params.set('q', query);
        params.set('gl', 'br');
        params.set('hl', 'pt-br');
        params.set('google_domain', 'google.com.br');
      } else {
        params.set('k', query);
        params.set('amazon_domain', 'amazon.com.br');
      }
      const res = await fetchImpl(`${SERPAPI_URL}?${params}`, { signal: AbortSignal.timeout(30_000) });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        const message = `SerpApi ${engine} respondeu ${res.status}: ${body.slice(0, 200)}`;
        throw res.status === 429 || LIMIT_MESSAGE.test(body) ? new SearchLimitError(message) : new Error(message);
      }
      json = await res.json();
      const apiError = str((json as Json)?.error);
      // "Google hasn't returned any results" não é falha: só não há ofertas.
      if (apiError && !/returned any results/i.test(apiError)) {
        const message = `SerpApi ${engine}: ${apiError}`;
        throw LIMIT_MESSAGE.test(apiError) ? new SearchLimitError(message) : new Error(message);
      }
      await opts.cache?.set(key, engine, query, json);
    }

    return engine === 'google_shopping' ? mapGoogleShopping(json) : mapAmazon(json);
  }

  // A busca direta na Amazon só vale a busca extra para o mesmo produto: para similares,
  // o Google Shopping basta (a não ser que seja o único motor ligado).
  const similarEngines = opts.engines.filter((e) => e !== 'amazon');
  const enginesFor = (kind: QueryKind) =>
    kind === 'similar' && similarEngines.length ? similarEngines : opts.engines;

  return async (query: string, kind: QueryKind = 'exact') => {
    const settled = await Promise.allSettled(enginesFor(kind).map((engine) => runEngine(engine, query)));
    const fulfilled = settled.filter((s): s is PromiseFulfilledResult<RawOffer[]> => s.status === 'fulfilled');
    if (fulfilled.length === 0) {
      const reasons = settled.map((s) => (s as PromiseRejectedResult).reason);
      throw reasons.find((r) => r instanceof SearchLimitError) ?? reasons[0];
    }
    return fulfilled.flatMap((s) => s.value);
  };
}
