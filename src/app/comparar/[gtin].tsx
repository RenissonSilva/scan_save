import { router, useLocalSearchParams } from 'expo-router';
import { Clock, ExternalLink, ScanBarcode } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/Buttons';
import { Note, OfferRow, SectionTitle, Thumb } from '@/components/Offers';
import { ScreenHeader } from '@/components/ScreenHeader';
import { CompareStatus } from '@/components/States';
import { FOOTER_SPACE, StickyFooter } from '@/components/StickyFooter';
import { Money, Txt } from '@/components/Txt';
import { useProductLookup } from '@/lib/api';
import { brl, dayMonth, fetchedWhen, percent, quantity, shippingLabel, storeName } from '@/lib/format';
import { compareShelf, parsePrice, priceInput, type ShelfComparison } from '@/lib/shelf';
import type { LookupOffer, ProductLookup } from '@/lib/types';
import { colors, fonts, radius } from '@/theme';

/** Produto escaneado na prateleira: preço do mercado contra Amazon e Shopee. */
export default function ShelfCompareScreen() {
  const { gtin } = useLocalSearchParams<{ gtin: string }>();
  const insets = useSafeAreaInsets();
  const { data, isLoading, error, refetch, isRefetching } = useProductLookup(gtin);
  // null = o usuário ainda não mexeu: usa o último preço que ele pagou, se houver.
  const [typed, setTyped] = useState<string | null>(null);

  const scanAnother = () =>
    router.canGoBack() ? router.back() : router.replace({ pathname: '/escanear', params: { modo: 'produto' } });

  const lastPaid = data?.last_paid ?? null;
  const priceText = typed ?? (lastPaid ? priceInput(lastPaid.unit_price) : '');
  const shelfPrice = parsePrice(priceText);
  const comparison = compareShelf(data?.offers ?? [], shelfPrice);
  const exact = comparison.offers.filter((o) => o.match === 'exact');
  const similar = comparison.offers.filter((o) => o.match === 'similar');
  const best = comparison.exact;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: insets.top + 16, paddingHorizontal: 16, paddingBottom: FOOTER_SPACE, gap: 20 }}
      >
        <ScreenHeader title="Comparar preço" backLabel="Voltar para a câmera" onBack={scanAnother} />

        {isLoading || (isRefetching && !data) ? (
          <Searching gtin={gtin} />
        ) : error || !data ? (
          <CompareStatus
            state="error"
            message={error?.message ?? 'Não conseguimos buscar esse produto.'}
            action={<Button label="De novo" variant="light" height={40} onPress={() => void refetch()} style={{ paddingHorizontal: 12 }} />}
          />
        ) : (
          <>
            <ProductCard data={data} />

            {data.status === 'compared' && (
              <>
                <View style={{ gap: 8 }}>
                  <Txt size={14} lh={20} weight="semibold">
                    Preço aqui no mercado
                  </Txt>
                  <View
                    style={{
                      height: 56,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                      paddingHorizontal: 14,
                      borderRadius: radius.md + 2,
                      borderWidth: 1,
                      borderColor: colors.border,
                      backgroundColor: colors.surface,
                    }}
                  >
                    <Txt size={18} family="mono" color={colors.muted}>
                      R$
                    </Txt>
                    <TextInput
                      value={priceText}
                      onChangeText={setTyped}
                      accessibilityLabel="Preço na etiqueta do mercado"
                      placeholder="0,00"
                      placeholderTextColor="#8A8D93"
                      keyboardType="decimal-pad"
                      returnKeyType="done"
                      selectTextOnFocus
                      maxLength={10}
                      style={{ flex: 1, height: '100%', fontFamily: fonts.mono, fontSize: 20, color: colors.ink }}
                    />
                  </View>
                  <Txt size={12} lh={16} color={colors.muted}>
                    {lastPaid
                      ? `${typed === null ? 'Preenchido com o' : 'Último'} preço que você pagou: ${brl(lastPaid.unit_price)} no ${lastPaid.store_name} em ${dayMonth(lastPaid.issued_at)}.${typed === null ? ' Confira na etiqueta.' : ''}`
                      : 'Digite o preço da etiqueta para saber onde sai mais barato.'}
                  </Txt>
                </View>

                <Verdict comparison={comparison} shelfPrice={shelfPrice} />
              </>
            )}

            {data.status === 'not_found' && (
              <Note text="Não achamos esse produto na Amazon nem na Shopee. Sem oferta online para comparar, pode levar aqui." />
            )}
            {data.status === 'no_offers' && (
              <Note text="Não achamos este produto, nem similar comparável, na Amazon ou na Shopee. Pode levar aqui." />
            )}
            {data.status === 'not_eligible' && (
              <Note text="Esse produto não costuma ser vendido online (perecível, a granel ou por peso). Não há o que comparar." />
            )}

            {data.status === 'compared' && (
              <>
                <FetchedNote data={data} />
                {data.simplified && (
                  <Note text="Comparação simplificada por uma falha na identificação do produto: outras marcas e kits podem faltar ou estar imprecisos." />
                )}

                <View style={{ gap: 10 }}>
                  <SectionTitle title="Mesmo produto" subtitle="Na Amazon e na Shopee, do mais barato para o mais caro" />
                  {exact.length === 0 ? (
                    <Note text="Não achamos este mesmo produto na Amazon nem na Shopee." />
                  ) : (
                    <OfferList offers={exact} paid={shelfPrice} highlightFirst={comparison.winner === 'online'} />
                  )}
                </View>

                {similar.length > 0 && (
                  <View style={{ gap: 10 }}>
                    <SectionTitle
                      title="Similares de outras marcas"
                      subtitle={data.product?.generic_name
                        ? `${data.product.generic_name}${data.product.size_label ? `, ${data.product.size_label}` : ''}`
                        : 'Mesmo tipo e tamanho comparável'}
                    />
                    <OfferList offers={similar} paid={shelfPrice} withThumb />
                  </View>
                )}

                <View style={{ padding: 12, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.dashed }}>
                  <Txt size={13} lh={18} color={colors.muted}>
                    Preço por unidade, com o frete quando a loja informa: kits e embalagens maiores são divididos para
                    comparar com uma unidade da prateleira.
                  </Txt>
                </View>
              </>
            )}
          </>
        )}
      </ScrollView>

      <StickyFooter>
        {best && data && comparison.winner !== 'market' ? (
          <>
            <Button label="Escanear outro" variant="light" icon={<ScanBarcode size={18} color={colors.ink} />} onPress={scanAnother} style={{ flex: 1 }} />
            <Button
              label={`Ver na ${storeName(best.store)}`}
              trailing={<ExternalLink size={18} color={colors.lime} />}
              onPress={() => Linking.openURL(best.url)}
              style={{ flex: 1 }}
            />
          </>
        ) : (
          <Button label="Escanear outro" icon={<ScanBarcode size={18} color={colors.lime} />} onPress={scanAnother} style={{ flex: 1 }} />
        )}
      </StickyFooter>
    </View>
  );
}

