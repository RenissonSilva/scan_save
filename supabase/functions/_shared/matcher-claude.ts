/**
 * Comparação de produtos com o Claude.
 *
 * 1. normalize: transforma "CAFE PILAO TRAD 500G" em nome legível, marca, tamanho e
 *    as buscas para "mesmo produto" e "similares".
 * 2. classify: para cada oferta encontrada, decide exact / similar / unrelated e
 *    quantas unidades do item comprado ela equivale (kits, tamanhos maiores).
 *
 * Itens que o modelo não devolver caem no matcher por regras.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import * as z from 'zod';
import { createHeuristicMatcher } from './matcher-heuristic.ts';
import type {
  ClassifyBatch,
  ItemForMatching,
  Matcher,
  NormalizedItem,
  OfferVerdict,
} from './matching.ts';
import { mapWithConcurrency } from './concurrency.ts';

const NORMALIZE_CHUNK = 40;
const CLASSIFY_CHUNK = 6;
const CLASSIFY_CONCURRENCY = 3;

const NORMALIZE_SYSTEM = `You read line items from Brazilian supermarket receipts (NFC-e). The descriptions are uppercase, abbreviated and truncated by the store's point-of-sale system, e.g. "CAFE PILAO TRAD VACUO 500G", "SAB LIQ OMO 3L", "PAP HIG NEVE FD 12UN".

For each item, work out which real product it is and return:
- product_name: a readable Brazilian Portuguese name with brand, variant and size, the way a shopper would say it ("Café Pilão Tradicional 500 g").
- brand: the brand, or null for store-brand/generic products or when you can't tell.
- generic_name: the product type without the brand ("Café torrado e moído tradicional").
- size: the package size as printed on the package ("500 g", "3 L", "12 rolos"), or null.
- online_eligible: false for things people don't buy online to replace a grocery trip: fresh produce, meat and fish, bakery bread, deli items sliced at the counter, anything sold by weight, bags and fees. true for packaged goods.
- exact_query: a short search query to find this same product in Brazilian online stores: brand + product + variant + size, without abbreviations.
- similar_query: a short search query for the same kind of product and size from any brand (no brand name), or null when there is no meaningful substitute.

When a GTIN (barcode) is given and you recognise it, use it to identify the product. Some descriptions are titles of online listings instead of receipt lines (a product scanned by its barcode on the shelf); a listing may be a multipack, so describe the single retail unit the barcode is for. Return exactly one entry per input index.`;

const CLASSIFY_SYSTEM = `You compare products bought at a Brazilian supermarket with offers listed on Amazon and Shopee Brazil. For every offer, decide:
- exact: same brand, same product and variant (flavour, type, fragrance) and the same unit size. A multipack of the identical unit is still exact.
- similar: the same kind of product that would replace it in normal use, from a different brand (or the same brand in an equivalent variant), in a comparable size.
- unrelated: anything else: a different product type, accessories, refills that don't fit, bundles with other products, sizes that aren't comparable, or titles too vague to tell.

units_equivalent is how many of the purchased units the listing contains, by total quantity. For a purchase of "Café Pilão 500 g": "Kit 3 Café Pilão 500g" → 3; "Café 3 Corações 1kg" → 2; "Café Melitta 250g" → 0.5. Use 1 when the listing is exactly one purchased unit.

Be conservative: when unsure between exact and similar, choose similar; when unsure whether it is comparable at all, choose unrelated. Return one verdict per offer id.`;

const NormalizeOutput = z.object({
  items: z.array(
    z.object({
      index: z.number().int(),
      product_name: z.string(),
      brand: z.string().nullable(),
      generic_name: z.string().nullable(),
      size: z.string().nullable(),
      online_eligible: z.boolean(),
      exact_query: z.string(),
      similar_query: z.string().nullable(),
    }),
  ),
});

const ClassifyOutput = z.object({
  verdicts: z.array(
    z.object({
      offer_id: z.string(),
      match: z.enum(['exact', 'similar', 'unrelated']),
      units_equivalent: z.number(),
    }),
  ),
});

export interface ClaudeMatcherOptions {
  apiKey: string;
  model?: string;
}

export function createClaudeMatcher(opts: ClaudeMatcherOptions): Matcher {
  const client = new Anthropic({ apiKey: opts.apiKey });
  const model = opts.model ?? 'claude-haiku-5-5';
  const heuristic = createHeuristicMatcher();
  // Se o modelo recusar por política, a API refaz o pedido no modelo reserva recomendado.
  // O Haiku não tem reserva no servidor (uma lista de reservas dá 400): lá a recusa cai
  // nas regras simples, no catch de cada lote.
  const serverFallback = /haiku/i.test(model)
    ? {}
    : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const };

  async function ask<T extends z.ZodType>(system: string, payload: unknown, schema: T): Promise<z.infer<T>> {
    const response = await client.beta.messages.parse({
      model,
      max_tokens: 16000,
      ...serverFallback,
      output_config: { effort: 'low', format: betaZodOutputFormat(schema) },
      system,
      messages: [{ role: 'user', content: JSON.stringify(payload) }],
    });
    if (response.stop_reason === 'refusal') {
      throw new Error(`Claude recusou o pedido (${response.stop_details?.category ?? 'sem categoria'})`);
    }
    if (response.stop_reason === 'max_tokens' || response.parsed_output == null) {
      throw new Error(`Resposta do Claude incompleta (stop_reason=${response.stop_reason})`);
    }
    return response.parsed_output as z.infer<T>;
  }

  return {
    name: `claude:${model}`,

    async normalize(items: ItemForMatching[]): Promise<NormalizedItem[]> {
      const fallback = new Map((await heuristic.normalize(items)).map((n) => [n.index, n]));
      const result = new Map<number, NormalizedItem>();

      for (let i = 0; i < items.length; i += NORMALIZE_CHUNK) {
        const chunk = items.slice(i, i + NORMALIZE_CHUNK);
        let output: z.infer<typeof NormalizeOutput>;
        try {
          output = await ask(
            NORMALIZE_SYSTEM,
            {
              items: chunk.map((it) => ({
                index: it.index,
                description: it.description,
                gtin: it.gtin,
                quantity: it.quantity,
                unit: it.unit,
                unit_price_brl: it.unitPrice,
              })),
            },
            NormalizeOutput,
          );
        } catch (err) {
          // O lote fica com as regras simples (marcadas byHeuristic, fora do cache do Claude).
          console.error('normalize chunk failed, using heuristic', err);
          continue;
        }
        const wanted = new Set(chunk.map((it) => it.index));
        for (const n of output.items) {
          if (!wanted.has(n.index) || !n.exact_query.trim()) continue;
          result.set(n.index, {
            index: n.index,
            productName: n.product_name.trim(),
            brand: n.brand?.trim() || null,
            genericName: n.generic_name?.trim() || null,
            sizeLabel: n.size?.trim() || null,
            onlineEligible: n.online_eligible,
            exactQuery: n.exact_query.trim(),
            similarQuery: n.similar_query?.trim() || null,
          });
        }
      }

      return items.map((it) => result.get(it.index) ?? fallback.get(it.index)!);
    },

    async classify(batches: ClassifyBatch[]): Promise<OfferVerdict[]> {
      const chunks: ClassifyBatch[][] = [];
      for (let i = 0; i < batches.length; i += CLASSIFY_CHUNK) chunks.push(batches.slice(i, i + CLASSIFY_CHUNK));

      const perChunk = await mapWithConcurrency(chunks, CLASSIFY_CONCURRENCY, async (chunk) => {
        const ids = new Set(chunk.flatMap((b) => b.offers.map((o) => o.id)));
        try {
          const output = await ask(
            CLASSIFY_SYSTEM,
            {
              purchases: chunk.map(({ item, offers }) => ({
                purchased: {
                  receipt_description: item.description,
                  product: item.productName,
                  brand: item.brand,
                  size: item.sizeLabel,
                },
                offers: offers.map((o) => ({ id: o.id, store: o.store, title: o.title, price_brl: o.price })),
              })),
            },
            ClassifyOutput,
          );
          const verdicts = output.verdicts
            .filter((v) => ids.has(v.offer_id))
            .map((v) => ({ offerId: v.offer_id, match: v.match, unitsEquivalent: v.units_equivalent }));
          // Ofertas sem veredito ficam de fora (não arriscamos uma comparação errada).
          return verdicts;
        } catch (err) {
          console.error('classify chunk failed, using heuristic', err);
          return heuristic.classify(chunk);
        }
      });

      return perChunk.flat();
    },
  };
}
