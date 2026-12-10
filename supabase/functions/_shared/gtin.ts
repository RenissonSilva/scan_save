/**
 * Devolve o código de barras (GTIN-8/12/13/14) se `code` for um GTIN válido.
 * No cupom o campo "Código" às vezes é o EAN, às vezes um código interno da loja.
 */
export function normalizeGtin(code: string | null | undefined): string | null {
  if (!code) return null;
  const digits = code.replace(/\D/g, '');
  if (![8, 12, 13, 14].includes(digits.length)) return null;
  if (/^0+$/.test(digits)) return null;
  return hasValidCheckDigit(digits) ? digits : null;
}

function hasValidCheckDigit(digits: string): boolean {
  const body = digits.slice(0, -1);
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    // Da direita para a esquerda, pesos 3,1,3,1...
    const digit = Number(body[body.length - 1 - i]);
    sum += digit * (i % 2 === 0 ? 3 : 1);
  }
  const check = (10 - (sum % 10)) % 10;
  return check === Number(digits[digits.length - 1]);
}
