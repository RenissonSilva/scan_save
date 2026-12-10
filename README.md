# Save Scan

Escaneie o QR code da nota fiscal do mercado (NFC-e de Pernambuco) e veja quais
produtos sairiam mais baratos na Amazon ou na Shopee — o mesmo produto e
similares de outra marca — e quanto daria para economizar.

Ainda no mercado, escaneie o código de barras de um produto na prateleira e veja na
hora se ele sai mais barato ali ou na Amazon/Shopee.

## Como funciona

```
App (Expo)  ── QR / link ──▶  import-receipt  ──▶  SEFAZ-PE (página da NFC-e)
   ▲                              │ salva nota + itens
   │ lê (RLS)                     ▼
Supabase Postgres  ◀──  compare-prices / comparação em segundo plano
                                  │  SerpApi (Google Shopping / Amazon)
                                  │  Claude (identifica produto, marca, similares)

App ── código de barras ──▶  lookup-product  ──▶  1. product_cache (busca interna)
                                                 2. se não achou: SerpApi + Claude
```

- `src/app/` — telas (Expo Router). `src/lib/` — Supabase, consultas, formatação.
- `supabase/functions/import-receipt` — valida o link, baixa a página da SEFAZ-PE,
  extrai itens e dispara a comparação.
- `supabase/functions/compare-prices` — refaz a comparação de uma nota
  ("Atualizar preços").
- `supabase/functions/lookup-product` — produto escaneado na prateleira: devolve
  as ofertas online do código de barras e o último preço que o usuário pagou nas
  notas dele. O app compara com o preço da etiqueta digitado.
- `supabase/functions/_shared/` — leitor da NFC-e, busca de preços, comparação
  e testes.
- `supabase/migrations/` — tabelas e regras de acesso. O app só lê e apaga as
  notas do próprio usuário; só as funções gravam. O cache de preços
  (`product_cache`) é compartilhado e só as funções acessam.

A economia de um item é `(preço pago por unidade − (preço + frete) / unidades
equivalentes) × quantidade`. Itens vendidos a peso (frutas, carnes) não são
comparados.

## Configuração

