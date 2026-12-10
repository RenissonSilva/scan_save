import { describe, expect, it } from 'vitest';
import { brl, fetchedWhen, fullDate, monthTitle, percent, quantity, quantityLine, saving, shippingLabel } from './format';

describe('format', () => {
  it('formata reais no padrão brasileiro', () => {
    expect(brl(24.9)).toBe('R$ 24,90');
    expect(brl(1234.5)).toBe('R$ 1.234,50');
    expect(brl(948.2)).toBe('R$ 948,20');
    expect(brl(0)).toBe('R$ 0,00');
    expect(saving(5.41)).toBe('−R$ 5,41');
  });

  it('formata porcentagem, quantidade e linhas do cupom', () => {
    expect(percent(0.0912)).toBe('9,1%');
    expect(quantity(1.24)).toBe('1,24');
    expect(quantity(2)).toBe('2');
    expect(quantityLine(1.24, 'KG', 6.44)).toBe('1,24 kg × R$ 6,44');
    expect(quantityLine(1, 'UN', 24.9)).toBe('1 un × R$ 24,90');
  });

  it('descreve o frete e o mês', () => {
    expect(shippingLabel(0)).toBe('frete grátis');
    expect(shippingLabel(null)).toBe('frete não informado');
    expect(shippingLabel(4.99)).toBe('frete R$ 4,99 incluso');
    expect(monthTitle(new Date(2026, 11, 10))).toBe('Dezembro de 2026');
  });
});

describe('fetchedWhen', () => {
  it('um dia só mostra data e hora; datas diferentes (preço guardado) mostram o intervalo', () => {
    expect(fetchedWhen([])).toBeNull();
    expect(fetchedWhen(['2026-12-08T12:00:00Z', '2026-12-08T12:30:00Z'])).toMatch(/^em 08\/12\/2026 às \d{2}:30$/);
    expect(fetchedWhen(['2026-12-08T12:00:00Z', '2026-12-03T12:00:00Z'])).toBe('entre 03/12 e 08/12/2026');
    expect(fullDate('2026-12-08T12:00:00Z')).toBe('08/12/2026');
  });
});
