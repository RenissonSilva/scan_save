import type { Engine } from './prices.ts';

const required = (name: string) => {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Variável de ambiente ${name} não configurada`);
  return value;
};

const positive = (raw: string | undefined, fallback: number) => {
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

const ENGINES: Engine[] = ['google_shopping', 'amazon'];

export const config = {
  supabaseUrl: () => required('SUPABASE_URL'),
  /**
   * Chave que ignora o RLS. Projetos novos recebem SUPABASE_SECRET_KEYS (JSON com as chaves
   * sb_secret_...); os antigos, SUPABASE_SERVICE_ROLE_KEY.
   */
  adminKey: (): string => {
    const raw = Deno.env.get('SUPABASE_SECRET_KEYS');
    if (raw) {
      try {
        const keys = JSON.parse(raw) as Record<string, unknown>;
        const key = keys.default ?? Object.values(keys)[0];
        if (typeof key === 'string' && key) return key;
      } catch {
        console.error('SUPABASE_SECRET_KEYS não é um JSON válido');
      }
    }
    return required('SUPABASE_SERVICE_ROLE_KEY');
  },
  serpApiKey: () => Deno.env.get('SERPAPI_API_KEY') ?? null,
  /**
   * Motores da SerpApi, separados por vírgula. Padrão: só google_shopping (Amazon e Shopee numa busca).
   * Com amazon junto, a busca direta na Amazon roda só para o mesmo produto (+1 busca por produto).
   */
  priceEngines: (): Engine[] => {
    const raw = (Deno.env.get('PRICE_ENGINES') ?? 'google_shopping').split(',').map((s) => s.trim());
    const engines = raw.filter((e): e is Engine => (ENGINES as string[]).includes(e));
    return engines.length ? engines : ['google_shopping'];
  },
  /** Dias que o preço de um produto fica guardado antes de buscar de novo. Padrão: 30. */
  priceCacheDays: () => positive(Deno.env.get('PRICE_CACHE_DAYS'), 30),
  /** false = 1 busca por item (só o mesmo produto) em vez de 2. Padrão: true. */
  searchSimilars: () => !/^(false|0|no|nao|não)$/i.test(Deno.env.get('SEARCH_SIMILARS')?.trim() ?? ''),
  anthropicApiKey: () => Deno.env.get('ANTHROPIC_API_KEY') ?? null,
  anthropicModel: () => Deno.env.get('ANTHROPIC_MODEL')?.trim() || 'claude-haiku-5-5',
};
