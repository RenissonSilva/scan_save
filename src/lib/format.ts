/** Formatação pt-BR sem depender do Intl do motor JS. */

const MONTHS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

function groupThousands(int: string): string {
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** 1234.5 → "R$ 1.234,50" */
export function brl(value: number): string {
  const n = Number(value) || 0;
  const sign = n < 0 ? '−' : '';
  const [int, dec] = Math.abs(n).toFixed(2).split('.');
  return `${sign}R$ ${groupThousands(int)},${dec}`;
}

/** 5.41 → "−R$ 5,41" (economia) */
export function saving(value: number): string {
  return `−${brl(Math.abs(value))}`;
}

/** 0.0912 → "9,1%" */
export function percent(ratio: number): string {
  return `${(Number.isFinite(ratio) ? ratio * 100 : 0).toFixed(1).replace('.', ',')}%`;
}

/** 1.24 → "1,24"; 2 → "2" */
export function quantity(value: number): string {
  const n = Number(value);
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000).replace('.', ',');
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "08/12" */
export function dayMonth(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
}

/** "08/12/2026 às 18:42" */
export function dateTime(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} às ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "08/12/2026" */
export function fullDate(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/**
 * Quando os preços foram consultados. Preços guardados de buscas anteriores (de qualquer
 * usuário) têm datas diferentes: "em 08/12/2026 às 18:42" ou "entre 03/12 e 08/12/2026".
 */
export function fetchedWhen(isoDates: string[]): string | null {
  const times = isoDates.map((iso) => new Date(iso).getTime()).filter(Number.isFinite).sort((a, b) => a - b);
  if (times.length === 0) return null;
  const first = new Date(times[0]).toISOString();
  const last = new Date(times[times.length - 1]).toISOString();
  return fullDate(first) === fullDate(last) ? `em ${dateTime(last)}` : `entre ${dayMonth(first)} e ${fullDate(last)}`;
}

/** "Dezembro de 2026" */
export function monthTitle(date: Date): string {
  const m = MONTHS[date.getMonth()];
  return `${m.charAt(0).toUpperCase()}${m.slice(1)} de ${date.getFullYear()}`;
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export const storeName = (store: 'amazon' | 'shopee') => (store === 'amazon' ? 'Amazon' : 'Shopee');

/** "1 un × R$ 24,90" · "1,24 kg × R$ 6,44" */
export function quantityLine(qty: number, unit: string, unitPrice: number): string {
  const u = unit.toUpperCase() === 'KG' ? 'kg' : 'un';
  return `${quantity(qty)} ${u} × ${brl(unitPrice)}`;
}

/** Frete de uma oferta, como aparece na lista. */
export function shippingLabel(shipping: number | null): string {
  if (shipping == null) return 'frete não informado';
  if (shipping === 0) return 'frete grátis';
  return `frete ${brl(shipping)} incluso`;
}
