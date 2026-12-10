import { AppError } from './errors.ts';
import { isAllowedSefazPeUrl } from './nfce.ts';

const MAX_REDIRECTS = 4;
const MAX_BYTES = 3_000_000;
const TIMEOUT_MS = 20_000;

/**
 * Baixa a página da NFC-e no portal da SEFAZ-PE. Segue redirecionamentos só
 * para hosts da SEFAZ-PE (o QR aponta para http:80, que redireciona para https:444).
 */
export async function fetchSefazPeHtml(url: URL, fetchImpl: typeof fetch = fetch): Promise<string> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!isAllowedSefazPeUrl(current)) {
      throw new AppError('sefaz_redirect_blocked', 'A SEFAZ-PE redirecionou para um endereço inesperado.', 502);
    }

    let res: Response;
    try {
      res = await fetchImpl(current, {
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Mobile) SaveScan/1.0',
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'pt-BR,pt;q=0.9',
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new AppError('sefaz_unreachable', 'Não conseguimos falar com a SEFAZ-PE agora. Tente de novo em instantes.', 504);
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      await res.body?.cancel();
      if (!location) break;
      current = new URL(location, current);
      continue;
    }

    if (!res.ok) {
      await res.body?.cancel();
      throw new AppError('sefaz_error', `A SEFAZ-PE respondeu com erro (${res.status}). Tente de novo mais tarde.`, 502);
    }

    const buffer = await res.arrayBuffer();
    if (buffer.byteLength > MAX_BYTES) {
      throw new AppError('sefaz_too_large', 'A resposta da SEFAZ-PE veio grande demais.', 502);
    }
    const charset = /charset=([\w-]+)/i.exec(res.headers.get('content-type') ?? '')?.[1] ?? 'utf-8';
    try {
      return new TextDecoder(charset).decode(buffer);
    } catch {
      return new TextDecoder('utf-8').decode(buffer);
    }
  }
  throw new AppError('sefaz_redirect_loop', 'A SEFAZ-PE redirecionou vezes demais.', 502);
}
