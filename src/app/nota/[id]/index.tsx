import { router, useLocalSearchParams } from 'expo-router';
import { Check, ChevronRight, RefreshCw, Share2, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, CircleButton } from '@/components/Buttons';
import { useConfirm } from '@/components/Confirm';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Chip } from '@/components/SegmentedToggle';
import { CompareStatus, ErrorState, Loading } from '@/components/States';
import { FOOTER_SPACE, StickyFooter } from '@/components/StickyFooter';
import { Money, Txt } from '@/components/Txt';
import { isComparing, useDeleteReceipt, useReceipt, useRefreshPrices } from '@/lib/api';
import { brl, dateTime, quantityLine, saving, storeName } from '@/lib/format';
import type { ItemWithBest, Receipt } from '@/lib/types';
import { colors, radius } from '@/theme';

type Filter = 'all' | 'cheaper' | 'others';
const COLLAPSED_COUNT = 8;

/** "4812" → "004.812", como no DANFE */
function nfceNumber(n: string | null): string | null {
  if (!n || !/^\d+$/.test(n)) return n;
  const padded = n.padStart(6, '0');
  return `${padded.slice(0, -3)}.${padded.slice(-3)}`;
}

function itemTag(item: ItemWithBest, receipt: Receipt): { text: string; highlight: boolean } | null {
  if (isComparing(receipt)) return { text: 'Buscando…', highlight: false };
  switch (item.match_status) {
    case 'not_eligible':
      return { text: 'Sem similar online', highlight: false };
    case 'no_offers':
      return { text: 'Sem oferta online', highlight: false };
    case 'pending':
      return receipt.status === 'pending' ? null : { text: 'Busca pendente', highlight: false };
    case 'compared':
      if (item.savings_exact > 0 && item.best_exact) {
        return { text: `${saving(item.savings_exact)} · ${storeName(item.best_exact.store)}`, highlight: true };
      }
      if (item.savings_any > 0 && item.best_any) {
        return { text: `Similar ${saving(item.savings_any)} · ${storeName(item.best_any.store)}`, highlight: false };
      }
      return { text: 'Melhor preço aqui', highlight: false };
    default:
      return null;
  }
}

