import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { CompareRepo, DbItem, ItemResult, NewOffer, SavedOffer } from './compare.ts';
import { mapWithConcurrency } from './concurrency.ts';
import { config } from './config.ts';
import { AppError } from './errors.ts';
import { gtinVariants } from './gtin.ts';
import type { ProductCatalog } from './lookup.ts';
import type { Engine, SearchCache } from './prices.ts';
import type { CachedProduct, ProductCache } from './product-cache.ts';

export function adminClient(): SupabaseClient {
  return createClient(config.supabaseUrl(), config.adminKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Valida o JWT do usuário enviado pelo app e devolve o id dele. */
export async function requireUser(req: Request, admin: SupabaseClient): Promise<string> {
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) throw new AppError('unauthorized', 'Entre na sua conta para continuar.', 401);
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) throw new AppError('unauthorized', 'Sua sessão expirou. Entre de novo.', 401);
  return data.user.id;
}

export function createCompareRepo(admin: SupabaseClient, userId: string): CompareRepo {
  return {
    async loadItems(receiptId) {
      const { data, error } = await admin
        .from('receipt_items')
        .select('id, position, description, gtin, quantity, unit, unit_price, total_price')
        .eq('receipt_id', receiptId)
        .order('position');
      if (error) throw error;
      return (data ?? []) as DbItem[];
    },

    async replaceOffers(receiptId, offers: NewOffer[]) {
      const del = await admin.from('item_offers').delete().eq('receipt_id', receiptId);
      if (del.error) throw del.error;
      if (offers.length === 0) return [];
      const { data, error } = await admin
        .from('item_offers')
        .insert(offers.map((o) => ({ ...o, receipt_id: receiptId, user_id: userId })))
        .select(
          'id, item_id, match, store, title, url, thumbnail, delivery, price, shipping, units_equivalent, unit_cost, source, fetched_at',
        );
      if (error) throw error;
      return (data ?? []) as SavedOffer[];
    },

    async saveItemResults(results: ItemResult[]) {
      await mapWithConcurrency(results, 6, async ({ id, ...fields }) => {
        const { error } = await admin.from('receipt_items').update(fields).eq('id', id);
        if (error) throw error;
      });
    },
  };
}

export function createSearchCache(admin: SupabaseClient): SearchCache {
  return {
    async get(key, maxAgeHours) {
      const { data } = await admin.from('search_cache').select('results, fetched_at').eq('key', key).maybeSingle();
      if (!data) return null;
      const ageHours = (Date.now() - new Date(data.fetched_at).getTime()) / 3_600_000;
      return ageHours <= maxAgeHours ? data.results : null;
    },
    async set(key, engine: Engine, query, results) {
      const { error } = await admin
        .from('search_cache')
        .upsert({ key, engine, query, results, fetched_at: new Date().toISOString() });
      if (error) console.error('search_cache upsert failed', error);
    },
  };
}

export function createProductCache(admin: SupabaseClient, maxAgeDays: number): ProductCache {
  return {
    async getMany(keys) {
      const found = new Map<string, CachedProduct>();
      if (keys.length === 0) return found;
      const since = new Date(Date.now() - maxAgeDays * 86_400_000).toISOString();
      for (let i = 0; i < keys.length; i += 100) {
        const { data, error } = await admin
          .from('product_cache')
          .select('key, normalized, offers, matcher, fetched_at')
          .in('key', keys.slice(i, i + 100))
          .gte('fetched_at', since);
        // Sem cache a comparação continua, só gasta mais buscas.
        if (error) {
          console.error('product_cache read failed', error);
          continue;
        }
        for (const row of data ?? []) {
          found.set(row.key, {
            normalized: row.normalized,
            offers: row.offers ?? [],
            matcher: row.matcher,
            fetchedAt: row.fetched_at,
          });
        }
      }
      return found;
    },

    async setMany(entries) {
      if (entries.length === 0) return;
      const fetched_at = new Date().toISOString();
      const { error } = await admin.from('product_cache').upsert(
        entries.map(({ key, normalized, offers, matcher }) => ({ key, normalized, offers, matcher, fetched_at })),
      );
      if (error) throw error;
    },
  };
}

/** Descrições de cupons já importados, de qualquer usuário, para identificar um código de barras sem buscar. */
export function createProductCatalog(admin: SupabaseClient): ProductCatalog {
  return {
    async findDescription(gtin) {
      const { data, error } = await admin
        .from('receipt_items')
        .select('description')
        .in('gtin', gtinVariants(gtin))
        .limit(1)
        .maybeSingle();
      // Sem a descrição o produto é identificado pela busca do código: só gasta uma busca a mais.
      if (error) console.error('receipt_items lookup by gtin failed', error);
      return data?.description ?? null;
    },
  };
}

export interface LastPaid {
  unit_price: number;
  store_name: string;
  issued_at: string;
}

/** Último preço que o usuário pagou por esse código de barras, nas notas dele. */
export async function findLastPaid(admin: SupabaseClient, userId: string, gtin: string): Promise<LastPaid | null> {
  const { data, error } = await admin
    .from('receipt_items')
    .select('unit_price, unit, receipt:receipts!inner(store_name, issued_at)')
    .eq('user_id', userId)
    .in('gtin', gtinVariants(gtin))
    .limit(50);
  if (error) {
    console.error('last paid lookup failed', error);
    return null;
  }
  type Row = { unit_price: number | string; unit: string; receipt: { store_name: string; issued_at: string } | null };
  const latest = ((data ?? []) as unknown as Row[])
    // Preço por kg não é o preço da embalagem na prateleira.
    .filter((row) => row.receipt && !/^(KG|G|GR)$/i.test(row.unit.trim()))
    .sort((a, b) => b.receipt!.issued_at.localeCompare(a.receipt!.issued_at))[0];
  if (!latest) return null;
  return {
    unit_price: Number(latest.unit_price),
    store_name: latest.receipt!.store_name,
    issued_at: latest.receipt!.issued_at,
  };
}
