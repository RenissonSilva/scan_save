import { describe, expect, it } from 'vitest';
import { checkBarcode } from './gtin';
import { compareShelf, parsePrice, priceInput } from './shelf';
import type { LookupOffer } from './types';

const offer = (match: 'exact' | 'similar', unit_cost: number, store: 'amazon' | 'shopee' = 'amazon'): LookupOffer => ({
  match,
  store,
  title: `${match} ${unit_cost}`,
  url: `https://loja/${match}/${unit_cost}`,
  thumbnail: null,
  delivery: null,
  price: unit_cost,
  shipping: 0,
  units_equivalent: 1,
  unit_cost,
  fetched_at: '2026-12-10T12:00:00Z',
});

describe('parsePrice', () => {
  it('aceita o jeito brasileiro e o com ponto', () => {
    expect(parsePrice('12,90')).toBe(12.9);
    expect(parsePrice('R$ 1.234,56')).toBe(1234.56);
    expect(parsePrice('12.9')).toBe(12.9);
    expect(parsePrice('7')).toBe(7);
    expect(parsePrice('12,')).toBe(12);
    expect(parsePrice('1.234')).toBe(1234);
  });

  it('vazio, zero ou texto não é preço', () => {
    expect(parsePrice('')).toBeNull();
    expect(parsePrice('0,00')).toBeNull();
    expect(parsePrice('abc')).toBeNull();
  });

  it('formata para o campo', () => {
    expect(priceInput(22.9)).toBe('22,90');
  });
});

describe('compareShelf', () => {
  const offers = [offer('exact', 21.5), offer('similar', 16.9, 'shopee'), offer('exact', 19.49), offer('exact', 3)];

  it('online mais barato: melhor oferta do mesmo produto e a diferença por unidade', () => {
    const r = compareShelf(offers, 24.9);
    expect(r.winner).toBe('online');
    expect(r.exact?.unit_cost).toBe(19.49);
    expect(r.difference).toBe(5.41);
    expect(r.cheaperSimilar?.unit_cost).toBe(16.9);
    // R$ 3 é menos de 25% de R$ 24,90: comparação errada, fica de fora.
    expect(r.offers.map((o) => o.unit_cost)).toEqual([16.9, 19.49, 21.5]);
  });

  it('mercado mais barato ou empate: fica com o mercado', () => {
    expect(compareShelf(offers, 18.99)).toMatchObject({ winner: 'market', difference: -0.5 });
    expect(compareShelf(offers, 19.49)).toMatchObject({ winner: 'market', difference: 0 });
    expect(compareShelf([offer('similar', 17)], 16.5)).toMatchObject({ winner: 'market', exact: null, cheaperSimilar: null });
  });

  it('sem o mesmo produto online, o mercado ganha e o similar mais barato aparece', () => {
    const r = compareShelf([offer('similar', 12)], 15);
    expect(r).toMatchObject({ winner: 'market', exact: null });
    expect(r.cheaperSimilar?.unit_cost).toBe(12);
  });

  it('sem o preço da prateleira mostra o menor preço online, sem veredito', () => {
    const r = compareShelf(offers, null);
    expect(r.winner).toBeNull();
    expect(r.exact?.unit_cost).toBe(3);
    expect(r.offers).toHaveLength(4);
  });
});

describe('checkBarcode', () => {
  it('aceita EAN-13, EAN-8 e UPC-A, sem zeros à esquerda', () => {
    expect(checkBarcode('7891000100103')).toEqual({ ok: true, gtin: '7891000100103' });
    expect(checkBarcode('96385074')).toEqual({ ok: true, gtin: '96385074' });
    expect(checkBarcode('0012345678905')).toEqual({ ok: true, gtin: '12345678905' });
    expect(checkBarcode(' 789 1000 100103 ')).toEqual({ ok: true, gtin: '7891000100103' });
  });

  it('recusa dígito verificador errado e etiqueta de balança', () => {
    expect(checkBarcode('7891000100104')).toEqual({ ok: false, reason: 'invalid' });
    expect(checkBarcode('123')).toEqual({ ok: false, reason: 'invalid' });
    expect(checkBarcode('2000123000008')).toEqual({ ok: false, reason: 'store_code' });
  });
});
