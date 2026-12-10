/**
 * Checagem rápida no aparelho para não chamar o servidor com qualquer QR Code.
 * A validação completa (estado, chave, host da SEFAZ) é feita na Edge Function.
 */
export function looksLikeNfceLink(text: string): boolean {
  const t = text.trim();
  return /^https?:\/\//i.test(t) && /\d{44}/.test(t.replace(/\s/g, ''));
}
