/**
 * Contrato de quem decide "é o mesmo produto?" e "é um similar?".
 * Implementações: matcher-claude.ts (padrão) e matcher-heuristic.ts (sem chave da Anthropic).
 */
import type { Store } from './prices.ts';

export interface ItemForMatching {
  index: number;
  description: string;
  gtin: string | null;
  quantity: number;
  unit: string;
  /** null no produto escaneado na prateleira: o preço é digitado no app depois. */
  unitPrice: number | null;
}

export interface NormalizedItem {
  index: number;
  /** Nome legível em pt-BR, ex.: "Café Pilão Tradicional 500 g" */
  productName: string;
  brand: string | null;
  /** Tipo de produto sem marca, ex.: "Café torrado e moído tradicional" */
  genericName: string | null;
  /** Ex.: "500 g", "3 L", "12 rolos" */
  sizeLabel: string | null;
  /** false para hortifrúti, carnes, padaria a granel etc. */
  onlineEligible: boolean;
  /** Busca pelo mesmo produto (marca + produto + tamanho) */
  exactQuery: string;
  /** Busca por similares de outras marcas (tipo + tamanho); null se não fizer sentido */
  similarQuery: string | null;
  /** true quando veio das regras simples (sem Claude ou com o Claude indisponível) */
  byHeuristic?: boolean;
}

export interface CandidateOffer {
  id: string;
  store: Store;
  title: string;
  price: number;
}

export type MatchKind = 'exact' | 'similar' | 'unrelated';

export interface OfferVerdict {
  offerId: string;
  match: MatchKind;
  /** Quantas unidades do item comprado o anúncio equivale (kit com 3 = 3; 1 kg no lugar de 500 g = 2). */
  unitsEquivalent: number;
  byHeuristic?: boolean;
}

export interface ClassifyBatch {
  item: ItemForMatching & NormalizedItem;
  offers: CandidateOffer[];
}

export interface Matcher {
  readonly name: string;
  normalize(items: ItemForMatching[]): Promise<NormalizedItem[]>;
  classify(batches: ClassifyBatch[]): Promise<OfferVerdict[]>;
}

/** Itens vendidos a peso com quantidade fracionada não têm equivalente online. */
export function isSoldByWeight(item: Pick<ItemForMatching, 'unit' | 'quantity'>): boolean {
  return /^(KG|KGS|G|GR|GRS|QUILO)$/i.test(item.unit.trim()) && !Number.isInteger(item.quantity);
}
