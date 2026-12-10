import { describe, expect, it, vi } from 'vitest';
import { AppError } from './errors.ts';
import { fetchSefazPeHtml } from './sefaz-pe.ts';

const redirect = (location: string) => new Response(null, { status: 301, headers: { location } });

describe('fetchSefazPeHtml', () => {
  it('segue o redirecionamento http → https:444 da SEFAZ-PE', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(redirect('https://nfce.sefaz.pe.gov.br:444/nfce/consulta?p=1'))
      .mockResolvedValueOnce(
        new Response('<html>Nota</html>', { headers: { 'content-type': 'text/html; charset=UTF-8' } }),
      );
    const html = await fetchSefazPeHtml(
      new URL('http://nfce.sefaz.pe.gov.br/nfce/consulta?p=1'),
      fetchImpl as unknown as typeof fetch,
    );
    expect(html).toBe('<html>Nota</html>');
    expect(String(fetchImpl.mock.calls[1][0])).toBe('https://nfce.sefaz.pe.gov.br:444/nfce/consulta?p=1');
  });

  it('não segue redirecionamento para fora da SEFAZ-PE', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(redirect('http://169.254.169.254/latest/meta-data'));
    await expect(
      fetchSefazPeHtml(new URL('http://nfce.sefaz.pe.gov.br/nfce/consulta?p=1'), fetchImpl as unknown as typeof fetch),
    ).rejects.toBeInstanceOf(AppError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('decodifica ISO-8859-1', async () => {
    const latin1 = new Uint8Array([0x45, 0x4d, 0x49, 0x53, 0x53, 0xc3, 0x4f]); // "EMISSÃO" em ISO-8859-1
    const fetchImpl = vi.fn().mockResolvedValueOnce(
      new Response(latin1, { headers: { 'content-type': 'text/html; charset=iso-8859-1' } }),
    );
    const html = await fetchSefazPeHtml(new URL('https://nfce.sefaz.pe.gov.br/x'), fetchImpl as unknown as typeof fetch);
    expect(html).toBe('EMISSÃO');
  });
});
