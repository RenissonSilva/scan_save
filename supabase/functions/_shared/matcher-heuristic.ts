/**
 * Comparação por regras, usada quando não há ANTHROPIC_API_KEY.
 * Expande abreviações do cupom, lê o tamanho ("500G", "3L", "12UN") e compara
 * palavras do título. Não identifica marca, então "similar" aqui é aproximado.
 */
import {
  type ClassifyBatch,
  isSoldByWeight,
  type ItemForMatching,
  type Matcher,
  type NormalizedItem,
  type OfferVerdict,
} from './matching.ts';

const ABBREVIATIONS: Record<string, string> = {
  TRAD: 'tradicional',
  SAB: 'sabão',
  LIQ: 'líquido',
  PO: 'pó',
  DET: 'detergente',
  AMAC: 'amaciante',
  DESINF: 'desinfetante',
  PAP: 'papel',
  HIG: 'higiênico',
  CR: 'creme',
  DENT: 'dental',
  REFRIG: 'refrigerante',
  CERV: 'cerveja',
  BISC: 'biscoito',
  RECH: 'recheado',
  CHOC: 'chocolate',
  LTE: 'leite',
  INT: 'integral',
  DESN: 'desnatado',
  SEMIDESN: 'semidesnatado',
  MARG: 'margarina',
  MAC: 'macarrão',
  ESPAG: 'espaguete',
  OL: 'óleo',
  AZ: 'azeite',
  EXT: 'extra',
  VIRG: 'virgem',
  FEIJ: 'feijão',
  ARR: 'arroz',
  ACUC: 'açúcar',
  REF: 'refinado',
  CAF: 'café',
  CAFE: 'café',
  SHAMP: 'shampoo',
  COND: 'condicionador',
  DESOD: 'desodorante',
  ABS: 'absorvente',
  FRALD: 'fralda',
  PCT: 'pacote',
  CX: 'caixa',
  LT: 'lata',
  GF: 'garrafa',
  UN: 'un',
};

const FRESH_WORDS = [
  'banana', 'tomate', 'cebola', 'batata', 'alho', 'maca', 'mamao', 'laranja', 'limao', 'alface',
  'cenoura', 'abacaxi', 'melancia', 'uva', 'pao frances', 'carne', 'frango', 'file', 'peixe',
  'linguica', 'patinho', 'alcatra', 'picanha', 'costela', 'hortifruti', 'verdura', 'legume',
  'queijo coalho', 'mussarela fatiada', 'presunto fatiado',
];

const STOPWORDS = new Set(['de', 'da', 'do', 'com', 'sem', 'e', 'em', 'para', 'tipo', 'un', 'pacote', 'caixa', 'lata', 'garrafa']);

export function stripAccents(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export interface Size {
  value: number;
  /** Unidade base: g, ml ou un */
  unit: 'g' | 'ml' | 'un';
}

/** Lê "500G", "1,5L", "3 X 90G", "12UN", "C/12" de um texto. */
export function parseSize(text: string): Size | null {
  const t = stripAccents(text).toUpperCase().replace(',', '.');
  const multi = /(\d+)\s*X\s*(\d+(?:\.\d+)?)\s*(KG|G|GR|ML|L|LT)\b/.exec(t);
  if (multi) {
    const base = toBase(Number(multi[2]), multi[3]);
    return base && { value: base.value * Number(multi[1]), unit: base.unit };
  }
  const simple = /(\d+(?:\.\d+)?)\s*(KG|G|GR|GRS|ML|L|LT|LTS|UN|UND|UNID|UNIDADES|ROLOS?)\b/.exec(t);
  if (simple) return toBase(Number(simple[1]), simple[2]);
  const pack = /C\/\s*(\d+)/.exec(t);
  if (pack) return { value: Number(pack[1]), unit: 'un' };
  return null;
}

function toBase(value: number, unit: string): Size | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  switch (unit) {
    case 'KG':
      return { value: value * 1000, unit: 'g' };
    case 'G':
    case 'GR':
    case 'GRS':
      return { value, unit: 'g' };
    case 'L':
    case 'LT':
    case 'LTS':
      return { value: value * 1000, unit: 'ml' };
    case 'ML':
      return { value, unit: 'ml' };
    default:
      return { value, unit: 'un' };
  }
}

