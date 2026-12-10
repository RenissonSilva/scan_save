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

/** Sem zeros à esquerda (com ao menos 8 dígitos): o mesmo produto em EAN-13, UPC-A ou GTIN-14. */
export function canonicalGtin(gtin: string): string {
  return gtin.replace(/^0+(?=\d{8})/, '');
}

/**
 * GTIN-13 começando com 2 é de uso interno da loja (balança, etiqueta própria) e se
 * repete entre lojas com produtos diferentes: não identifica um produto.
 */
export function isStoreInternalGtin(gtin: string): boolean {
  const code = canonicalGtin(gtin);
  return code.length === 13 && code.startsWith('2');
}

/** Formas em que o mesmo código pode estar gravado: sem zeros à esquerda ou completado até 8, 12, 13 ou 14 dígitos. */
export function gtinVariants(gtin: string): string[] {
  const code = canonicalGtin(gtin);
  return [...new Set([code, ...[8, 12, 13, 14].filter((n) => n >= code.length).map((n) => code.padStart(n, '0'))])];
}
