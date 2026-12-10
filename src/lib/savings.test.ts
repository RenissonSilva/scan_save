import { describe, expect, it } from 'vitest';
import { savingRows, totalsOf } from './savings';
import type { ItemWithBest, Offer } from './types';

const offer = (id: string, match: Offer['match'], unit_cost: number): Offer => ({
  id,
  item_id: 'x',
  match,
  store: 'amazon',
  title: id,
  url: 'https://x',
  thumbnail: null,
  delivery: null,
  price: unit_cost,
  shipping: 0,
  units_equivalent: 1,
  unit_cost,
  fetched_at: '2026-12-08T00:00:00Z',
});

const item = (id: string, unit_price: number, quantity: number, exact: Offer | null, any: Offer | null): ItemWithBest => ({
  id,
  receipt_id: 'r',
  position: 1,
  description: id,
  gtin: null,
  quantity,
  unit: 'UN',
  unit_price,
  total_price: unit_price * quantity,
  display_name: id,
  brand: null,
  generic_name: null,
  size_label: null,
  match_status: 'compared',
  best_exact_offer_id: exact?.id ?? null,
  best_any_offer_id: any?.id ?? null,
  savings_exact: exact ? Math.max(0, (unit_price - exact.unit_cost) * quantity) : 0,
  savings_any: any ? Math.max(0, (unit_price - any.unit_cost) * quantity) : 0,
  best_exact: exact,
  best_any: any,
});

describe('savingRows', () => {
  const cafe = item('cafe', 24.9, 2, offer('e1', 'exact', 19.49), offer('s1', 'similar', 16.9));
  const arroz = item('arroz', 27.9, 1, offer('e2', 'exact', 31.9), offer('e2', 'exact', 31.9));
  const sabao = item('sabao', 54.9, 1, null, offer('s3', 'similar', 32.9));

  it('no modo "mesmo produto" ignora similares e itens mais caros online', () => {
    const rows = savingRows([cafe, arroz, sabao], 'exact');
    expect(rows.map((r) => r.item.id)).toEqual(['cafe']);
    expect(totalsOf(rows)).toEqual({ market: 49.8, savings: 10.82, online: 38.98 });
  });

  it('aceitando similares, ordena pela maior economia', () => {
    const rows = savingRows([cafe, arroz, sabao], 'any');
    expect(rows.map((r) => [r.item.id, r.offer.id, r.savings])).toEqual([
      ['sabao', 's3', 22],
      ['cafe', 's1', 16],
    ]);
  });
});
