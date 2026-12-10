import { Package } from 'lucide-react-native';
import { Image, Linking, Pressable, View } from 'react-native';
import { brl, quantity, saving, shippingLabel, storeName } from '@/lib/format';
import type { LookupOffer } from '@/lib/types';
import { colors, radius } from '@/theme';
import { Money, Txt } from './Txt';

/** Ofertas online (produto da nota e produto escaneado na prateleira). */

export function SectionTitle({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Txt size={17} lh={22} family="display" weight="bold" accessibilityRole="header">
        {title}
      </Txt>
      <Txt size={13} lh={18} color={colors.muted} numberOfLines={2}>
        {subtitle}
      </Txt>
    </View>
  );
}

export function Note({ text }: { text: string }) {
  return (
    <View style={{ padding: 14, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
      <Txt size={14} lh={20} color={colors.muted}>
        {text}
      </Txt>
    </View>
  );
}

export function Thumb({ uri, size }: { uri: string | null; size: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size >= 60 ? 14 : 10,
        backgroundColor: colors.bg,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {uri ? (
        <Image source={{ uri }} style={{ width: size, height: size }} resizeMode="contain" accessibilityIgnoresInvertColors />
      ) : (
        <Package size={size * 0.45} color={colors.muted} />
      )}
    </View>
  );
}

export function OfferRow({
  offer,
  paid,
  first,
  highlight,
  withThumb,
}: {
  offer: LookupOffer;
  /** Preço pago (ou da prateleira) por unidade; null esconde a diferença. */
  paid: number | null;
  first: boolean;
  highlight?: boolean;
  withThumb?: boolean;
}) {
  const diff = paid == null ? null : paid - offer.unit_cost;
  const units = offer.units_equivalent;
  const unitsNote = units !== 1 ? ` · equivale a ${quantity(Math.round(units * 100) / 100)} un` : '';

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${storeName(offer.store)}: ${offer.title}, ${brl(offer.unit_cost)} por unidade`}
      accessibilityHint="Abre o anúncio no navegador"
      onPress={() => Linking.openURL(offer.url)}
      style={({ pressed }) => ({
        padding: 14,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: colors.divider,
        backgroundColor: pressed ? colors.bg : highlight ? colors.limeSoft : colors.surface,
      })}
    >
      {withThumb && <Thumb uri={offer.thumbnail} size={44} />}
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Txt size={15} lh={20} weight="bold">
            {storeName(offer.store)}
          </Txt>
          {highlight && (
            <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.sm, backgroundColor: colors.lime }}>
              <Txt size={11} lh={14} weight="bold">
                Melhor preço
              </Txt>
            </View>
          )}
        </View>
        <Txt size={13} lh={18} numberOfLines={2}>
          {offer.title}
        </Txt>
        <Txt size={12} lh={16} color={colors.muted}>
          {shippingLabel(offer.shipping)}
          {unitsNote}
        </Txt>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Money size={16} lh={22} weight="bold">
          {brl(offer.unit_cost)}
        </Money>
        {units !== 1 && (
          <Txt size={11} lh={14} color={colors.muted}>
            por unidade
          </Txt>
        )}
        {diff != null && (
          <Money size={12} lh={16} weight="bold" color={diff > 0 ? colors.green : colors.muted}>
            {diff > 0 ? saving(diff) : `+${brl(-diff)}`}
          </Money>
        )}
      </View>
    </Pressable>
  );
}