export default function ReceiptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { data, isLoading, error, refetch } = useReceipt(id);
  const refresh = useRefreshPrices(id);
  const remove = useDeleteReceipt();
  const confirm = useConfirm();
  const [filter, setFilter] = useState<Filter>('all');
  const [expanded, setExpanded] = useState(false);

  if (isLoading) return <Loading />;
  if (error || !data) return <ErrorState message="Não conseguimos abrir essa nota." onRetry={refetch} />;

  const { receipt, items } = data;
  const comparing = isComparing(receipt);
  const done = receipt.status === 'done';
  const cheaper = items.filter((i) => i.savings_exact > 0);
  const filtered = filter === 'cheaper' ? cheaper : filter === 'others' ? items.filter((i) => !(i.savings_exact > 0)) : items;
  const visible = expanded ? filtered : filtered.slice(0, COLLAPSED_COUNT);
  const number = nfceNumber(receipt.number);

  const refreshPrices = () =>
    refresh.mutate(undefined, { onError: (err) => Alert.alert('Atualizar preços', err.message) });

  const share = () =>
    Share.share({
      message: [
        `${receipt.store_name} · ${dateTime(receipt.issued_at)}`,
        `Total pago: ${brl(receipt.total_amount)} (${receipt.items_count} itens)`,
        done
          ? `Dava para economizar ${brl(receipt.savings_exact)} comprando os mesmos itens online, ou ${brl(receipt.savings_any)} aceitando similares.`
          : '',
        '— Save Scan',
      ].filter(Boolean).join('\n'),
    });

  const confirmDelete = async () => {
    const ok = await confirm({
      tone: 'danger',
      icon: Trash2,
      title: 'Excluir nota?',
      message: 'A nota e a comparação de preços saem do seu histórico.',
      confirmLabel: 'Excluir',
    });
    if (ok) remove.mutate(receipt.id, { onSuccess: () => router.back() });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 16, paddingHorizontal: 16, paddingBottom: FOOTER_SPACE, gap: 16 }}>
        <ScreenHeader
          title="Nota fiscal"
          right={
            <CircleButton accessibilityLabel="Compartilhar nota" icon={<Share2 size={20} color={colors.ink} />} onPress={share} />
          }
        />

        <View style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.xl, padding: 16, gap: 12 }}>
          <View
            style={{
              alignSelf: 'flex-start',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingVertical: 4,
              paddingHorizontal: 10,
              borderRadius: radius.pill,
              backgroundColor: colors.greenSoft,
            }}
          >
            <Check size={14} color={colors.green} strokeWidth={2.5} />
            <Txt size={12} lh={16} weight="semibold" color={colors.green}>
              NFC-e consultada na SEFAZ
            </Txt>
          </View>
          <View style={{ gap: 4 }}>
            <Txt size={24} lh={30} family="display" weight="bold" tracking={-0.02} accessibilityRole="header">
              {receipt.store_name}
            </Txt>
            <Txt size={13} lh={18} color={colors.muted}>
              {dateTime(receipt.issued_at)}
              {number ? ` · NFC-e nº ${number}` : ''}
            </Txt>
          </View>
          <View style={{ height: 1, backgroundColor: colors.divider }} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Stat label="Itens" value={String(receipt.items_count)} />
            <Stat label="Total pago" value={brl(receipt.total_amount)} />
            <Stat
              label="Mais barato online"
              value={done ? `${receipt.cheaper_exact_count} ${receipt.cheaper_exact_count === 1 ? 'item' : 'itens'}` : '—'}
              color={colors.green}
            />
          </View>
        </View>

        {comparing && (
          <CompareStatus state="comparing" message="Comparando preços na Amazon e na Shopee. Leva até um minuto; a tela atualiza sozinha." />
        )}
        {receipt.status === 'error' && (
          <CompareStatus
            state="error"
            message={receipt.status_detail ?? 'Não conseguimos comparar os preços.'}
            action={<Button label="Tentar" variant="light" height={40} loading={refresh.isPending} onPress={refreshPrices} />}
          />
        )}

        {done && !!receipt.status_detail && (
          <CompareStatus
            state="notice"
            message={receipt.status_detail}
            action={<Button label="Atualizar" variant="light" height={40} loading={refresh.isPending} onPress={refreshPrices} />}
          />
        )}

        {done && (
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push({ pathname: '/nota/[id]/economia', params: { id: receipt.id } })}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              padding: 16,
              borderRadius: radius.xl,
              backgroundColor: colors.ink,
              opacity: pressed ? 0.9 : 1,
            })}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Txt size={13} lh={18} color={colors.onDarkMuted}>
                Você poderia ter economizado
              </Txt>
              <Money size={28} lh={34} weight="bold" color={colors.lime} tracking={-0.02}>
                {brl(receipt.savings_exact)}
              </Money>
              <Txt size={13} lh={18} color={colors.onDarkMuted}>
                {receipt.cheaper_exact_count > 0
                  ? `comprando ${receipt.cheaper_exact_count} ${receipt.cheaper_exact_count === 1 ? 'item' : 'itens'} na Amazon ou Shopee`
                  : receipt.savings_any > 0
                  ? `com similares de outras marcas: ${brl(receipt.savings_any)}`
                  : 'nenhum item saiu mais barato online'}
              </Txt>
            </View>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' }}>
              <ChevronRight size={20} color={colors.ink} />
            </View>
          </Pressable>
        )}

        <View accessibilityLabel="Filtrar itens" style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Chip label="Todos" count={items.length} countColor={colors.muted} selected={filter === 'all'} onPress={() => setFilter('all')} />
          <Chip label="Com economia" count={cheaper.length} countColor={colors.green} selected={filter === 'cheaper'} onPress={() => setFilter('cheaper')} />
          <Chip label="Outros" count={items.length - cheaper.length} countColor={colors.muted} selected={filter === 'others'} onPress={() => setFilter('others')} />
        </View>

        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <Txt size={17} lh={22} family="display" weight="bold" accessibilityRole="header">
              Itens da compra
            </Txt>
            <Txt size={13} lh={18} color={colors.muted}>
              Ordem do cupom
            </Txt>
          </View>
          <View style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.xl, overflow: 'hidden' }}>
            {visible.length === 0 ? (
              <Txt size={14} lh={20} color={colors.muted} style={{ padding: 14 }}>
                Nenhum item neste filtro.
              </Txt>
            ) : (
              visible.map((item, i) => <ItemRow key={item.id} item={item} receipt={receipt} first={i === 0} />)
            )}
          </View>
          {!expanded && filtered.length > COLLAPSED_COUNT && (
            <Button label={`Mostrar todos os ${filtered.length} itens`} variant="light" height={48} onPress={() => setExpanded(true)} />
          )}
        </View>

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
          {done && (
            <Pressable accessibilityRole="button" onPress={refreshPrices} disabled={refresh.isPending} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}>
              <RefreshCw size={16} color={colors.mutedStrong} />
              <Txt size={14} weight="semibold" color={colors.mutedStrong}>
                {refresh.isPending ? 'Atualizando…' : 'Atualizar preços'}
              </Txt>
            </Pressable>
          )}
          <Pressable accessibilityRole="button" onPress={confirmDelete} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, marginLeft: 'auto' }}>
            <Trash2 size={16} color={colors.danger} />
            <Txt size={14} weight="semibold" color={colors.danger}>
              Excluir nota
            </Txt>
          </Pressable>
        </View>
      </ScrollView>

      <StickyFooter>
        <Button
          label={comparing ? 'Comparando preços…' : 'Ver onde economizar'}
          loading={false}
          disabled={!done}
          trailing={
            done ? (
              <Money size={16} weight="bold" color={colors.lime}>
                {brl(receipt.savings_exact)}
              </Money>
            ) : undefined
          }
          onPress={() => router.push({ pathname: '/nota/[id]/economia', params: { id: receipt.id } })}
          style={{ flex: 1 }}
        />
      </StickyFooter>
    </View>
  );
}

