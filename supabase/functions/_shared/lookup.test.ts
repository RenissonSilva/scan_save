import { describe, expect, it } from 'vitest';
import { compareReceipt, type CompareRepo, type DbItem } from './compare.ts';
import { AppError } from './errors.ts';
import { gtinVariants, isStoreInternalGtin } from './gtin.ts';
import { type LookupDeps, lookupProduct } from './lookup.ts';
import type { Matcher } from './matching.ts';
import { type QueryKind, type RawOffer, SearchLimitError } from './prices.ts';
import type { CachedProduct, ProductCache } from './product-cache.ts';

const GTIN = '7891000100103';

const offer = (title: string, price: number, extra: Partial<RawOffer> = {}): RawOffer => ({
  store: 'amazon',
  title,
  url: `https://loja/${encodeURIComponent(title)}`,
  thumbnail: null,
  price,
  shipping: 0,
  delivery: 'Frete grátis',
  source: 'google_shopping',
  ...extra,
});

/** Matcher previsível: buscas derivadas da descrição; veredito embutido no título ("[exact x2] ..."). */
function fakeMatcher(name = 'fake') {
  const normalized: string[] = [];
  const matcher: Matcher = {
    name,
    normalize: (list) => {
      normalized.push(...list.map((it) => it.description));
      return Promise.resolve(list.map((it) => ({
        index: it.index,
        productName: `Produto: ${it.description}`,
        brand: null,
        genericName: 'Café',
        sizeLabel: '500 g',
        onlineEligible: !/BANANA/i.test(it.description),
        exactQuery: `exato ${it.description}`,
        similarQuery: `similar ${it.description}`,
      })));
    },
    classify: (batches) =>
      Promise.resolve(batches.flatMap((b) =>
        b.offers.map((o) => {
          const m = /^\[(exact|similar|unrelated)(?: x([\d.]+))?\]/.exec(o.title);
          return { offerId: o.id, match: (m?.[1] ?? 'unrelated') as 'exact', unitsEquivalent: Number(m?.[2] ?? 1) };
        })
      )),
  };
  return { matcher, normalized };
}

function memoryCache() {
  const store = new Map<string, CachedProduct>();
  const cache: ProductCache & { store: typeof store } = {
    store,
    getMany: (keys) =>
      Promise.resolve(new Map(keys.filter((k) => store.has(k)).map((k) => [k, store.get(k)!] as const))),
    setMany: (entries) => {
      for (const { key, ...rest } of entries) store.set(key, { ...rest, fetchedAt: new Date().toISOString() });
      return Promise.resolve();
    },
  };
  return cache;
}

function fakeSearch(results: Record<string, RawOffer[]>) {
  const calls: string[] = [];
  const search = (q: string, kind: QueryKind = 'exact') => {
    calls.push(`${kind}:${q}`);
    return Promise.resolve(results[q] ?? []);
  };
  return { search, calls };
}

function deps(overrides: Partial<LookupDeps> & { description?: string | null } = {}): LookupDeps {
  const { description = null, ...rest } = overrides;
  return {
    matcher: fakeMatcher().matcher,
    search: fakeSearch({}).search,
    productCache: memoryCache(),
    catalog: { findDescription: () => Promise.resolve(description) },
    ...rest,
  };
}

