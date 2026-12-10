import type { SupabaseClient } from '@supabase/supabase-js';
import { compareReceipt, statusDetail } from './compare.ts';
import { config } from './config.ts';
import { createCompareRepo, createProductCache } from './db.ts';
import { createMatcher, createPriceSearch } from './services.ts';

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
    const search = createPriceSearch(admin);
    if (!search) throw new Error('SERPAPI_API_KEY não configurada: a busca de preços está desligada.');
    const matcher = createMatcher();

    const result = await compareReceipt(receiptId, {
      repo: createCompareRepo(admin, userId),
      matcher,
      search,
      productCache: createProductCache(admin, config.priceCacheDays()),
      searchSimilars: config.searchSimilars(),
    });
    console.log(
      `receipt ${receiptId}: matcher=${matcher.name} compared=${result.comparedCount} ` +
        `fromCache=${result.fromCacheCount} searches=${result.searchCount} pending=${result.pendingCount} ` +
        `simplified=${result.simplifiedCount}`,
    );
    if (result.simplifiedCount > 0) {
      console.warn(
        `receipt ${receiptId}: ${result.simplifiedCount} produto(s) nas regras simples porque o Claude falhou ` +
          '(veja os erros "chunk failed" acima: crédito da Anthropic, chave ou modelo).',
      );
    }

    // Nada comparado e tudo pendente: é erro. Parte pendente ou comparação simplificada: nota pronta, com aviso.
    const nothingCompared = result.pendingCount > 0 && result.comparedCount === 0;
    const { error } = await admin
      .from('receipts')
      .update({
        ...result.summary,
        status: nothingCompared ? 'error' : 'done',
        status_detail: statusDetail(result),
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
