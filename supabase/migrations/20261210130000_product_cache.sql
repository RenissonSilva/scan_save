-- Cache por produto, compartilhado entre todos os usuários.
--
-- Guarda a identificação do produto e as ofertas já classificadas (mesmo produto /
-- similar), sem o preço pago, que muda de nota para nota. Enquanto a entrada tiver
-- menos de PRICE_CACHE_DAYS (padrão 30), qualquer nota com o mesmo produto usa o
-- cache: nenhuma busca na SerpApi e nenhuma chamada ao Claude.
--
-- key: 'gtin:<código de barras>' ou 'desc:<descrição do cupom normalizada>'.
-- Só as Edge Functions (service role) acessam.
create table public.product_cache (
  key text primary key,
  normalized jsonb not null,
  offers jsonb not null default '[]'::jsonb,
  matcher text not null,
  fetched_at timestamptz not null default now()
);

alter table public.product_cache enable row level security;
revoke all on public.product_cache from anon, authenticated;
