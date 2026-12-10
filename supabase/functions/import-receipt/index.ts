/**
 * POST /import-receipt  { url: string }
 *
 * Lê a NFC-e no portal da SEFAZ-PE a partir do link do QR Code, grava a nota e os
 * itens, e começa a comparação de preços em segundo plano.
 * Resposta: { receipt_id, store_name, items_count, existing }
 */
import { parseDanfeHtml } from '../_shared/danfe-parser.ts';
import { runInBackground } from '../_shared/background.ts';
import { adminClient, requireUser } from '../_shared/db.ts';
import { AppError } from '../_shared/errors.ts';
import { handler, json, readJson } from '../_shared/http.ts';
import { NFCE_LINK_MESSAGES, parseNfceLink } from '../_shared/nfce.ts';
import { runComparison } from '../_shared/run-comparison.ts';
import { fetchSefazPeHtml } from '../_shared/sefaz-pe.ts';

Deno.serve(handler(async (req) => {
  const admin = adminClient();
  const userId = await requireUser(req, admin);
  const { url } = await readJson<{ url?: unknown }>(req);
  if (typeof url !== 'string' || url.length > 2048) {
    throw new AppError('bad_request', 'Envie o link do QR Code da nota.', 400);
  }

  const link = parseNfceLink(url);
  if (!link.ok) throw new AppError(link.reason, NFCE_LINK_MESSAGES[link.reason], 422);

  const existing = await admin
    .from('receipts')
    .select('id, store_name, items_count')
    .eq('user_id', userId)
    .eq('access_key', link.accessKey)
    .maybeSingle();
  if (existing.data) {
    return json({
      receipt_id: existing.data.id,
      store_name: existing.data.store_name,
      items_count: existing.data.items_count,
      existing: true,
    });
  }

  const html = await fetchSefazPeHtml(link.url);
  const parsed = parseDanfeHtml(html);
  if (!parsed.ok) throw new AppError('sefaz_no_items', parsed.message, 422);
  const r = parsed.receipt;

  const { data: receipt, error } = await admin
    .from('receipts')
    .insert({
      user_id: userId,
      access_key: link.accessKey,
      state: 'PE',
      source_url: link.url.toString(),
      store_name: r.storeName,
      store_cnpj: r.storeCnpj,
      store_address: r.storeAddress,
      number: r.number,
      series: r.series,
      issued_at: r.issuedAt ?? new Date().toISOString(),
      items_count: r.itemsCount,
      total_amount: r.totalAmount,
      status: 'pending',
    })
    .select('id')
    .single();
  if (error) {
    // Mesma nota importada ao mesmo tempo em dois pedidos
    if (error.code === '23505') throw new AppError('duplicate', 'Essa nota já está sendo importada.', 409);
    throw error;
  }

  const items = await admin.from('receipt_items').insert(
    r.items.map((it) => ({
      receipt_id: receipt.id,
      user_id: userId,
      position: it.position,
      description: it.description,
      code: it.code,
      gtin: it.gtin,
      quantity: it.quantity,
      unit: it.unit,
      unit_price: it.unitPrice,
      total_price: it.totalPrice,
    })),
  );
  if (items.error) {
    await admin.from('receipts').delete().eq('id', receipt.id);
    throw items.error;
  }

  runInBackground(runComparison(admin, receipt.id, userId));

  return json({ receipt_id: receipt.id, store_name: r.storeName, items_count: r.itemsCount, existing: false }, 201);
}));
