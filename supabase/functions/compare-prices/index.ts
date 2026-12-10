/**
 * POST /compare-prices  { receipt_id: string }
 *
 * Refaz a comparação de preços de uma nota (botão "Atualizar preços" ou depois de um erro).
 * Produtos ainda no cache não geram busca; só os pendentes e os vencidos custam.
 * Sem itens pendentes há um intervalo mínimo entre comparações.
 */
import { runInBackground } from '../_shared/background.ts';
import { adminClient, requireUser } from '../_shared/db.ts';
import { AppError } from '../_shared/errors.ts';
import { handler, json, readJson } from '../_shared/http.ts';
import { runComparison } from '../_shared/run-comparison.ts';

const MIN_MINUTES_BETWEEN_COMPARISONS = 30;
const STALE_COMPARING_MINUTES = 6;

Deno.serve(handler(async (req) => {
  const admin = adminClient();
  const userId = await requireUser(req, admin);
  const { receipt_id } = await readJson<{ receipt_id?: unknown }>(req);
  if (typeof receipt_id !== 'string' || !/^[0-9a-f-]{36}$/i.test(receipt_id)) {
    throw new AppError('bad_request', 'Nota inválida.', 400);
  }

  const { data: receipt } = await admin
    .from('receipts')
    .select('id, status, status_detail, compared_at, comparing_started_at')
    .eq('id', receipt_id)
    .eq('user_id', userId)
    .maybeSingle();
  if (!receipt) throw new AppError('not_found', 'Nota não encontrada.', 404);

  const minutesSince = (iso: string | null) => (iso ? (Date.now() - new Date(iso).getTime()) / 60_000 : Infinity);

  if (receipt.status === 'comparing' && minutesSince(receipt.comparing_started_at) < STALE_COMPARING_MINUTES) {
    throw new AppError('busy', 'Já estamos comparando os preços dessa nota.', 409);
  }
  // Nota "done" com status_detail = itens pendentes ou comparação simplificada: pode tentar de novo na hora.
  const hasNotice = !!receipt.status_detail;
  if (receipt.status === 'done' && !hasNotice && minutesSince(receipt.compared_at) < MIN_MINUTES_BETWEEN_COMPARISONS) {
    throw new AppError(
      'too_soon',
      `Os preços foram atualizados há pouco. Tente de novo em ${MIN_MINUTES_BETWEEN_COMPARISONS} minutos.`,
      429,
    );
  }

  runInBackground(runComparison(admin, receipt.id, userId));
  return json({ receipt_id: receipt.id, status: 'comparing' }, 202);
}));
