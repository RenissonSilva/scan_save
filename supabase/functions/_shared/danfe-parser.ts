/**
 * Lê a página de consulta da NFC-e (DANFE NFC-e, layout padrão do portal da
 * SEFAZ usado em PE: #tabResult, .txtTit, .Rqtd, .RUN, .RvlUnit, .valor,
 * #totalNota, #infos).
 */
import { load } from 'cheerio/slim';
import { normalizeGtin } from './gtin.ts';
import { parseBrNumber, round2 } from './money.ts';

export interface ParsedItem {
  position: number;
  description: string;
  code: string | null;
  gtin: string | null;
  quantity: number;
  unit: string;
  unitPrice: number;
  totalPrice: number;
}

export interface ParsedReceipt {
  storeName: string;
  storeCnpj: string | null;
  storeAddress: string | null;
  number: string | null;
  series: string | null;
  /** ISO 8601 com fuso (PE: -03:00). */
  issuedAt: string | null;
  accessKey: string | null;
  itemsCount: number;
  totalAmount: number;
  items: ParsedItem[];
}

export type DanfeParseResult =
  | { ok: true; receipt: ParsedReceipt }
  | { ok: false; message: string };

const clean = (s: string) => s.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

/** "Qtde.:1,245" → "1,245"; "UN: KG" → "KG". */
const afterLabel = (s: string) => clean(s.includes(':') ? s.slice(s.lastIndexOf(':') + 1) : s);

export function parseDanfeHtml(html: string): DanfeParseResult {
  const $ = load(html);

  const sefazError = clean($('.avisoErro, .erroTxt, #erro').first().text());
  const rows = $('#tabResult tr').toArray();

  const items: ParsedItem[] = [];
  for (const row of rows) {
    const $row = $(row);
    const description = clean($row.find('.txtTit').first().text());
    if (!description) continue;

    const codeText = clean($row.find('.RCod').first().text());
    const code = /(\d[\d\s]*)/.exec(codeText)?.[1].replace(/\s/g, '') ?? null;
    const quantity = parseBrNumber(afterLabel($row.find('.Rqtd').first().text()));
    const unit = afterLabel($row.find('.RUN').first().text()).toUpperCase() || 'UN';
    let unitPrice = parseBrNumber(afterLabel($row.find('.RvlUnit').first().text()));
    let totalPrice = parseBrNumber($row.find('.valor').first().text());

    if (quantity == null || quantity <= 0) continue;
    if (totalPrice == null && unitPrice != null) totalPrice = round2(unitPrice * quantity);
    if (unitPrice == null && totalPrice != null) unitPrice = totalPrice / quantity;
    if (unitPrice == null || totalPrice == null) continue;

    items.push({
      position: items.length + 1,
      description,
      code,
      gtin: normalizeGtin(code),
      quantity,
      unit,
      unitPrice,
      totalPrice,
    });
  }

  if (items.length === 0) {
    return {
      ok: false,
      message: sefazError ||
        'A SEFAZ não devolveu os itens dessa nota. Tente de novo em alguns minutos.',
    };
  }

  // Cabeçalho: nome, CNPJ e endereço do emitente
  const storeName = clean($('.txtTopo').first().text()) || 'Estabelecimento';
  const headerTexts = $('.txtCenter .text').toArray().map((el) => clean($(el).text()));
  const cnpjLine = headerTexts.find((t) => /CNPJ/i.test(t));
  const storeCnpj = cnpjLine ? /(\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2})/.exec(cnpjLine)?.[1] ?? null : null;
  const addressLine = headerTexts.find((t) => t && !/CNPJ|Inscri/i.test(t));
  const storeAddress = addressLine
    ? addressLine.split(',').map((p) => p.trim()).filter(Boolean).join(', ')
    : null;

  // Totais
  const totals = new Map<string, number>();
  $('#totalNota [id=linhaTotal]').each((_, el) => {
    const label = clean($(el).find('label').first().text()).toLowerCase();
    const value = parseBrNumber($(el).find('.totalNumb').first().text());
    if (label && value != null && !totals.has(label)) totals.set(label, value);
  });
  const totalFor = (needle: RegExp) => {
    for (const [label, value] of totals) if (needle.test(label)) return value;
    return null;
  };
  const itemsSum = round2(items.reduce((acc, it) => acc + it.totalPrice, 0));
  const totalAmount = totalFor(/valor a pagar/) ?? totalFor(/valor total/) ?? itemsSum;
  const itemsCount = items.length;

  // Informações gerais: número, série, emissão e chave
  const infos = clean($('#infos').text() || $('body').text());
  const number = /N[úu]mero:\s*(\d+)/i.exec(infos)?.[1] ?? null;
  const series = /S[ée]rie:\s*(\d+)/i.exec(infos)?.[1] ?? null;
  const emission = /Emiss[ãa]o:\s*(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}:\d{2}:\d{2})\s*([+-]\d{2}:\d{2})?/i.exec(
    infos,
  );
  const issuedAt = emission
    ? `${emission[3]}-${emission[2]}-${emission[1]}T${emission[4]}${emission[5] ?? '-03:00'}`
    : null;
  const keyDigits = clean($('.chave').first().text()).replace(/\D/g, '');
  const accessKey = keyDigits.length === 44 ? keyDigits : null;

  return {
    ok: true,
    receipt: {
      storeName,
      storeCnpj,
      storeAddress,
      number,
      series,
      issuedAt,
      accessKey,
      itemsCount,
      totalAmount,
      items,
    },
  };
}
