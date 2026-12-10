import type { CompareMode, ItemWithBest, Offer } from './types';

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
