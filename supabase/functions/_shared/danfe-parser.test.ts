import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseDanfeHtml } from './danfe-parser.ts';

const fixture = (name: string) => readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), 'utf-8');

describe('parseDanfeHtml', () => {
  it('lê emitente, itens, totais e informações da nota', () => {
    const result = parseDanfeHtml(fixture('sefaz-pe-nota.html'));
    if (!result.ok) throw new Error(result.message);
    const r = result.receipt;

    expect(r.storeName).toBe('SUPERMERCADO CENTRAL LTDA');
    expect(r.storeCnpj).toBe('12.345.678/0001-90');
    expect(r.storeAddress).toBe('AV BOA VIAGEM, 1000, BOA VIAGEM, RECIFE, PE');
    expect(r.number).toBe('4812');
    expect(r.series).toBe('1');
    expect(r.issuedAt).toBe('2026-12-08T18:42:10-03:00');
    expect(r.accessKey).toBe('26261212345678000190650010000048121123456789');
    expect(r.totalAmount).toBe(168);
    expect(r.itemsCount).toBe(4);

    expect(r.items).toEqual([
      {
        position: 1,
        description: 'CAFE PILAO TRAD VACUO 500G',
        code: '7896089011234',
        gtin: '7896089011234',
        quantity: 1,
        unit: 'UN',
        unitPrice: 24.9,
        totalPrice: 24.9,
      },
      {
        position: 2,
        description: 'SAB LIQ OMO LAV PERF 3L',
        code: '12345',
        gtin: null,
        quantity: 2,
        unit: 'UN',
        unitPrice: 54.9,
        totalPrice: 109.8,
      },
      {
        position: 3,
        description: 'BANANA PRATA KG',
        code: '2001',
        gtin: null,
        quantity: 1.24,
        unit: 'KG',
        unitPrice: 6.44,
        totalPrice: 7.99,
      },
      {
        position: 4,
        description: 'PAP HIG NEVE FD 12UN',
        code: '7891172422256',
        gtin: '7891172422256',
        quantity: 1,
        unit: 'PCT',
        unitPrice: 26.9,
        totalPrice: 26.9,
      },
    ]);
  });

  it('devolve a mensagem da SEFAZ quando a nota não existe (página real)', () => {
    const result = parseDanfeHtml(fixture('sefaz-pe-nota-nao-encontrada.html'));
    expect(result).toEqual({ ok: false, message: 'Nota não se encontra na basa da NFC-e' });
  });

  it('dá uma mensagem genérica para HTML sem itens', () => {
    const result = parseDanfeHtml('<html><body>manutenção</body></html>');
    expect(result.ok).toBe(false);
  });
});
