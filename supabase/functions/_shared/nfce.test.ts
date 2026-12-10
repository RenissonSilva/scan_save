import { describe, expect, it } from 'vitest';
import { accessKeyInfo, isAllowedSefazPeUrl, isValidAccessKey, parseNfceLink } from './nfce.ts';

/** Calcula o DV (módulo 11) para montar chaves de teste. */
function withDv(body43: string): string {
  let sum = 0;
  let weight = 2;
  for (let i = 42; i >= 0; i--) {
    sum += Number(body43[i]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const rest = sum % 11;
  return body43 + (rest < 2 ? 0 : 11 - rest);
}

const PE_KEY = '26261212345678000190650010000048121123456789';
const SP_KEY = withDv('35261212345678000190650010000048121123456789'.slice(0, 43));
const NFE_KEY = withDv('26261212345678000190550010000048121123456789'.slice(0, 43));

describe('chave de acesso', () => {
  it('valida o dígito verificador', () => {
    expect(isValidAccessKey(PE_KEY)).toBe(true);
    expect(isValidAccessKey(PE_KEY.slice(0, 43) + '0')).toBe(false);
    expect(isValidAccessKey('123')).toBe(false);
  });

  it('extrai UF, modelo, série e número', () => {
    expect(accessKeyInfo(PE_KEY)).toEqual({
      uf: '26',
      year: 2026,
      month: 12,
      cnpj: '12345678000190',
      model: '65',
      series: '001',
      number: '000004812',
    });
  });
});

describe('parseNfceLink', () => {
  it('aceita o link do QR Code v2 da SEFAZ-PE', () => {
    const result = parseNfceLink(`http://nfce.sefaz.pe.gov.br/nfce/consulta?p=${PE_KEY}|2|1|1|ABCDEF0123`);
    expect(result).toMatchObject({ ok: true, accessKey: PE_KEY });
  });

  it('aceita o link com | codificado e espaços em volta', () => {
    const result = parseNfceLink(`  https://nfce.sefaz.pe.gov.br:444/nfce/consulta?p=${PE_KEY}%7C2%7C1%7C1%7CABC \n`);
    expect(result).toMatchObject({ ok: true, accessKey: PE_KEY });
  });

  it('recusa outros estados, NF-e e links que não são da SEFAZ-PE', () => {
    expect(parseNfceLink(`https://www.nfce.fazenda.sp.gov.br/qrcode?p=${SP_KEY}|2|1|1|X`)).toEqual({
      ok: false,
      reason: 'other_state',
    });
    expect(parseNfceLink(`http://nfce.sefaz.pe.gov.br/nfce/consulta?p=${NFE_KEY}|2|1`)).toEqual({
      ok: false,
      reason: 'not_nfce',
    });
    expect(parseNfceLink(`https://evil.example.com/nfce/consulta?p=${PE_KEY}|2|1|1|X`)).toEqual({
      ok: false,
      reason: 'not_sefaz_pe',
    });
    expect(parseNfceLink('não é um link')).toEqual({ ok: false, reason: 'not_url' });
    expect(parseNfceLink('http://nfce.sefaz.pe.gov.br/nfce/consulta?p=123')).toEqual({ ok: false, reason: 'no_key' });
  });

  it('só libera hosts e portas da SEFAZ-PE', () => {
    expect(isAllowedSefazPeUrl(new URL('https://nfce.sefaz.pe.gov.br:444/nfce/consulta'))).toBe(true);
    expect(isAllowedSefazPeUrl(new URL('http://www.sefaz.pe.gov.br/nfce/consulta'))).toBe(true);
    expect(isAllowedSefazPeUrl(new URL('https://nfce.sefaz.pe.gov.br:8080/'))).toBe(false);
    expect(isAllowedSefazPeUrl(new URL('https://nfce.sefaz.pe.gov.br.evil.com/'))).toBe(false);
    expect(isAllowedSefazPeUrl(new URL('file:///etc/passwd'))).toBe(false);
    expect(isAllowedSefazPeUrl(new URL('https://user:pw@nfce.sefaz.pe.gov.br/'))).toBe(false);
  });
});
