import { describe, expect, it } from 'vitest';
import {
  compareReceipt,
  type CompareRepo,
  type DbItem,
  type ItemResult,
  pickBest,
  type SavedOffer,
  statusDetail,
} from './compare.ts';
import type { Matcher } from './matching.ts';
import { type RawOffer, SearchLimitError } from './prices.ts';
import { type CachedProduct, type ProductCache, productKey } from './product-cache.ts';

const items: DbItem[] = [
  { id: 'i1', position: 1, description: 'CAFE PILAO TRAD 500G', gtin: null, quantity: 2, unit: 'UN', unit_price: 24.9, total_price: 49.8 },
  { id: 'i2', position: 2, description: 'BANANA PRATA KG', gtin: null, quantity: 1.24, unit: 'KG', unit_price: 6.44, total_price: 7.99 },
  { id: 'i3', position: 3, description: 'ARROZ TIO JOAO 5KG', gtin: null, quantity: 1, unit: 'UN', unit_price: 27.9, total_price: 27.9 },
];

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

/** Matcher previsível: o veredito vem embutido no título ("[exact x2] ..."). */
const fakeMatcher: Matcher = {
  name: 'fake',
  normalize: (list) =>
    Promise.resolve(list.map((it) => ({
      index: it.index,
      productName: it.description.toLowerCase(),
      brand: null,
      genericName: null,
      sizeLabel: null,
      onlineEligible: !it.description.startsWith('BANANA'),
      exactQuery: `exato ${it.index}`,
      similarQuery: `similar ${it.index}`,
    }))),
  classify: (batches) =>
    Promise.resolve(batches.flatMap((b) =>
      b.offers.map((o) => {
        const m = /^\[(exact|similar|unrelated)(?: x([\d.]+))?\]/.exec(o.title)!;
        return { offerId: o.id, match: m[1] as 'exact', unitsEquivalent: Number(m[2] ?? 1) };
      })
    )),
};

const searchResults: Record<string, RawOffer[]> = {
  'exato 1': [
    offer('[exact] Café Pilão 500g', 19.49),
    offer('[exact x3] Kit 3 Café Pilão 500g', 54, { store: 'shopee', shipping: 6 }), // 20/un
    offer('[unrelated] Cafeteira', 90),
    offer('[exact] Café Pilão 500g suspeito', 3), // menos de 25% do preço pago: descartada
  ],
  'similar 1': [
    offer('[similar x2] Café 3 Corações 1kg', 33.8), // 16,90/un
    offer('[exact] Café Pilão 500g', 19.49), // repetida: entra uma vez só
  ],
  'exato 3': [offer('[exact] Arroz Tio João 5kg', 31.9)], // mais caro que no mercado
  'similar 3': [],
};

function fakeRepo() {
  let saved: SavedOffer[] = [];
  let results: ItemResult[] = [];
  const repo: CompareRepo = {
    loadItems: () => Promise.resolve(items),
    replaceOffers: (_id, offers) => {
      saved = offers.map((o, i) => ({ ...o, id: `o${i}` }));
      return Promise.resolve(saved);
    },
    saveItemResults: (r) => {
      results = r;
      return Promise.resolve();
    },
  };
  return { repo, saved: () => saved, results: () => results };
}

