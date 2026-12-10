-- Save Scan: notas fiscais (NFC-e), itens e ofertas online.
--
-- Escrita só pelas Edge Functions (service role): o app lê e apaga, mas não
-- insere nem altera, para que uma nota sempre corresponda ao que a SEFAZ devolveu.

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  access_key text not null check (access_key ~ '^[0-9]{44}$'),
  state text not null default 'PE',
  source_url text not null,
  store_name text not null,
  store_cnpj text,
  store_address text,
  number text,
  series text,
  issued_at timestamptz not null default now(),
  items_count integer not null default 0,
  total_amount numeric(12, 2) not null,
  -- pending: aguardando comparação · comparing: buscando preços · done · error
  status text not null default 'pending'
    check (status in ('pending', 'comparing', 'done', 'error')),
  status_detail text,
  comparing_started_at timestamptz,
  compared_at timestamptz,
  savings_exact numeric(12, 2) not null default 0,
  savings_any numeric(12, 2) not null default 0,
  cheaper_exact_count integer not null default 0,
  cheaper_any_count integer not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, access_key)
);

create index receipts_user_issued_idx on public.receipts (user_id, issued_at desc);

create table public.receipt_items (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.receipts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  position integer not null,
  -- Como veio impresso no cupom
  description text not null,
  code text,
  gtin text,
  quantity numeric(12, 4) not null,
  unit text not null,
  unit_price numeric(12, 4) not null,
  total_price numeric(12, 2) not null,
  -- Preenchido na comparação
  display_name text,
  brand text,
  generic_name text,
  size_label text,
  -- pending · not_eligible (ex.: hortifrúti a granel) · no_offers · compared
  match_status text not null default 'pending'
    check (match_status in ('pending', 'not_eligible', 'no_offers', 'compared')),
  best_exact_offer_id uuid,
  best_any_offer_id uuid,
  savings_exact numeric(12, 2) not null default 0,
  savings_any numeric(12, 2) not null default 0,
  unique (receipt_id, position)
);

create index receipt_items_receipt_idx on public.receipt_items (receipt_id, position);
create index receipt_items_user_idx on public.receipt_items (user_id);

create table public.item_offers (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.receipt_items (id) on delete cascade,
  receipt_id uuid not null references public.receipts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- exact: mesmo produto · similar: mesmo tipo e tamanho, outra marca
  match text not null check (match in ('exact', 'similar')),
  store text not null check (store in ('amazon', 'shopee')),
  title text not null,
  url text not null,
  thumbnail text,
  delivery text,
  price numeric(12, 2) not null,
  shipping numeric(12, 2),
  -- Quantas unidades do item comprado o anúncio equivale (kit com 3 = 3; 1 kg no lugar de 500 g = 2)
  units_equivalent numeric(8, 3) not null default 1,
  -- (preço + frete) / units_equivalent: comparável com receipt_items.unit_price
  unit_cost numeric(12, 4) not null,
  source text not null,
  fetched_at timestamptz not null default now()
);

create index item_offers_item_idx on public.item_offers (item_id, unit_cost);
create index item_offers_receipt_idx on public.item_offers (receipt_id);

alter table public.receipt_items
  add constraint receipt_items_best_exact_fk
    foreign key (best_exact_offer_id) references public.item_offers (id) on delete set null,
  add constraint receipt_items_best_any_fk
    foreign key (best_any_offer_id) references public.item_offers (id) on delete set null;

-- Cache das buscas pagas (SerpApi), compartilhado entre usuários. Só a service role acessa.
create table public.search_cache (
  key text primary key,
  engine text not null,
  query text not null,
  results jsonb not null,
  fetched_at timestamptz not null default now()
);

-- RLS ------------------------------------------------------------------------

alter table public.receipts enable row level security;
alter table public.receipt_items enable row level security;
alter table public.item_offers enable row level security;
alter table public.search_cache enable row level security;

create policy "Dono lê suas notas" on public.receipts
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Dono apaga suas notas" on public.receipts
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "Dono lê seus itens" on public.receipt_items
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "Dono lê suas ofertas" on public.item_offers
  for select to authenticated using ((select auth.uid()) = user_id);

-- search_cache: sem políticas = nenhum acesso pelo app.

revoke insert, update on public.receipts, public.receipt_items, public.item_offers from anon, authenticated;
revoke all on public.search_cache from anon, authenticated;
