-- Produto escaneado na prateleira (função lookup-product): acha pelo código de barras a
-- descrição de um cupom já importado e o último preço que o usuário pagou.
create index receipt_items_gtin_idx on public.receipt_items (gtin) where gtin is not null;
