/**
 * Chave de acesso e links de consulta da NFC-e.
 *
 * Chave (44 dígitos): cUF(2) AAMM(4) CNPJ(14) modelo(2) série(3) número(9)
 * tpEmis(1) código(8) DV(1). NFC-e é o modelo 65; Pernambuco é a UF 26.
 */

export const UF_PERNAMBUCO = '26';
export const MODELO_NFCE = '65';

const SEFAZ_PE_HOSTS = new Set(['nfce.sefaz.pe.gov.br', 'www.sefaz.pe.gov.br', 'sefaz.pe.gov.br']);
const SEFAZ_PE_PORTS = new Set(['', '80', '443', '444']);

export interface AccessKeyInfo {
  uf: string;
  year: number;
  month: number;
  cnpj: string;
  model: string;
  series: string;
  number: string;
}

export function isValidAccessKey(key: string): boolean {
  if (!/^\d{44}$/.test(key)) return false;
  let sum = 0;
  let weight = 2;
  for (let i = 42; i >= 0; i--) {
    sum += Number(key[i]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const rest = sum % 11;
  const dv = rest < 2 ? 0 : 11 - rest;
  return dv === Number(key[43]);
}

export function accessKeyInfo(key: string): AccessKeyInfo {
  return {
    uf: key.slice(0, 2),
    year: 2000 + Number(key.slice(2, 4)),
    month: Number(key.slice(4, 6)),
    cnpj: key.slice(6, 20),
    model: key.slice(20, 22),
    series: key.slice(22, 25),
    number: key.slice(25, 34),
  };
}

export function isAllowedSefazPeUrl(url: URL): boolean {
  return (
    (url.protocol === 'https:' || url.protocol === 'http:') &&
    SEFAZ_PE_HOSTS.has(url.hostname.toLowerCase()) &&
    SEFAZ_PE_PORTS.has(url.port) &&
    url.username === '' &&
    url.password === ''
  );
}

export type NfceLinkResult =
  | { ok: true; url: URL; accessKey: string }
  | {
    ok: false;
    reason: 'not_url' | 'no_key' | 'invalid_key' | 'not_nfce' | 'other_state' | 'not_sefaz_pe';
  };

/** Valida o conteúdo de um QR Code de NFC-e de Pernambuco. */
export function parseNfceLink(text: string): NfceLinkResult {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return { ok: false, reason: 'not_url' };
  }

  const params = url.searchParams;
  const candidate = params.get('p') ?? params.get('chNFe') ?? params.get('chave') ?? '';
  const match = /\d{44}/.exec(candidate.replace(/\s/g, ''));
  if (!match) return { ok: false, reason: 'no_key' };

  const accessKey = match[0];
  if (!isValidAccessKey(accessKey)) return { ok: false, reason: 'invalid_key' };

  const info = accessKeyInfo(accessKey);
  if (info.model !== MODELO_NFCE) return { ok: false, reason: 'not_nfce' };
  if (info.uf !== UF_PERNAMBUCO) return { ok: false, reason: 'other_state' };
  if (!isAllowedSefazPeUrl(url)) return { ok: false, reason: 'not_sefaz_pe' };

  return { ok: true, url, accessKey };
}

export const NFCE_LINK_MESSAGES: Record<Exclude<NfceLinkResult, { ok: true }>['reason'], string> = {
  not_url: 'Esse QR Code não é o link de uma nota fiscal.',
  no_key: 'Não encontramos a chave de acesso nesse QR Code.',
  invalid_key: 'A chave de acesso dessa nota é inválida.',
  not_nfce: 'Esse QR Code não é de uma NFC-e (cupom fiscal eletrônico).',
  other_state: 'Por enquanto o Save Scan lê só notas de Pernambuco.',
  not_sefaz_pe: 'Esse link não é do portal da SEFAZ-PE.',
};
