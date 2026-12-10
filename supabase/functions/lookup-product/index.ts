/**
 * POST /lookup-product  { gtin: string }
 *
 * Produto escaneado na prateleira: devolve as ofertas da Amazon e da Shopee para o
 * código de barras. Primeiro a busca interna (cache por produto, sem custo); se o
 * produto não foi pesquisado nos últimos PRICE_CACHE_DAYS, busca na API de preços e
 * guarda no cache. Junto vai o último preço que o usuário pagou por ele nas notas dele.
 *
 * Resposta: LookupResult (ver _shared/lookup.ts) + { last_paid: LastPaid | null }
 */
import { config } from '../_shared/config.ts';
import { adminClient, createProductCache, createProductCatalog, findLastPaid, requireUser } from '../_shared/db.ts';
import { AppError } from '../_shared/errors.ts';
import { isStoreInternalGtin, normalizeGtin } from '../_shared/gtin.ts';
import { handler, json, readJson } from '../_shared/http.ts';
import { lookupProduct } from '../_shared/lookup.ts';
import { createMatcher, createPriceSearch } from '../_shared/services.ts';

Deno.serve(handler(async (req) => {
  const admin = adminClient();
  const userId = await requireUser(req, admin);
  const { gtin: raw } = await readJson<{ gtin?: unknown }>(req);
  if (typeof raw !== 'string' || raw.length > 32) {
    throw new AppError('bad_request', 'Envie o código de barras do produto.', 400);
  }

  const gtin = normalizeGtin(raw);
  if (!gtin) throw new AppError('invalid_gtin', 'Esse código de barras não é válido. Tente escanear de novo.', 422);
  if (isStoreInternalGtin(gtin)) {
    throw new AppError(
      'store_code',
      'Esse é um código interno do mercado (etiqueta de balança). Escaneie o código de barras da embalagem.',
      422,
    );
  }

  const [result, lastPaid] = await Promise.all([
    lookupProduct(gtin, {
      matcher: createMatcher(),
      search: createPriceSearch(admin),
      productCache: createProductCache(admin, config.priceCacheDays()),
      catalog: createProductCatalog(admin),
      searchSimilars: config.searchSimilars(),
    }),
    findLastPaid(admin, userId, gtin),
  ]);
  console.log(`lookup ${result.gtin}: source=${result.source} status=${result.status} offers=${result.offers.length}`);

  return json({ ...result, last_paid: lastPaid });
}));
