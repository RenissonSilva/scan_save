import { useLocalSearchParams } from 'expo-router';
import { Clock, ExternalLink, Share2 } from 'lucide-react-native';
import { Linking, ScrollView, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, CircleButton } from '@/components/Buttons';
import { Note, OfferRow, SectionTitle, Thumb } from '@/components/Offers';
import { ScreenHeader } from '@/components/ScreenHeader';
import { ErrorState, Loading } from '@/components/States';
import { FOOTER_SPACE, StickyFooter } from '@/components/StickyFooter';
import { Money, Txt } from '@/components/Txt';
import { useItem } from '@/lib/api';
import { brl, dayMonth, fetchedWhen, quantity, storeName } from '@/lib/format';
import { colors, radius } from '@/theme';

export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { data, isLoading, error, refetch } = useItem(id);

  if (isLoading) return <Loading />;
  if (error || !data) return <ErrorState message="Não conseguimos abrir esse produto." onRetry={refetch} />;

  const { item, receipt, offers } = data;
  const name = item.display_name ?? item.description;
  const exact = offers.filter((o) => o.match === 'exact');
  const similar = offers.filter((o) => o.match === 'similar');
  const best = offers[0] ?? null; // já vem ordenado por custo por unidade
  const bestIsCheaper = !!best && best.unit_cost < item.unit_price;
  const thumbnail = exact.find((o) => o.thumbnail)?.thumbnail ?? null;
  const details = [item.generic_name, item.size_label].filter(Boolean).join(' · ');
  const consulted = fetchedWhen(offers.map((o) => o.fetched_at));

  const share = () =>
    Share.share({
      message: best
        ? `${name}: paguei ${brl(item.unit_price)} no ${receipt.store_name}. Na ${storeName(best.store)} sai ${brl(best.unit_cost)}.\n${best.url}`
        : `${name}: paguei ${brl(item.unit_price)} no ${receipt.store_name}.`,
    });

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 16, paddingHorizontal: 16, paddingBottom: FOOTER_SPACE, gap: 20 }}>
        <ScreenHeader
          title="Comparar preços"
          right={<CircleButton accessibilityLabel="Compartilhar" icon={<Share2 size={20} color={colors.ink} />} onPress={share} />}
        />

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
          <Thumb uri={thumbnail} size={80} />
          <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
            <Txt size={20} lh={26} family="display" weight="bold" tracking={-0.01} accessibilityRole="header">
              {name}
            </Txt>
            {!!details && (
              <Txt size={13} lh={18} color={colors.muted}>
                {details}
              </Txt>
            )}
            <View style={{ alignSelf: 'flex-start', marginTop: 4, paddingVertical: 3, paddingHorizontal: 8, borderRadius: radius.sm, backgroundColor: colors.bg }}>
              <Txt size={12} lh={16} weight="semibold" color={colors.mutedStrong}>
                Você pagou{' '}
                <Txt size={12} lh={16} family="mono" color={colors.mutedStrong}>
                  {brl(item.unit_price)}
                </Txt>
                {item.quantity !== 1 ? ` × ${quantity(item.quantity)}` : ''}
              </Txt>
            </View>
          </View>
        </View>

        {consulted && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: -6 }}>
            <Clock size={14} color={colors.muted} />
            <Txt size={12} lh={16} color={colors.muted} style={{ flex: 1 }}>
              Preços online consultados {consulted}. Podem ter mudado desde então.
            </Txt>
          </View>
        )}

        {item.match_status === 'not_eligible' && (
          <Note text="Esse item não entra na comparação online: é vendido a granel, por peso ou é perecível." />
        )}
        {item.match_status === 'pending' && (
          <Note text="A busca de preço deste item ficou pendente. Toque em Atualizar preços na nota para tentar de novo." />
        )}

        <View style={{ gap: 10 }}>
          <SectionTitle title="Mesmo produto" subtitle={`No cupom: ${item.description}`} />
          {exact.length === 0 ? (
            <Note text="Não achamos este mesmo produto na Amazon nem na Shopee." />
          ) : (
            <View style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.xl, overflow: 'hidden' }}>
              {exact.map((offer, i) => (
                <OfferRow key={offer.id} offer={offer} paid={item.unit_price} first={i === 0} highlight={i === 0 && offer.unit_cost < item.unit_price} />
              ))}
              <View style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderTopColor: colors.divider }}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Txt size={15} lh={20} weight="bold" numberOfLines={1}>
                    {receipt.store_name}
                  </Txt>
                  <Txt size={12} lh={16} color={colors.muted}>
                    Sua compra de {dayMonth(receipt.issued_at)}
                  </Txt>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 2 }}>
                  <Money size={16} lh={22} color={colors.muted}>
                    {brl(item.unit_price)}
                  </Money>
                  <Txt size={12} lh={16} color={colors.muted}>
                    você pagou
                  </Txt>
                </View>
              </View>
            </View>
          )}
        </View>

        <View style={{ gap: 10 }}>
          <SectionTitle
            title="Similares de outras marcas"
            subtitle={item.generic_name ? `${item.generic_name}${item.size_label ? `, ${item.size_label}` : ''}` : 'Mesmo tipo e tamanho comparável'}
          />
          {similar.length === 0 ? (
            <Note text="Não achamos similares mais em conta para este item." />
          ) : (
            <View style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.xl, overflow: 'hidden' }}>
              {similar.map((offer, i) => (
                <OfferRow key={offer.id} offer={offer} paid={item.unit_price} first={i === 0} withThumb />
              ))}
            </View>
          )}
          <View style={{ padding: 12, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.dashed }}>
            <Txt size={13} lh={18} color={colors.muted}>
              Preço por unidade: kits e embalagens maiores são divididos para comparar com o que você comprou. Sabor e
              rendimento podem variar entre marcas.
            </Txt>
          </View>
        </View>
      </ScrollView>

      {best && (
        <StickyFooter>
          <Button
            label={`Ver na ${storeName(best.store)}`}
            trailing={<ExternalLink size={18} color={colors.lime} />}
            onPress={() => Linking.openURL(best.url)}
            style={{ flex: 1 }}
            accessibilityHint={bestIsCheaper ? `Economia de ${brl(item.unit_price - best.unit_cost)} por unidade` : undefined}
          />
        </StickyFooter>
      )}
    </View>
  );
}
