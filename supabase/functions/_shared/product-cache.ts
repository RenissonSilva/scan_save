/**
 * Cache por produto: o resultado de cada produto (identificação + ofertas já
 * classificadas) fica guardado por PRICE_CACHE_DAYS. Quando o mesmo produto aparece
 * em outra nota, não há busca na SerpApi nem chamada ao Claude; só a economia é
 * recalculada com o preço pago naquela nota.
 */
import type { NormalizedItem } from './matching.ts';
import type { RawOffer } from './prices.ts';

export interface CachedOffer extends RawOffer {
  match: 'exact' | 'similar';
  /** Quantas unidades do produto comprado a oferta equivale (kit com 3 = 3). */
  unitsEquivalent: number;
}

export interface CachedProduct {
  normalized: Omit<NormalizedItem, 'index'>;
  offers: CachedOffer[];
  /** 'heuristic' ou o nome do matcher que gerou o resultado, ex.: 'claude:claude-haiku-5-5' */
  matcher: string;
  fetchedAt: string;
}

export interface ProductCache {
  /** Devolve só as entradas ainda dentro do prazo. */
  getMany(keys: string[]): Promise<Map<string, CachedProduct>>;
  setMany(entries: Array<{ key: string } & Omit<CachedProduct, 'fetchedAt'>>): Promise<void>;
}

/**
 * Identidade do produto: o código de barras quando a nota traz um GTIN de verdade;
 * senão, a descrição do cupom normalizada.
 *
 * GTIN-13 começando com 2 é de uso interno da loja (balança, etiqueta própria) e
 * se repete entre lojas com produtos diferentes, então usa a descrição.
 */
export function productKey(item: { gtin: string | null; description: string }): string {
  const gtin = item.gtin?.replace(/^0+(?=\d{8})/, '') ?? null;
  if (gtin && !(gtin.length === 13 && gtin.startsWith('2'))) return `gtin:${gtin}`;
  const description = item.description
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
  return `desc:${description}`;
}