describe('compareReceipt', () => {
  it('calcula melhor oferta e economia por item e o resumo da nota', async () => {
    const searched: string[] = [];
    const db = fakeRepo();
    const { summary } = await compareReceipt('r1', {
      repo: db.repo,
      matcher: fakeMatcher,
      search: (q) => {
        searched.push(q);
        return Promise.resolve(searchResults[q] ?? []);
      },
    });

    // Banana (a peso) não gera busca paga
    expect(searched.sort()).toEqual(['exato 1', 'exato 3', 'similar 1', 'similar 3']);

    const cafeOffers = db.saved().filter((o) => o.item_id === 'i1');
    expect(cafeOffers.map((o) => [o.title, o.match, o.unit_cost])).toEqual([
      ['[exact] Café Pilão 500g', 'exact', 19.49],
      ['[exact x3] Kit 3 Café Pilão 500g', 'exact', 20],
      ['[similar x2] Café 3 Corações 1kg', 'similar', 16.9],
    ]);

    const byId = Object.fromEntries(db.results().map((r) => [r.id, r]));
    expect(byId.i1).toMatchObject({
      match_status: 'compared',
      savings_exact: 10.82, // (24,90 − 19,49) × 2
      savings_any: 16, // (24,90 − 16,90) × 2
    });
    expect(byId.i2).toMatchObject({ match_status: 'not_eligible', savings_exact: 0, best_any_offer_id: null });
    expect(byId.i3).toMatchObject({ match_status: 'compared', savings_exact: 0, savings_any: 0 });
    expect(byId.i3.best_exact_offer_id).not.toBeNull();

    expect(summary).toEqual({
      savings_exact: 10.82,
      savings_any: 16,
      cheaper_exact_count: 1,
      cheaper_any_count: 1,
    });
  });

  it('com Google Shopping e Amazon, a Amazon direta não fica atrás das 10 primeiras do Google', async () => {
    const db = fakeRepo();
    db.repo.loadItems = () => Promise.resolve([items[0]]);
    const kinds: string[] = [];
    const google = Array.from({ length: 12 }, (_, i) => offer(`[exact] Café Pilão 500g loja ${i}`, 22 + i));
    const amazon = offer('[exact] Café Pilão 500g Amazon', 18.9, { source: 'amazon' });
    await compareReceipt('r1', {
      repo: db.repo,
      matcher: fakeMatcher,
      search: (q, kind) => {
        kinds.push(`${kind}:${q}`);
        return Promise.resolve(q === 'exato 1' ? [...google, amazon] : []);
      },
    });

    expect(kinds.sort()).toEqual(['exact:exato 1', 'similar:similar 1']);
    expect(db.results()[0]).toMatchObject({ savings_exact: 12 }); // (24,90 − 18,90) × 2
  });

  it('conta os produtos que caíram nas regras simples porque o Claude falhou', async () => {
    const search = (q: string) => Promise.resolve(searchResults[q] ?? []);
    // Identificação falhou para todos; a classificação, só para as ofertas do arroz.
    const failing: Matcher = {
      name: 'claude:claude-haiku-5-5',
      normalize: async (list) => (await fakeMatcher.normalize(list)).map((n) => ({ ...n, byHeuristic: true })),
      classify: fakeMatcher.classify,
    };
    const result = await compareReceipt('r1', { repo: fakeRepo().repo, matcher: failing, search });
    expect(result.simplifiedCount).toBe(2); // café e arroz; a banana não é comparada online

    const classifyFails: Matcher = {
      name: 'claude:claude-haiku-5-5',
      normalize: fakeMatcher.normalize,
      classify: async (batches) =>
        (await fakeMatcher.classify(batches)).map((v) => (v.offerId.startsWith('3:') ? { ...v, byHeuristic: true } : v)),
    };
    expect((await compareReceipt('r2', { repo: fakeRepo().repo, matcher: classifyFails, search })).simplifiedCount).toBe(1);

    // Sem chave da Anthropic as regras simples são a escolha, não uma falha: sem aviso.
    const heuristic: Matcher = { ...failing, name: 'heuristic' };
    expect((await compareReceipt('r3', { repo: fakeRepo().repo, matcher: heuristic, search })).simplifiedCount).toBe(0);
  });

  it('quando todas as buscas falham, os itens ficam pendentes e nada vai para o cache', async () => {
    const db = fakeRepo();
    const cache = memoryCache();
    const result = await compareReceipt('r1', {
      repo: db.repo,
      matcher: fakeMatcher,
      search: () => Promise.reject(new Error('timeout')),
      productCache: cache,
    });
    expect(result).toMatchObject({ pendingCount: 2, comparedCount: 0, searchLimitReached: false });
    const byId = Object.fromEntries(db.results().map((r) => [r.id, r]));
    expect(byId.i1.match_status).toBe('pending');
    expect(byId.i3.match_status).toBe('pending');
    // Banana (não elegível) é guardada; café e arroz não.
    expect([...cache.store.keys()]).toEqual([productKey(items[1])]);
  });
});