function Stat({ label, value, color = colors.ink }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Txt size={12} lh={16} color={colors.muted}>
        {label}
      </Txt>
      <Money size={16} lh={22} weight="bold" color={color} adjustsFontSizeToFit numberOfLines={1}>
        {value}
      </Money>
    </View>
  );
}

function ItemRow({ item, receipt, first }: { item: ItemWithBest; receipt: Receipt; first: boolean }) {
  const tag = itemTag(item, receipt);
  const hasOffers = !!item.best_any_offer_id;
  const name = item.display_name ?? item.description;

  return (
    <Pressable
      accessibilityRole={hasOffers ? 'link' : undefined}
      accessibilityLabel={`${name}, ${brl(item.total_price)}${tag ? `, ${tag.text}` : ''}`}
      disabled={!hasOffers}
      onPress={() => router.push({ pathname: '/produto/[id]', params: { id: item.id } })}
      style={({ pressed }) => ({
        paddingVertical: 12,
        paddingHorizontal: 14,
        gap: 6,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: colors.divider,
        backgroundColor: pressed ? colors.bg : colors.surface,
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
        <Txt size={15} lh={20} weight="medium" style={{ flex: 1 }}>
          {name}
        </Txt>
        <Money size={15} lh={20}>
          {brl(item.total_price)}
        </Money>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <Money size={12} lh={16} color={colors.muted}>
          {quantityLine(item.quantity, item.unit, item.unit_price)}
        </Money>
        {tag && (
          <View
            style={{
              paddingVertical: 3,
              paddingHorizontal: 8,
              borderRadius: radius.sm,
              backgroundColor: tag.highlight ? colors.lime : colors.bg,
            }}
          >
            <Txt size={12} lh={16} weight={tag.highlight ? 'bold' : 'semibold'} color={tag.highlight ? colors.ink : colors.muted}>
              {tag.text}
            </Txt>
          </View>
        )}
      </View>
    </Pressable>
  );
}