function Searching({ gtin }: { gtin: string }) {
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ alignItems: 'center', gap: 10, paddingVertical: 32, paddingHorizontal: 20, borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}
    >
      <ActivityIndicator color={colors.ink} />
      <Txt size={16} lh={22} family="display" weight="bold" align="center">
        Buscando o melhor preço online…
      </Txt>
      <Txt size={14} lh={20} color={colors.muted} align="center">
        Produto já pesquisado aparece na hora. Um produto novo leva alguns segundos.
      </Txt>
      <Txt size={12} lh={16} family="mono" color={colors.muted}>
        {gtin}
      </Txt>
    </View>
  );
}

function ProductCard({ data }: { data: ProductLookup }) {
  const thumbnail = data.offers.find((o) => o.match === 'exact' && o.thumbnail)?.thumbnail ?? null;
  const details = [data.product?.generic_name, data.product?.size_label].filter(Boolean).join(' · ');
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        padding: 16,
        borderRadius: radius.xl,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
      }}
    >
      <Thumb uri={thumbnail} size={72} />
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <Txt size={19} lh={25} family="display" weight="bold" tracking={-0.01} accessibilityRole="header">
          {data.product?.name ?? 'Produto não identificado'}
        </Txt>
        {!!details && (
          <Txt size={13} lh={18} color={colors.muted}>
            {details}
          </Txt>
        )}
        <Txt size={12} lh={16} family="mono" color={colors.muted}>
          Código {data.gtin}
        </Txt>
      </View>
    </View>
  );
}