Pré-requisitos: Node 20+, um projeto no [Supabase](https://supabase.com), uma
chave da [SerpApi](https://serpapi.com) (o plano grátis serve) e, opcional, uma
chave da API do Claude.

### 1. Supabase

1. **Dados do projeto.** No painel do projeto, clique em **Connect** (topo da
   página): ele mostra a *Project URL* (`https://<ref>.supabase.co`) e a chave
   *publishable* (`sb_publishable_...`). O `<ref>` é o trecho depois de
   `/project/` na URL do painel. Todas as chaves ficam em **Settings › API Keys**.
2. **App.** `cp .env.example .env` e preencha `EXPO_PUBLIC_SUPABASE_URL` e
   `EXPO_PUBLIC_SUPABASE_KEY` (a publishable; nunca a secret).
3. **CLI.** Na raiz do projeto:

   ```bash
   npx supabase login                          # abre o navegador
   npx supabase link --project-ref <ref>       # pede a senha do banco
   npx supabase db push --remote               # cria as tabelas (3 migrações)
   ```

   Esqueceu a senha do banco? Nas configurações de Database do painel há
   **Reset database password**.
4. **Segredos das funções.** `cp supabase/functions/.env.example supabase/functions/.env`,
   preencha `SERPAPI_API_KEY` (e `ANTHROPIC_API_KEY`, se for usar o Claude) e envie:

   ```bash
   npx supabase secrets set --env-file supabase/functions/.env
   npx supabase functions deploy --use-api     # publica import-receipt, compare-prices e lookup-product
   ```

   Na CLI 3.x o `db push` vai para o banco local (Docker) sem `--remote`;
   `secrets set` e `functions deploy` já usam o projeto linkado, e `--use-api`
   empacota as funções no servidor, sem Docker.
   As funções usam a chave secreta que o Supabase injeta sozinho
   (`SUPABASE_SECRET_KEYS` em projetos novos, `SUPABASE_SERVICE_ROLE_KEY` nos antigos).
   Elas são publicadas com `verify_jwt = false` (ver `supabase/config.toml`) e
   conferem o login do usuário no código.
5. **Login por e-mail.** Em **Authentication › Sign In / Providers › Email**, o
   Supabase exige confirmação de e-mail por padrão. Para testar, desligue
   *Confirm email*; se deixar ligado, o usuário confirma pelo link e depois entra
   no app normalmente.
6. **Conferir.** Escaneie uma nota. Em **Table Editor** aparecem `receipts`,
   `receipt_items`, `item_offers` e `product_cache`; erros ficam em
   **Edge Functions › (função) › Logs**.

### 2. Claude (opcional, recomendado)

Sem chave, o app usa regras simples para achar o mesmo produto e similares; com
o Claude, a identificação de marca, tamanho e similares fica bem melhor.

1. Crie uma conta no Claude Console (https://platform.claude.com), coloque
   créditos e defina um limite de gasto mensal.
2. Crie uma API key e coloque em `ANTHROPIC_API_KEY` no `supabase/functions/.env`.
3. Deixe `ANTHROPIC_MODEL=claude-haiku-5-5` (o mais barato: US$ 0,10 por milhão de
   tokens de entrada e US$ 0,50 de saída; o Opus 5.5 custa 40x isso).
4. `npx supabase secrets set --env-file supabase/functions/.env`

Se o Claude recusar ou falhar num lote, aquele lote usa as regras simples e o
resultado não entra no cache como se fosse do Claude. A nota mostra um aviso
("comparado de forma simplificada") e "Atualizar preços" fica liberado na hora.
O motivo aparece nos logs da função `compare-prices` ("chunk failed"); o mais
comum é a conta da Anthropic sem crédito.

### 3. App

```bash
npm install
npx expo start            # abra no Expo Go ou num development build
```

Para gerar o app instalável: `npx eas-cli@latest build`.

## Cache de preços (vale para todos os usuários)

Cada produto pesquisado fica guardado na tabela `product_cache` por
`PRICE_CACHE_DAYS` (padrão 30 dias). O produto é identificado pelo código de
barras da nota ou, sem ele, pela descrição do cupom. Enquanto a entrada vale,
qualquer nota de qualquer usuário com o mesmo produto usa o preço guardado:
nenhuma busca na SerpApi e nenhuma chamada ao Claude. A economia é recalculada
com o preço pago naquela nota, e o app mostra a data da busca ("Preços online
consultados em 03/12/2026").

## Produto na prateleira

Na câmera, o seletor **Nota | Produto** troca o QR Code da nota pelo código de barras
(EAN-13, EAN-8, UPC-A). Também dá para digitar o código.

1. **Busca interna.** Se o produto já foi pesquisado nos últimos `PRICE_CACHE_DAYS`,
   numa nota ou num escaneamento de qualquer usuário, as ofertas vêm do
   `product_cache`, na hora e sem custo.
2. **API de preços.** Se não houver, o produto é identificado pela descrição de um
   cupom já importado com o mesmo código ou, se nenhum tiver, por uma busca do
   próprio código de barras. Depois segue o mesmo caminho da nota (busca do mesmo
   produto e de similares, classificação pelo Claude), e o resultado vai para o cache.

O preço da prateleira vem preenchido com o último preço que o usuário pagou por
aquele código nas notas dele; ele confere na etiqueta e o veredito ("mais barato
aqui" ou "mais barato na Amazon/Shopee") muda enquanto digita. Empate fica com o
mercado.

## Custos

- **SerpApi (plano grátis: 250 buscas/mês, 50/hora)**: só produtos novos ou com
  cache vencido gastam buscas, 2 por produto (mesmo produto + similares). Com
  `SEARCH_SIMILARS=false` é 1 por produto. Com `PRICE_ENGINES=google_shopping,amazon`
  a busca do mesmo produto também vai direto à Amazon: +1 por produto. Uma nota
  com 30 produtos novos passa do limite por hora: o que faltar fica "Busca pendente" e é completado em
  "Atualizar preços" mais tarde, sem buscar de novo o que já veio.
- **Produto escaneado**: do cache, nenhuma busca. Novo: as mesmas 2 buscas de um
  item de nota, +1 (a busca pelo código de barras) quando nenhuma nota importada
  tem aquele código. Código sem anúncio na Amazon nem na Shopee gasta só essa 1, e
  ela fica no cache de buscas: escanear de novo não gasta outra.
- **Claude Haiku 5.5**: cerca de US$ 0,01–0,02 por nota de 25 produtos novos
  (estimativa); produtos do cache não custam nada.

## Limitações conhecidas

- Só NFC-e de Pernambuco. A consulta só pela chave de acesso exige reCAPTCHA,
  por isso o app aceita o QR code, foto do QR ou o link colado.
- A Shopee aparece apenas quando o Google Shopping a lista (kits da Shopee
  raramente aparecem). Só com o Google Shopping, a Amazon também depende do que o
  Google lista, às vezes com preço defasado; o motor `amazon` busca direto na
  amazon.com.br.
- O frete entra no custo quando a loja informa: quem tem Amazon Prime pode ver
  um preço menor na Amazon do que o do app.
- Preços guardados podem ter até `PRICE_CACHE_DAYS` dias; a data aparece na tela.
- Produto escaneado que nenhuma nota tem só é identificado se o Google Shopping ou
  a Amazon acharem o código de barras. Sem anúncio na Amazon nem na Shopee, o app
  diz que não achou online.
- Código de barras só pela câmera ou digitado: no iOS, a leitura de foto da galeria
  só reconhece QR Code. Etiquetas de balança (códigos que começam com 2) são recusadas.
- Cada escaneamento de produto novo gasta buscas da SerpApi; não há limite por
  usuário além do login.

## Desenvolvimento

```bash
npm test             # testes (leitor da NFC-e, preços, comparação, formatação)
npm run typecheck
npm run lint
```
