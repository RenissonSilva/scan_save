import type { CompareMode, ItemWithBest, Offer, Store } from './types';

export interface SavingRow<T extends ItemWithBest = ItemWithBest> {
  item: T;
  offer: Offer;
  savings: number;
  /** Quanto o item custou no mercado (preço unitário × quantidade) */
  market: number;
  /** Quanto sairia online pela melhor oferta */
  online: number;
}

/** Itens mais baratos online no modo escolhido, do que dá mais economia para o que dá menos. */
export function savingRows<T extends ItemWithBest>(items: T[], mode: CompareMode): SavingRow<T>[] {
  const rows: SavingRow<T>[] = [];
  for (const item of items) {
    const offer = mode === 'exact' ? item.best_exact : item.best_any;
    const savings = mode === 'exact' ? item.savings_exact : item.savings_any;
    if (!offer || !(savings > 0)) continue;
    const market = item.unit_price * item.quantity;
    rows.push({ item, offer, savings, market, online: market - savings });
  }
  return rows.sort((a, b) => b.savings - a.savings);
}

export function totalsOf(rows: SavingRow[]) {
  const market = rows.reduce((acc, r) => acc + r.market, 0);
  const savings = rows.reduce((acc, r) => acc + r.savings, 0);
  return { market, savings, online: market - savings };
}

export interface StoreGroup<T extends ItemWithBest = ItemWithBest> {
  store: Store;
  rows: SavingRow<T>[];
  /** Quanto sai a compra nessa loja */
  online: number;
}

/** Separa a lista por loja, a com mais itens primeiro (empate: a de maior valor). Mantém a ordem dos itens. */
export function byStore<T extends ItemWithBest>(rows: SavingRow<T>[]): StoreGroup<T>[] {
  const groups = new Map<Store, StoreGroup<T>>();
  for (const row of rows) {
    const group = groups.get(row.offer.store) ?? { store: row.offer.store, rows: [], online: 0 };
    group.rows.push(row);
    group.online += row.online;
    groups.set(row.offer.store, group);
  }
  return [...groups.values()].sort((a, b) => b.rows.length - a.rows.length || b.online - a.online);
}
