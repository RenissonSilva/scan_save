import { FunctionsHttpError } from '@supabase/supabase-js';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { startOfMonth } from './format';
import { supabase } from './supabase';
import type { ItemWithBest, Offer, ProductLookup, Receipt, ReceiptItem } from './types';

const POLL_MS = 3000;

const BEST_OFFERS =
  'best_exact:item_offers!receipt_items_best_exact_fk(*), best_any:item_offers!receipt_items_best_any_fk(*)';

export const isComparing = (r: Pick<Receipt, 'status'> | null | undefined) =>
  r?.status === 'pending' || r?.status === 'comparing';

export const keys = {
  receipts: ['receipts'] as const,
  receipt: (id: string) => ['receipt', id] as const,
  item: (id: string) => ['item', id] as const,
  monthItems: ['month-items'] as const,
  product: (gtin: string) => ['product', gtin] as const,
};

/** Converte numeric do Postgres (pode vir como string) em number. */
function nums<T extends object>(row: T, fields: (keyof T)[]): T {
  const copy = { ...row };
  for (const f of fields) if (copy[f] != null) (copy[f] as unknown) = Number(copy[f]);
  return copy;
}

const receiptNums = (r: Receipt) =>
  nums(r, ['total_amount', 'savings_exact', 'savings_any']);
const itemNums = <T extends ReceiptItem>(i: T) =>
  nums(i, ['quantity', 'unit_price', 'total_price', 'savings_exact', 'savings_any']);
const offerNums = (o: Offer | null) =>
  o && nums(o, ['price', 'shipping', 'units_equivalent', 'unit_cost']);

function withBest(row: ItemWithBest): ItemWithBest {
  return { ...itemNums(row), best_exact: offerNums(row.best_exact), best_any: offerNums(row.best_any) };
}

// Leitura ---------------------------------------------------------------------

export function useReceipts() {
  return useQuery({
    queryKey: keys.receipts,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('receipts')
        .select('*')
        .order('issued_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data as Receipt[]).map(receiptNums);
    },
    refetchInterval: (q) => (q.state.data?.some(isComparing) ? POLL_MS : false),
  });
}

export interface ReceiptDetail {
  receipt: Receipt;
  items: ItemWithBest[];
}

export function useReceipt(id: string) {
  return useQuery({
    queryKey: keys.receipt(id),
    queryFn: async (): Promise<ReceiptDetail> => {
      const [receipt, items] = await Promise.all([
        supabase.from('receipts').select('*').eq('id', id).single(),
        supabase.from('receipt_items').select(`*, ${BEST_OFFERS}`).eq('receipt_id', id).order('position'),
      ]);
      if (receipt.error) throw receipt.error;
      if (items.error) throw items.error;
      return { receipt: receiptNums(receipt.data as Receipt), items: (items.data as ItemWithBest[]).map(withBest) };
    },
    refetchInterval: (q) => (isComparing(q.state.data?.receipt) ? POLL_MS : false),
  });
}

export interface ItemDetail {
  item: ReceiptItem;
  receipt: Pick<Receipt, 'id' | 'store_name' | 'issued_at'>;
  offers: Offer[];
}

export function useItem(id: string) {
  return useQuery({
    queryKey: keys.item(id),
    queryFn: async (): Promise<ItemDetail> => {
      const { data, error } = await supabase
        .from('receipt_items')
        .select('*, receipt:receipts(id, store_name, issued_at), offers:item_offers!item_offers_item_id_fkey(*)')
        .eq('id', id)
        .single();
      if (error) throw error;
      const row = data as ReceiptItem & { receipt: ItemDetail['receipt']; offers: Offer[] };
      const { receipt, offers, ...item } = row;
      return {
        item: itemNums(item),
        receipt,
        offers: offers.map((o) => offerNums(o)!).sort((a, b) => a.unit_cost - b.unit_cost),
      };
    },
  });
}

export type MonthItem = ItemWithBest & { receipt: Pick<Receipt, 'id' | 'store_name' | 'issued_at'> };

/** Itens com economia nas notas do mês atual (aba Economia). */
export function useMonthItems() {
  return useQuery({
    queryKey: keys.monthItems,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('receipt_items')
        .select(`*, ${BEST_OFFERS}, receipt:receipts!inner(id, store_name, issued_at)`)
        .gte('receipt.issued_at', startOfMonth(new Date()).toISOString())
        .gt('savings_any', 0);
      if (error) throw error;
      return (data as MonthItem[]).map((row) => ({ ...withBest(row), receipt: row.receipt }));
    },
  });
}

// Escrita (Edge Functions) ------------------------------------------------------

/** Mensagem amigável a partir do erro de uma Edge Function. */
async function functionError(error: unknown): Promise<Error> {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = await error.context.json();
      if (typeof body?.message === 'string') return new Error(body.message);
    } catch {
      // corpo não era JSON
    }
  }
  return new Error('Sem conexão com o servidor. Verifique a internet e tente de novo.');
}

export interface ImportResult {
  receipt_id: string;
  store_name: string;
  items_count: number;
  existing: boolean;
}

/**
 * Ofertas online de um produto escaneado na prateleira. O servidor procura primeiro no
 * cache de produtos já pesquisados e só busca na API de preços quando não acha.
 */
export function useProductLookup(gtin: string) {
  return useQuery({
    queryKey: keys.product(gtin),
    queryFn: async (): Promise<ProductLookup> => {
      const { data, error } = await supabase.functions.invoke<ProductLookup>('lookup-product', { body: { gtin } });
      if (error) throw await functionError(error);
      return data!;
    },
    // Uma busca nova pode gastar créditos da API: sem nova tentativa automática, e o resultado vale por 10 min.
    retry: false,
    staleTime: 10 * 60_000,
  });
}

export function useImportReceipt() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (url: string): Promise<ImportResult> => {
      const { data, error } = await supabase.functions.invoke<ImportResult>('import-receipt', { body: { url } });
      if (error) throw await functionError(error);
      return data!;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.receipts });
      qc.invalidateQueries({ queryKey: keys.monthItems });
    },
  });
}

export function useRefreshPrices(receiptId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.functions.invoke('compare-prices', { body: { receipt_id: receiptId } });
      if (error) throw await functionError(error);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.receipt(receiptId) });
      qc.invalidateQueries({ queryKey: keys.receipts });
    },
  });
}

export function useDeleteReceipt() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('receipts').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.receipts });
      qc.invalidateQueries({ queryKey: keys.monthItems });
    },
  });
}