describe('lookupProduct', () => {
  it('produto já pesquisado por outra nota vem da busca interna, sem API nem Claude', async () => {
    const cache = memoryCache();
    const item: DbItem = {
      id: 'i1', position: 1, description: 'CAFE PILAO TRAD 500G', gtin: GTIN,
      quantity: 1, unit: 'UN', unit_price: 24.9, total_price: 24.9,
    };
    const repo: CompareRepo = {
      loadItems: () => Promise.resolve([item]),
      replaceOffers: (_id, offers) => Promise.resolve(offers.map((o, i) => ({ ...o, id: `o${i}` }))),
      saveItemResults: () => Promise.resolve(),
    };
    const receiptSearch = fakeSearch({
      'exato CAFE PILAO TRAD 500G': [offer('[exact] Café Pilão 500g', 19.49), offer('[exact x3] Kit 3 Café Pilão', 54)],
      'similar CAFE PILAO TRAD 500G': [offer('[similar x2] Café 3 Corações 1kg', 33.8, { store: 'shopee' })],
    });
    await compareReceipt('r1', { repo, matcher: fakeMatcher().matcher, search: receiptSearch.search, productCache: cache });

    const scan = fakeMatcher();
    const scanSearch = fakeSearch({});
    // Código lido com zero à esquerda (UPC-A/GTIN-14) é o mesmo produto.
    const result = await lookupProduct(`0${GTIN}`, deps({ matcher: scan.matcher, search: scanSearch.search, productCache: cache }));

    expect(scanSearch.calls).toEqual([]);
    expect(scan.normalized).toEqual([]);
    expect(result).toMatchObject({ gtin: GTIN, status: 'compared', source: 'cache', simplified: false });
    expect(result.product?.name).toBe('Produto: CAFE PILAO TRAD 500G');
    expect(result.offers.map((o) => [o.match, o.store, o.unit_cost])).toEqual([
      ['exact', 'amazon', 18],
      ['exact', 'amazon', 19.49],
      ['similar', 'shopee', 16.9],
    ]);
  });

  it('sem cache, identifica pelo cupom de outra nota e busca pelo nome, sem buscar o código', async () => {
    const cache = memoryCache();
    const { search, calls } = fakeSearch({
      'exato CAFE PILAO TRAD 500G': [offer('[exact] Café Pilão 500g', 19.49)],
    });
    const result = await lookupProduct(GTIN, deps({ search, productCache: cache, description: 'CAFE PILAO TRAD 500G' }));

    expect(calls.sort()).toEqual(['exact:exato CAFE PILAO TRAD 500G', 'similar:similar CAFE PILAO TRAD 500G']);
    expect(result).toMatchObject({ status: 'compared', source: 'search' });
    expect(cache.store.has(`gtin:${GTIN}`)).toBe(true);

    // Próximo escaneamento do mesmo produto: busca interna.
    const again = fakeSearch({});
    expect(await lookupProduct(GTIN, deps({ search: again.search, productCache: cache }))).toMatchObject({ source: 'cache' });
    expect(again.calls).toEqual([]);
  });

  it('código que ninguém comprou: busca o código, identifica pelo anúncio (não kit) e soma as ofertas achadas', async () => {
    const { matcher, normalized } = fakeMatcher();
    const { search, calls } = fakeSearch({
      [GTIN]: [
        offer('[exact x2] Kit 20 Cápsulas Café Pilão', 40),
        offer('[exact x3] Kit 3 Café Pilão 500g', 54),
        offer('[exact] Café Pilão Tradicional 500g', 18.5),
      ],
      'exato [exact] Café Pilão Tradicional 500g': [offer('[exact] Café Pilão 500g outra loja', 21)],
    });
    const result = await lookupProduct(GTIN, deps({ matcher, search }));

    expect(calls[0]).toBe(`exact:${GTIN}`);
    expect(normalized).toEqual(['[exact] Café Pilão Tradicional 500g']);
    expect(result.status).toBe('compared');
    expect(result.offers.map((o) => o.unit_cost)).toEqual([18, 18.5, 20, 21]);
  });

  it('código sem anúncio na Amazon nem na Shopee: not_found, sem Claude e sem cache', async () => {
    const cache = memoryCache();
    const { matcher, normalized } = fakeMatcher();
    const result = await lookupProduct(GTIN, deps({ matcher, productCache: cache }));
    expect(result).toEqual({ gtin: GTIN, status: 'not_found', source: 'search', product: null, offers: [], simplified: false });
    expect(normalized).toEqual([]);
    expect(cache.store.size).toBe(0);
  });

  it('produto identificado sem oferta comparável: no_offers', async () => {
    const { search } = fakeSearch({ 'exato CAFE X': [offer('[unrelated] Cafeteira', 90)] });
    const result = await lookupProduct(GTIN, deps({ search, description: 'CAFE X' }));
    expect(result).toMatchObject({ status: 'no_offers', offers: [] });
  });

  it('produto que não se compra online: not_eligible, sem busca de preço', async () => {
    const { search, calls } = fakeSearch({});
    const result = await lookupProduct(GTIN, deps({ search, description: 'BANANA PRATA' }));
    expect(result).toMatchObject({ status: 'not_eligible', offers: [] });
    expect(calls).toEqual([]);
  });

  it('limite da SerpApi ou falha na busca vira erro com mensagem para o usuário', async () => {
    const limit = () => Promise.reject(new SearchLimitError('SerpApi 429'));
    await expect(lookupProduct(GTIN, deps({ search: limit }))).rejects.toMatchObject({ code: 'search_limit', status: 503 });
    await expect(lookupProduct(GTIN, deps({ search: limit, description: 'CAFE X' }))).rejects.toMatchObject({
      code: 'search_limit',
    });

    const failing = () => Promise.reject(new Error('timeout'));
    await expect(lookupProduct(GTIN, deps({ search: failing }))).rejects.toBeInstanceOf(AppError);
    await expect(lookupProduct(GTIN, deps({ search: failing }))).rejects.toMatchObject({ code: 'search_failed' });
  });

  it('sem SerpApi configurada, só a busca interna responde', async () => {
    await expect(lookupProduct(GTIN, deps({ search: null }))).rejects.toMatchObject({ code: 'search_disabled' });

    const cache = memoryCache();
    await lookupProduct(GTIN, deps({ productCache: cache, description: 'CAFE X' }));
    expect(await lookupProduct(GTIN, deps({ search: null, productCache: cache }))).toMatchObject({ source: 'cache' });
  });

  it('resultado das regras simples no cache não vale quando o Claude está ligado', async () => {
    const cache = memoryCache();
    await cache.setMany([{
      key: `gtin:${GTIN}`,
      normalized: {
        productName: 'café',
        brand: null,
        genericName: null,
        sizeLabel: null,
        onlineEligible: true,
        exactQuery: 'café',
        similarQuery: null,
      },
      offers: [],
      matcher: 'heuristic',
    }]);
    const { search, calls } = fakeSearch({});
    const claude = fakeMatcher('claude:claude-haiku-5-5');
    const result = await lookupProduct(GTIN, deps({ matcher: claude.matcher, search, productCache: cache, description: 'CAFE X' }));
    expect(result.source).toBe('search');
    expect(calls.length).toBeGreaterThan(0);
    expect(cache.store.get(`gtin:${GTIN}`)!.matcher).toBe('claude:claude-haiku-5-5');
  });
});

describe('gtin', () => {
  it('variantes com e sem zeros à esquerda', () => {
    expect(gtinVariants('0007891000100103')).toEqual(['7891000100103', '07891000100103']);
    expect(gtinVariants('012345678905')).toEqual(['12345678905', '012345678905', '0012345678905', '00012345678905']);
    expect(gtinVariants('96385074')).toEqual(['96385074', '000096385074', '0000096385074', '00000096385074']);
  });

  it('código de balança começa com 2', () => {
    expect(isStoreInternalGtin('2000123000005')).toBe(true);
    expect(isStoreInternalGtin(GTIN)).toBe(false);
  });
});