/** Cache em memória com a mesma regra de prazo do banco. */
function memoryCache(now = () => Date.now(), maxAgeDays = 30) {
  const store = new Map<string, CachedProduct>();
  const cache: ProductCache & { store: typeof store } = {
    store,
    getMany: (keys) =>
      Promise.resolve(
        new Map(
          keys
            .map((k) => [k, store.get(k)] as const)
            .filter((e): e is [string, CachedProduct] =>
              !!e[1] && now() - new Date(e[1].fetchedAt).getTime() <= maxAgeDays * 86_400_000
            ),
        ),
      ),
    setMany: (entries) => {
      const fetchedAt = new Date(now()).toISOString();
      for (const { key, ...rest } of entries) store.set(key, { ...rest, fetchedAt });
      return Promise.resolve();
    },
  };
  return cache;
}

function countingMatcher(base: Matcher = fakeMatcher, name = base.name) {
  const calls = { normalize: 0, classify: 0 };
  const matcher: Matcher = {
    name,
    normalize: (list) => {
      calls.normalize += list.length;
      return base.normalize(list);
    },
    classify: (batches) => {
      calls.classify += batches.length;
      return base.classify(batches);
    },
  };
  return { matcher, calls };
}

describe('cache por produto', () => {
  const search = (log: string[]) => (q: string) => {
    log.push(q);
    return Promise.resolve(searchResults[q] ?? []);
  };

  it('outro usuário com o mesmo produto usa o preço guardado, sem busca nem Claude', async () => {
    const cache = memoryCache();
    const first = countingMatcher();
    const searchedByX: string[] = [];
    await compareReceipt('nota-do-x', { repo: fakeRepo().repo, matcher: first.matcher, search: search(searchedByX), productCache: cache });
    expect(searchedByX).toHaveLength(4);
    const fetchedAt = cache.store.get(productKey(items[0]))!.fetchedAt;

    // Usuário Y comprou o mesmo café, mais caro.
    const second = countingMatcher();
    const searchedByY: string[] = [];
    const dbY = fakeRepo();
    dbY.repo.loadItems = () =>
      Promise.resolve([{ ...items[0], id: 'y1', quantity: 1, unit_price: 26.9, total_price: 26.9 }]);
    const result = await compareReceipt('nota-do-y', { repo: dbY.repo, matcher: second.matcher, search: search(searchedByY), productCache: cache });

    expect(searchedByY).toEqual([]);
    expect(second.calls).toEqual({ normalize: 0, classify: 0 });
    expect(result).toMatchObject({ fromCacheCount: 1, searchCount: 0, pendingCount: 0 });
    // Economia recalculada com o preço que Y pagou; data da busca é a original.
    expect(dbY.results()[0]).toMatchObject({ match_status: 'compared', savings_exact: 7.41 }); // 26,90 − 19,49
    expect(new Set(dbY.saved().map((o) => o.fetched_at))).toEqual(new Set([fetchedAt]));
  });

  it('depois do prazo busca de novo', async () => {
    let now = Date.parse('2026-12-01T12:00:00Z');
    const cache = memoryCache(() => now, 30);
    await compareReceipt('r1', { repo: fakeRepo().repo, matcher: fakeMatcher, search: search([]), productCache: cache });

    now += 29 * 86_400_000;
    const within: string[] = [];
    await compareReceipt('r2', { repo: fakeRepo().repo, matcher: fakeMatcher, search: search(within), productCache: cache });
    expect(within).toEqual([]);

    now += 2 * 86_400_000;
    const after: string[] = [];
    await compareReceipt('r3', { repo: fakeRepo().repo, matcher: fakeMatcher, search: search(after), productCache: cache });
    expect(after).toHaveLength(4);
  });

  it('resultado das regras simples não vale quando o Claude está ligado', async () => {
    const cache = memoryCache();
    const heuristicLike: Matcher = {
      name: 'heuristic',
      normalize: async (list) => (await fakeMatcher.normalize(list)).map((n) => ({ ...n, byHeuristic: true })),
      classify: fakeMatcher.classify,
    };
    await compareReceipt('r1', { repo: fakeRepo().repo, matcher: heuristicLike, search: search([]), productCache: cache });

    const claude = countingMatcher(fakeMatcher, 'claude:claude-haiku-5-5');
    const searched: string[] = [];
    await compareReceipt('r2', { repo: fakeRepo().repo, matcher: claude.matcher, search: search(searched), productCache: cache });
    expect(searched).toHaveLength(4);
    expect(cache.store.get(productKey(items[0]))!.matcher).toBe('claude:claude-haiku-5-5');
  });

  it('para de buscar quando o limite da SerpApi acaba e deixa o resto pendente', async () => {
    const cache = memoryCache();
    const db = fakeRepo();
    let calls = 0;
    const result = await compareReceipt('r1', {
      repo: db.repo,
      matcher: fakeMatcher,
      search: (q) => {
        calls++;
        if (q === 'exato 1' || q === 'similar 1') return Promise.resolve(searchResults[q]);
        return Promise.reject(new SearchLimitError('SerpApi 429: Your account has run out of searches.'));
      },
      productCache: cache,
    });
    expect(result).toMatchObject({ pendingCount: 1, comparedCount: 1, searchLimitReached: true });
    expect(calls).toBeLessThanOrEqual(4);
    const byId = Object.fromEntries(db.results().map((r) => [r.id, r]));
    expect(byId.i1.match_status).toBe('compared');
    expect(byId.i3.match_status).toBe('pending');
    expect(cache.store.has(productKey(items[0]))).toBe(true);
    expect(cache.store.has(productKey(items[2]))).toBe(false);
  });

  it('com SEARCH_SIMILARS=false faz 1 busca por produto', async () => {
    const searched: string[] = [];
    await compareReceipt('r1', { repo: fakeRepo().repo, matcher: fakeMatcher, search: search(searched), searchSimilars: false });
    expect(searched.sort()).toEqual(['exato 1', 'exato 3']);
  });
});