export function formatSize(size: Size | null): string | null {
  if (!size) return null;
  if (size.unit === 'g') return size.value >= 1000 ? `${size.value / 1000} kg` : `${size.value} g`;
  if (size.unit === 'ml') return size.value >= 1000 ? `${size.value / 1000} L` : `${size.value} ml`;
  return `${size.value} un`;
}

/**
 * Multipacks no título do anúncio: "Kit 3", "Pack com 6", "Combo c/ 2".
 * ("12 unidades" não conta: em papel higiênico isso é o tamanho, não o kit.)
 */
export function parsePackCount(title: string): number {
  const t = stripAccents(title).toLowerCase();
  const m = /\b(?:kit|pack|combo|leve)\s*(?:com|c\/)?\s*(\d{1,2})\b/.exec(t);
  const n = m ? Number(m[1]) : 1;
  return n >= 1 && n <= 48 ? n : 1;
}

export function expandDescription(description: string): string {
  return description
    .split(/\s+/)
    .map((word) => {
      const key = stripAccents(word).toUpperCase().replace(/[^A-Z]/g, '');
      return ABBREVIATIONS[key] ?? word.toLowerCase();
    })
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function significantTokens(text: string): string[] {
  return stripAccents(text)
    .toLowerCase()
    .replace(/\d+(?:[.,]\d+)?\s*(kg|g|gr|ml|l|lt|un|und)\b/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t) && !/^\d+$/.test(t));
}

export function createHeuristicMatcher(): Matcher {
  return {
    name: 'heuristic',

    normalize(items: ItemForMatching[]): Promise<NormalizedItem[]> {
      return Promise.resolve(items.map((item) => {
        const expanded = expandDescription(item.description);
        const size = parseSize(item.description);
        const plain = stripAccents(expanded).toLowerCase();
        const fresh = FRESH_WORDS.some((w) => plain.includes(w));
        const tokens = significantTokens(expanded);
        return {
          index: item.index,
          productName: capitalize(expanded),
          brand: null,
          genericName: tokens[0] ? capitalize(tokens[0]) : null,
          sizeLabel: formatSize(size),
          onlineEligible: !fresh && !isSoldByWeight(item),
          exactQuery: expanded,
          similarQuery: null,
          byHeuristic: true,
        };
      }));
    },

    classify(batches: ClassifyBatch[]): Promise<OfferVerdict[]> {
      const verdicts: OfferVerdict[] = [];
      for (const { item, offers } of batches) {
        const itemTokens = significantTokens(item.productName);
        const itemSize = parseSize(item.description);
        for (const offer of offers) {
          const titleTokens = new Set(significantTokens(offer.title));
          const shared = itemTokens.filter((t) => titleTokens.has(t)).length;
          const coverage = itemTokens.length ? shared / itemTokens.length : 0;
          const offerSize = parseSize(offer.title);
          const pack = parsePackCount(offer.title);

          const sameDimension = !!itemSize && !!offerSize && itemSize.unit === offerSize.unit;
          const sameSize = sameDimension && offerSize!.value === itemSize!.value;
          const unitsEquivalent = sameDimension ? (offerSize!.value * pack) / itemSize!.value : pack;

          let match: OfferVerdict['match'] = 'unrelated';
          if (itemSize && offerSize && !sameDimension) {
            match = 'unrelated';
          } else if (coverage >= 0.6 && (sameSize || !itemSize || !offerSize)) {
            match = 'exact';
          } else if (itemTokens[0] && titleTokens.has(itemTokens[0]) && sameDimension) {
            match = 'similar';
          }
          verdicts.push({ offerId: offer.id, match, unitsEquivalent, byHeuristic: true });
        }
      }
      return Promise.resolve(verdicts);
    },
  };
}
