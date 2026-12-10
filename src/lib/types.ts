/** Linhas das tabelas do Supabase (ver supabase/migrations). */

export type ReceiptStatus = 'pending' | 'comparing' | 'done' | 'error';
export type MatchStatus = 'pending' | 'not_eligible' | 'no_offers' | 'compared';
export type Store = 'amazon' | 'shopee';

export interface Receipt {
  id: string;
  access_key: string;
  store_name: string;
  store_cnpj: string | null;
  store_address: string | null;
  number: string | null;
  series: string | null;
  issued_at: string;
  items_count: number;
  total_amount: number;
  status: ReceiptStatus;
  status_detail: string | null;
  compared_at: string | null;
  savings_exact: number;
  savings_any: number;
  cheaper_exact_count: number;
  cheaper_any_count: number;
  created_at: string;
}

export interface Offer {
  id: string;
  item_id: string;
  match: 'exact' | 'similar';
  store: Store;
  title: string;
  url: string;
  thumbnail: string | null;
  delivery: string | null;
  price: number;
  shipping: number | null;
  units_equivalent: number;
  unit_cost: number;
  fetched_at: string;
}

export interface ReceiptItem {
  id: string;
  receipt_id: string;
  position: number;
  description: string;
  gtin: string | null;
  quantity: number;
  unit: string;
  unit_price: number;
  total_price: number;
  display_name: string | null;
  brand: string | null;
  generic_name: string | null;
  size_label: string | null;
  match_status: MatchStatus;
  best_exact_offer_id: string | null;
  best_any_offer_id: string | null;
  savings_exact: number;
  savings_any: number;
}

export interface ItemWithBest extends ReceiptItem {
  best_exact: Offer | null;
  best_any: Offer | null;
}

export type CompareMode = 'exact' | 'any';