describe('productKey', () => {
  it('usa o código de barras e ignora zeros à esquerda', () => {
    expect(productKey({ gtin: '07891172422256', description: 'X' })).toBe('gtin:7891172422256');
    expect(productKey({ gtin: '7891172422256', description: 'Y' })).toBe('gtin:7891172422256');
  });

  it('código interno da loja (começa com 2) e item sem código usam a descrição', () => {
    expect(productKey({ gtin: '2000123000005', description: 'Pão  francês kg' })).toBe('desc:PAO FRANCES KG');
    expect(productKey({ gtin: null, description: 'CAFÉ PILÃO TRAD. 500G' })).toBe('desc:CAFE PILAO TRAD 500G');
  });
});

describe('statusDetail', () => {
  const ok = { pendingCount: 0, searchLimitReached: false, simplifiedCount: 0 };

  it('sem pendência nem falha do Claude não há aviso', () => {
    expect(statusDetail(ok)).toBeNull();
  });

  it('avisa da comparação simplificada e junta com os pendentes', () => {
    expect(statusDetail({ ...ok, simplifiedCount: 1 })).toMatch(/^1 produto foi comparado de forma simplificada/);
    const both = statusDetail({ pendingCount: 2, searchLimitReached: true, simplifiedCount: 3 })!;
    expect(both).toMatch(/^2 itens ficaram sem comparação porque o limite de buscas/);
    expect(both).toContain('3 produtos foram comparados de forma simplificada');
  });
});

describe('pickBest', () => {
  it('sem ofertas não há economia', () => {
    expect(pickBest({ unit_price: 10, quantity: 1 }, [])).toEqual({
      best_exact_offer_id: null,
      best_any_offer_id: null,
      savings_exact: 0,
      savings_any: 0,
    });
  });
});