/** Onde sai mais barato: o veredito muda enquanto o usuário digita o preço da etiqueta. */
function Verdict({ comparison, shelfPrice }: { comparison: ShelfComparison; shelfPrice: number | null }) {
  const { exact, cheaperSimilar, winner, difference } = comparison;

  let label: string;
  let headline: string;
  let amount: number | null;
  let detail: string;
  if (winner === 'online' && exact && shelfPrice != null) {
    label = 'Mais barato online';
    headline = `Na ${storeName(exact.store)}`;
    amount = exact.unit_cost;
    detail = `${brl(difference)} a menos por unidade (${percent(difference / shelfPrice)}) · ${offerNotes(exact)}.`;
  } else if (winner === 'market' && shelfPrice != null) {
    label = 'Mais barato aqui no mercado';
    headline = 'Pode levar aqui';
    amount = shelfPrice;
    detail = !exact
      ? 'Não achamos este mesmo produto na Amazon nem na Shopee.'
      : difference === 0
      ? `Na ${storeName(exact.store)} sai o mesmo preço · ${offerNotes(exact)}.`
      : `Na ${storeName(exact.store)} sai ${brl(exact.unit_cost)}, ${brl(-difference)} a mais · ${offerNotes(exact)}.`;
  } else {
    label = 'Menor preço online do mesmo produto';
    headline = exact ? `Na ${storeName(exact.store)}` : 'Não achamos online';
    amount = exact?.unit_cost ?? null;
    detail = exact
      ? `${capitalize(offerNotes(exact))}. Digite o preço da etiqueta para saber onde sai mais barato.`
      : 'Não achamos este mesmo produto na Amazon nem na Shopee.';
  }

  return (
    <View accessibilityLiveRegion="polite" style={{ backgroundColor: colors.ink, borderRadius: radius.xxl, padding: 20, gap: 12 }}>
      <View style={{ gap: 4 }}>
        <Txt size={13} lh={18} weight="medium" color={colors.onDarkMuted}>
          {label}
        </Txt>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
          <Txt size={22} lh={28} family="display" weight="bold" color={colors.onDark} style={{ flexShrink: 1 }}>
            {headline}
          </Txt>
          {amount != null && (
            <Money size={28} lh={34} weight="bold" color={winner === 'market' ? colors.onDark : colors.lime} tracking={-0.03}>
              {brl(amount)}
            </Money>
          )}
        </View>
        <Txt size={13} lh={18} color={colors.onDarkMuted}>
          {detail}
        </Txt>
      </View>
      {cheaperSimilar && (
        <>
          <View style={{ height: 1, backgroundColor: colors.darkDivider }} />
          <Txt size={13} lh={18} color={colors.onDark}>
            Outra marca sai{' '}
            <Txt size={13} lh={18} family="mono" weight="bold" color={colors.lime}>
              {brl(cheaperSimilar.unit_cost)}
            </Txt>{' '}
            na {storeName(cheaperSimilar.store)}: {cheaperSimilar.title}
          </Txt>
        </>
      )}
    </View>
  );
}

/** "frete grátis" · "frete R$ 9,90 incluso · equivale a 3 un" */
function offerNotes(offer: LookupOffer): string {
  const units = offer.units_equivalent !== 1
    ? ` · equivale a ${quantity(Math.round(offer.units_equivalent * 100) / 100)} un`
    : '';
  return `${shippingLabel(offer.shipping)}${units}`;
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function FetchedNote({ data }: { data: ProductLookup }) {
  const consulted = fetchedWhen(data.offers.map((o) => o.fetched_at));
  if (!consulted) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: -6 }}>
      <Clock size={14} color={colors.muted} />
      <Txt size={12} lh={16} color={colors.muted} style={{ flex: 1 }}>
        {data.source === 'cache'
          ? `Preços já pesquisados ${consulted}. Podem ter mudado desde então.`
          : `Preços online consultados ${consulted}.`}
      </Txt>
    </View>
  );
}

function OfferList({ offers, paid, highlightFirst, withThumb }: { offers: LookupOffer[]; paid: number | null; highlightFirst?: boolean; withThumb?: boolean }) {
  return (
    <View style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.xl, overflow: 'hidden' }}>
      {offers.map((offer, i) => (
        <OfferRow key={offer.url} offer={offer} paid={paid} first={i === 0} highlight={highlightFirst && i === 0} withThumb={withThumb} />
      ))}
    </View>
  );
}
