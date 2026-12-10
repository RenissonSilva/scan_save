/**
 * Código de barras lido pela câmera ou digitado, checado no aparelho para dar a resposta
 * na hora. Mesma regra da Edge Function (supabase/functions/_shared/gtin.ts).
 */

export type BarcodeCheck = { ok: true; gtin: string } | { ok: false; reason: 'invalid' | 'store_code' };

export const BARCODE_MESSAGES: Record<Exclude<BarcodeCheck, { ok: true }>['reason'], string> = {
  invalid: 'Esse código de barras não é válido. Tente escanear de novo, mais de perto.',
  store_code: 'Esse é um código interno do mercado (etiqueta de balança). Escaneie o código de barras da embalagem.',
};

export function checkBarcode(text: string): BarcodeCheck {
  const digits = text.replace(/\D/g, '');
  if (![8, 12, 13, 14].includes(digits.length) || /^0+$/.test(digits) || !hasValidCheckDigit(digits)) {
    return { ok: false, reason: 'invalid' };
  }
  // Sem zeros à esquerda: o mesmo produto lido como EAN-13, UPC-A ou GTIN-14.
  const gtin = digits.replace(/^0+(?=\d{8})/, '');
  if (gtin.length === 13 && gtin.startsWith('2')) return { ok: false, reason: 'store_code' };
  return { ok: true, gtin };
}

function hasValidCheckDigit(digits: string): boolean {
  const body = digits.slice(0, -1);
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    // Da direita para a esquerda, pesos 3,1,3,1...
    sum += Number(body[body.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10 === Number(digits[digits.length - 1]);
}
