import { describe, expect, it } from 'vitest';
import { createHeuristicMatcher, expandDescription, parsePackCount, parseSize } from './matcher-heuristic.ts';

describe('parseSize', () => {
  it('converte para g, ml ou un', () => {
    expect(parseSize('CAFE PILAO TRAD 500G')).toEqual({ value: 500, unit: 'g' });
    expect(parseSize('SAB LIQ OMO 3L')).toEqual({ value: 3000, unit: 'ml' });
    expect(parseSize('OLEO SOJA 900ML')).toEqual({ value: 900, unit: 'ml' });
    expect(parseSize('ARROZ 5KG')).toEqual({ value: 5000, unit: 'g' });
    expect(parseSize('CR DENT COLGATE 3X90G')).toEqual({ value: 270, unit: 'g' });
    expect(parseSize('PAP HIG NEVE 12UN')).toEqual({ value: 12, unit: 'un' });
    expect(parseSize('Refrigerante 1,5L')).toEqual({ value: 1500, unit: 'ml' });
    expect(parseSize('BANANA PRATA')).toBeNull();
  });
});

describe('parsePackCount', () => {
  it('reconhece kits sem confundir com o tamanho', () => {
    expect(parsePackCount('Kit 3 Café Pilão 500g')).toBe(3);
    expect(parsePackCount('Pack com 6 Cerveja')).toBe(6);
    expect(parsePackCount('Papel Higiênico Neve 12 unidades')).toBe(1);
    expect(parsePackCount('Café Pilão 500g')).toBe(1);
  });
});

describe('expandDescription', () => {
  it('expande abreviações comuns de cupom', () => {
    expect(expandDescription('SAB LIQ OMO 3L')).toBe('sabão líquido omo 3l');
    expect(expandDescription('CAFE PILAO TRAD 500G')).toBe('café pilao tradicional 500g');
  });
});

describe('createHeuristicMatcher', () => {
  const matcher = createHeuristicMatcher();
  const base = { gtin: null, quantity: 1, unit: 'UN', unitPrice: 24.9 };

  it('marca hortifrúti e itens a peso como fora do online', async () => {
    const [banana, cafe] = await matcher.normalize([
      { ...base, index: 1, description: 'BANANA PRATA KG', unit: 'KG', quantity: 1.24 },
      { ...base, index: 2, description: 'CAFE PILAO TRAD 500G' },
    ]);
    expect(banana.onlineEligible).toBe(false);
    expect(cafe.onlineEligible).toBe(true);
    expect(cafe.sizeLabel).toBe('500 g');
  });

  it('classifica mesmo produto, similar e não relacionado', async () => {
    const [item] = await matcher.normalize([{ ...base, index: 1, description: 'CAFE PILAO TRAD 500G' }]);
    const verdicts = await matcher.classify([
      {
        item: { ...base, index: 1, description: 'CAFE PILAO TRAD 500G', ...item },
        offers: [
          { id: 'a', store: 'amazon', title: 'Café Pilão Tradicional 500g', price: 19.49 },
          { id: 'b', store: 'amazon', title: 'Kit 3 Café Pilão Tradicional 500g', price: 55 },
          { id: 'c', store: 'shopee', title: 'Café 3 Corações Tradicional 1kg', price: 33 },
          { id: 'd', store: 'shopee', title: 'Cafeteira elétrica 1,2L', price: 90 },
        ],
      },
    ]);
    expect(verdicts).toEqual([
      { offerId: 'a', match: 'exact', unitsEquivalent: 1, byHeuristic: true },
      { offerId: 'b', match: 'exact', unitsEquivalent: 3, byHeuristic: true },
      { offerId: 'c', match: 'similar', unitsEquivalent: 2, byHeuristic: true },
      { offerId: 'd', match: 'unrelated', unitsEquivalent: 1, byHeuristic: true },
    ]);
  });
});
