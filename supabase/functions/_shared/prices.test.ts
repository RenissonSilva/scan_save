import { describe, expect, it, vi } from 'vitest';
import { createSerpApiSearch, mapAmazon, mapGoogleShopping, parseShipping, type SearchCache, SearchLimitError } from './prices.ts';

const googleJson = {
  shopping_results: [
    {
      title: 'Café Pilão Tradicional 500g',
      product_link: 'https://www.google.com/shopping/product/1',
      source: 'Amazon.com.br',
      price: 'R$ 19,49',
      extracted_price: 19.49,
      thumbnail: 'https://img/1.jpg',
      delivery: 'Frete grátis',
    },
    {
      title: 'Café Pilão 500g',
      product_link: 'https://www.google.com/shopping/product/2',
      source: 'Shopee',
      price: 'R$ 18,90',
      delivery: 'R$ 4,99 de frete',
    },
    {
      title: 'Café Pilão 500g',
      product_link: 'https://www.google.com/shopping/product/3',
      source: 'Mercado Livre',
      extracted_price: 17.5,
    },
    { title: 'Sem preço', product_link: 'https://x', source: 'Shopee' },
  ],
};

describe('parseShipping', () => {
  it('entende frete grátis, valor e ausência de informação', () => {
    expect(parseShipping('Frete grátis')).toBe(0);
    expect(parseShipping('FREE delivery')).toBe(0);
    expect(parseShipping('R$ 12,90 de frete')).toBe(12.9);
    expect(parseShipping('Entrega em 3 dias')).toBeNull();
    expect(parseShipping(null)).toBeNull();
  });
});

describe('mapGoogleShopping', () => {
  it('fica só com Amazon e Shopee e lê preço e frete', () => {
    expect(mapGoogleShopping(googleJson)).toEqual([
      {
        store: 'amazon',
        title: 'Café Pilão Tradicional 500g',
        url: 'https://www.google.com/shopping/product/1',
        thumbnail: 'https://img/1.jpg',
        price: 19.49,
        shipping: 0,
        delivery: 'Frete grátis',
        source: 'google_shopping',
      },
      {
        store: 'shopee',
        title: 'Café Pilão 500g',
        url: 'https://www.google.com/shopping/product/2',
        thumbnail: null,
        price: 18.9,
        shipping: 4.99,
        delivery: 'R$ 4,99 de frete',
        source: 'google_shopping',
      },
    ]);
  });

  it('tolera resposta sem resultados', () => {
    expect(mapGoogleShopping({})).toEqual([]);
    expect(mapGoogleShopping(null)).toEqual([]);
  });
});

describe('mapAmazon', () => {
  it('usa link_clean, ignora patrocinados e junta a entrega', () => {
    const offers = mapAmazon({
      organic_results: [
        { title: 'Patrocinado', link: 'https://a/1', extracted_price: 10, sponsored: true },
        {
          title: 'Café Pilão 500g',
          link: 'https://www.amazon.com.br/sspa/click?x',
          link_clean: 'https://www.amazon.com.br/dp/B000',
          extracted_price: 19.9,
          delivery: ['Entrega GRÁTIS', 'Amanhã'],
        },
      ],
    });
    expect(offers).toEqual([
      {
        store: 'amazon',
        title: 'Café Pilão 500g',
        url: 'https://www.amazon.com.br/dp/B000',
        thumbnail: null,
        price: 19.9,
        shipping: 0,
        delivery: 'Entrega GRÁTIS · Amanhã',
        source: 'amazon',
      },
    ]);
  });
});

describe('createSerpApiSearch', () => {
  it('monta a busca brasileira, usa o cache e não repete a chamada paga', async () => {
    const store = new Map<string, unknown>();
    const cache: SearchCache = {
      get: (key) => Promise.resolve(store.get(key) ?? null),
      set: (key, _engine, _query, results) => {
        store.set(key, results);
        return Promise.resolve();
      },
    };
    const fetchImpl = vi.fn(async (_input: string | URL | Request) => new Response(JSON.stringify(googleJson)));
    const search = createSerpApiSearch({
      apiKey: 'k',
      engines: ['google_shopping'],
      cache,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const first = await search('Café Pilão 500g');
    const second = await search('café  pilão 500G');

    expect(first).toHaveLength(2);
    expect(second).toEqual(first);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const url = new URL(String(fetchImpl.mock.calls[0][0]));
    expect(url.searchParams.get('engine')).toBe('google_shopping');
    expect(url.searchParams.get('gl')).toBe('br');
    expect(url.searchParams.get('q')).toBe('Café Pilão 500g');
  });

  it('falha só quando todos os motores falham', async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) =>
      String(input).includes('engine=amazon')
        ? new Response('boom', { status: 500 })
        : new Response(JSON.stringify(googleJson))
    );
    const search = createSerpApiSearch({
      apiKey: 'k',
      engines: ['google_shopping', 'amazon'],
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(search('café')).resolves.toHaveLength(2);

    const broken = createSerpApiSearch({
      apiKey: 'k',
      engines: ['amazon'],
      fetchImpl: (async () => new Response('boom', { status: 500 })) as unknown as typeof fetch,
    });
    await expect(broken('café')).rejects.toThrow(/500/);
  });

  it('com os dois motores, a Amazon direta só roda na busca do mesmo produto', async () => {
    const fetchImpl = vi.fn(async (_input: string | URL | Request) => new Response(JSON.stringify({})));
    const search = createSerpApiSearch({
      apiKey: 'k',
      engines: ['google_shopping', 'amazon'],
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const engines = () => fetchImpl.mock.calls.map((c) => new URL(String(c[0])).searchParams.get('engine')).sort();

    await search('azeite andorinha 500ml', 'exact');
    expect(engines()).toEqual(['amazon', 'google_shopping']);

    fetchImpl.mockClear();
    await search('azeite extra virgem 500ml', 'similar');
    expect(engines()).toEqual(['google_shopping']);

    const amazonOnly = createSerpApiSearch({
      apiKey: 'k',
      engines: ['amazon'],
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    fetchImpl.mockClear();
    await amazonOnly('azeite extra virgem 500ml', 'similar');
    expect(engines()).toEqual(['amazon']);
  });

  it('limite da SerpApi (429 ou "run out of searches") vira SearchLimitError', async () => {
    const tooMany = createSerpApiSearch({
      apiKey: 'k',
      engines: ['google_shopping'],
      fetchImpl: (async () =>
        new Response(JSON.stringify({ error: 'Your account has run out of searches.' }), { status: 429 })) as unknown as typeof fetch,
    });
    await expect(tooMany('café')).rejects.toBeInstanceOf(SearchLimitError);

    const inBody = createSerpApiSearch({
      apiKey: 'k',
      engines: ['google_shopping'],
      fetchImpl: (async () => new Response(JSON.stringify({ error: 'Your account has run out of searches.' }))) as unknown as typeof fetch,
    });
    await expect(inBody('café')).rejects.toBeInstanceOf(SearchLimitError);
  });
});
