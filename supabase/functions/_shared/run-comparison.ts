import type { SupabaseClient } from '@supabase/supabase-js';
import { compareReceipt } from './compare.ts';
import { config } from './config.ts';
import { createCompareRepo, createProductCache, createSearchCache } from './db.ts';
import { createClaudeMatcher } from './matcher-claude.ts';
import { createHeuristicMatcher } from './matcher-heuristic.ts';
import { createSerpApiSearch } from './prices.ts';

/**
 * Roda a comparação de uma nota e grava o status (comparing → done | error).
 * Pensada para rodar em segundo plano (EdgeRuntime.waitUntil).
 *
 * Produtos já pesquisados por qualquer usuário nos últimos PRICE_CACHE_DAYS vêm do
 * cache, sem busca na SerpApi nem chamada ao Claude.
 */
export async function runComparison(admin: SupabaseClient, receiptId: string, userId: string): Promise<void> {
  await admin
    .from('receipts')
    .update({ status: 'comparing', status_detail: null, comparing_started_at: new Date().toISOString() })
    .eq('id', receiptId);

  try {
    const serpApiKey = config.serpApiKey();
    if (!serpApiKey) throw new Error('SERPAPI_API_KEY não configurada: a busca de preços está desligada.');

    const anthropicKey = config.anthropicApiKey();
    const matcher = anthropicKey
      ? createClaudeMatcher({ apiKey: anthropicKey, model: config.anthropicModel() })
      : createHeuristicMatcher();
    const cacheDays = config.priceCacheDays();

    const result = await compareReceipt(receiptId, {
      repo: createCompareRepo(admin, userId),
      matcher,
      search: createSerpApiSearch({
        apiKey: serpApiKey,
        engines: config.priceEngines(),
        cache: createSearchCache(admin),
        cacheHours: cacheDays * 24,
      }),
      productCache: createProductCache(admin, cacheDays),
      searchSimilars: config.searchSimilars(),
    });
    console.log(
      `receipt ${receiptId}: matcher=${matcher.name} compared=${result.comparedCount} ` +
        `fromCache=${result.fromCacheCount} searches=${result.searchCount} pending=${result.pendingCount}`,
    );

    // Nada comparado e tudo pendente: é erro. Parte pendente: nota pronta, com aviso.
    const nothingCompared = result.pendingCount > 0 && result.comparedCount === 0;
    const { error } = await admin
      .from('receipts')
      .update({
        ...result.summary,
        status: nothingCompared ? 'error' : 'done',
        status_detail: result.pendingCount > 0 ? pendingMessage(result.pendingCount, result.searchLimitReached) : null,
        compared_at: new Date().toISOString(),
      })
      .eq('id', receiptId);
    if (error) throw error;
  } catch (err) {
    console.error(`comparison failed for receipt ${receiptId}`, err);
    await admin
      .from('receipts')
      .update({
        status: 'error',
        status_detail: 'Não conseguimos comparar os preços agora. Tente atualizar em alguns minutos.',
      })
      .eq('id', receiptId);
  }
}

function pendingMessage(count: number, limitReached: boolean): string {
  const items = count === 1 ? '1 item ficou' : `${count} itens ficaram`;
  return limitReached
    ? `${items} sem comparação porque o limite de buscas de preço acabou. Toque em Atualizar preços mais tarde.`
    : `${items} sem comparação por uma falha na busca de preços. Toque em Atualizar preços para tentar de novo.`;
}
