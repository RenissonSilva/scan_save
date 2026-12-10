/**
 * Produto escaneado na prateleira: preço do mercado contra as ofertas online.
 * As ofertas vêm sem o preço da prateleira (o cache é compartilhado); a comparação é feita aqui.
 */
import type { LookupOffer } from './types';

/** Oferta por menos de 25% do preço da prateleira quase sempre é comparação errada (mesma regra das notas). */
const MIN_PRICE_RATIO = 0.25;

/** "12,90", "R$ 1.234,56", "12.9" → número; null se não for um preço. */
export function parsePrice(text: string): number | null {
  const s = text.replace(/[^\d.,]/g, '');
  if (!/\d/.test(s)) return null;
  const lastSep = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'));
  // Separador seguido de 1 ou 2 dígitos é o decimal; os outros são de milhar.
  const decimals = lastSep >= 0 && s.length - lastSep - 1 <= 2;
  const int = (decimals ? s.slice(0, lastSep) : s).replace(/[.,]/g, '');
  const n = Number(decimals ? `${int || '0'}.${s.slice(lastSep + 1) || '0'}` : int);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

/** 12.9 → "12,90" (para preencher o campo). */
export function priceInput(value: number): string {
  return value.toFixed(2).replace('.', ',');
}

export interface ShelfComparison {
  /** Ofertas que valem para a comparação, mais baratas primeiro. */
  offers: LookupOffer[];
  /** Melhor oferta do mesmo produto. */
  exact: LookupOffer | null;
  /** Similar de outra marca mais barato que a prateleira e que o mesmo produto online, se houver. */
  cheaperSimilar: LookupOffer | null;
  /** Onde o mesmo produto sai mais barato; null sem o preço da prateleira. Empate fica com o mercado (leva na hora). */
  winner: 'market' | 'online' | null;
  /** Diferença por unidade entre o mercado e o mesmo produto online (positiva = online mais barato). */
  difference: number;
}

export function compareShelf(offers: LookupOffer[], shelfPrice: number | null): ShelfComparison {
  const usable = (shelfPrice == null ? offers : offers.filter((o) => o.unit_cost >= shelfPrice * MIN_PRICE_RATIO))
    .slice()
    .sort((a, b) => a.unit_cost - b.unit_cost);
  const exact = usable.find((o) => o.match === 'exact') ?? null;
  const similar = usable.find((o) => o.match === 'similar') ?? null;

  const difference = shelfPrice != null && exact ? Math.round((shelfPrice - exact.unit_cost) * 100) / 100 : 0;
  const winner = shelfPrice == null ? null : exact && difference >= 0.01 ? 'online' : 'market';
  const bar = Math.min(shelfPrice ?? Infinity, exact?.unit_cost ?? Infinity);
  const cheaperSimilar = similar && similar.unit_cost < bar - 0.005 ? similar : null;

  return { offers: usable, exact, cheaperSimilar, winner, difference };
}
