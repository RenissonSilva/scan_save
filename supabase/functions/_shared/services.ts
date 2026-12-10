/** Matcher e busca de preços configurados pelas variáveis de ambiente das funções. */
import type { SupabaseClient } from '@supabase/supabase-js';
import { config } from './config.ts';
import { createSearchCache } from './db.ts';
import { createClaudeMatcher } from './matcher-claude.ts';
import { createHeuristicMatcher } from './matcher-heuristic.ts';
import type { Matcher } from './matching.ts';
import { createSerpApiSearch, type SearchFn } from './prices.ts';

/** Claude com ANTHROPIC_API_KEY; sem ela, as regras simples. */
export function createMatcher(): Matcher {
  const apiKey = config.anthropicApiKey();
  return apiKey ? createClaudeMatcher({ apiKey, model: config.anthropicModel() }) : createHeuristicMatcher();
}

/** Busca na SerpApi com o cache de buscas; null sem SERPAPI_API_KEY. */
export function createPriceSearch(admin: SupabaseClient): SearchFn | null {
  const apiKey = config.serpApiKey();
  if (!apiKey) return null;
  return createSerpApiSearch({
    apiKey,
    engines: config.priceEngines(),
    cache: createSearchCache(admin),
    cacheHours: config.priceCacheDays() * 24,
  });
}
