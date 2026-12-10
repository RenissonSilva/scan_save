import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { CompareRepo, DbItem, ItemResult, NewOffer, SavedOffer } from './compare.ts';
import { mapWithConcurrency } from './concurrency.ts';
import { config } from './config.ts';
import { AppError } from './errors.ts';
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
