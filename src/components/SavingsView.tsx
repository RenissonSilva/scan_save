import { router } from 'expo-router';
import { ArrowRight, ChevronRight, Info, List, TrendingDown } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { Pressable, ScrollView, Share, View } from 'react-native';
import { brl, fetchedWhen, percent, saving, shippingLabel, storeName } from '@/lib/format';
import { byStore, savingRows, type SavingRow, totalsOf } from '@/lib/savings';
import type { CompareMode, ItemWithBest } from '@/lib/types';
import { colors, radius } from '@/theme';
import { Button } from './Buttons';
import { ConfirmSummary, SummaryDivider, SummaryRow, useConfirm } from './Confirm';
import { SegmentedToggle } from './SegmentedToggle';
import { EmptyState } from './States';
import { FOOTER_SPACE, StickyFooter } from './StickyFooter';
import { Money, Txt } from './Txt';

interface Props {
  header: ReactNode;
  items: ItemWithBest[];
  /** Total gasto no período (nota ou mês), para a porcentagem */
  spent: number;
  /** Quantos itens foram comprados no período */
  itemsCount: number;
  /** "desta compra" ou "do mês" */
  scope: string;
  /** Texto extra abaixo da lista (ex.: notas ainda comparando) */
  notice?: ReactNode;
  topInset: number;
}

const MODE_HINT: Record<CompareMode, string> = {
  exact: 'Exatamente o mesmo item: mesma marca, tipo e tamanho.',
  any: 'Inclui o mesmo tipo e tamanho de outra marca. Você escolhe se troca.',
};

export function SavingsView({ header, items, spent, itemsCount, scope, notice, topInset }: Props) {
  const [mode, setMode] = useState<CompareMode>('exact');
  const exactRows = savingRows(items, 'exact');
  const anyRows = savingRows(items, 'any');
  const rows = mode === 'exact' ? exactRows : anyRows;
  const totals = totalsOf(rows);
  const exactTotal = totalsOf(exactRows).savings;
  const anyTotal = totalsOf(anyRows).savings;
  const onlinePct = totals.market > 0 ? Math.max(4, Math.round((totals.online / totals.market) * 100)) : 0;
  const consulted = fetchedWhen(rows.map((r) => r.offer.fetched_at));

  const confirm = useConfirm();
  const stores = byStore(rows);

  const shareList = () => {
    const sections = stores.map((group) => {
      const lines = group.rows.map(
        (r) =>
          `• ${r.offer.match === 'exact' ? r.item.display_name ?? r.item.description : r.offer.title}\n  ${brl(
            r.offer.price,
          )} (economia de ${brl(r.savings)})\n  ${r.offer.url}`,
      );
      return `${storeName(group.store).toUpperCase()} · ${itemsLabel(group.rows.length)} · ${brl(group.online)}\n\n${lines.join('\n\n')}`;
    });
    Share.share({
      message: `Minha lista de compras online (Save Scan)\nEconomia estimada: ${brl(totals.savings)}\n\n${sections.join('\n\n')}`,
    });
  };

  const createList = async () => {
    const ok = await confirm({
      icon: List,
      title: 'Criar lista de compras online?',
      message: `Vamos separar ${rows.length === 1 ? 'o item' : `os ${rows.length} itens`} por loja para você comprar pelo menor preço.`,
      confirmLabel: 'Criar lista',
      cancelLabel: 'Agora não',
      content: (
        <ConfirmSummary>
          {stores.map((group) => (
            <SummaryRow
              key={group.store}
              label={storeName(group.store)}
              hint={itemsLabel(group.rows.length)}
              value={brl(group.online)}
            />
          ))}
          <SummaryDivider />
          <SummaryRow tone="total" label="Total online" value={brl(totals.online)} />
          <SummaryRow tone="highlight" label="Você economiza" value={saving(totals.savings)} />
        </ConfirmSummary>
      ),
    });
    if (ok) shareList();
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={{ paddingTop: topInset + 16, paddingHorizontal: 16, paddingBottom: FOOTER_SPACE, gap: 16 }}
      >
        {header}

        <View style={{ backgroundColor: colors.lime, borderRadius: radius.xxl, padding: 20, gap: 16 }}>
          <View style={{ gap: 4 }}>
            <Txt size={14} lh={20} weight="semibold" color={colors.limeInk}>
              Você poderia ter economizado
            </Txt>
            <Money size={46} lh={54} weight="bold" tracking={-0.03} adjustsFontSizeToFit numberOfLines={1}>
              {brl(totals.savings)}
            </Money>
            <Txt size={14} lh={20} color={colors.limeInk}>
              {percent(spent > 0 ? totals.savings / spent : 0)} {scope} · em {rows.length} de {itemsCount}{' '}
              {itemsCount === 1 ? 'item' : 'itens'}
            </Txt>
          </View>
          <View style={{ gap: 8 }}>
            <Bar label="No mercado" value={totals.market} pct={totals.market > 0 ? 100 : 0} color={colors.ink} />
            <Bar label="Online" value={totals.online} pct={onlinePct} color={colors.green} />
          </View>
        </View>

        <View style={{ gap: 8 }}>
          <SegmentedToggle
            accessibilityLabel="Tipo de comparação"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'exact', label: 'Mesmo produto', caption: brl(exactTotal) },
              { value: 'any', label: 'Aceito similares', caption: brl(anyTotal) },
            ]}
          />
          <Txt size={13} lh={18} color={colors.muted}>
            {MODE_HINT[mode]}
          </Txt>
        </View>

        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <Txt size={17} lh={22} family="display" weight="bold" accessibilityRole="header">
              {rows.length} {rows.length === 1 ? 'item mais barato' : 'itens mais baratos'} online
            </Txt>
            <Txt size={13} lh={18} color={colors.muted}>
              Maior economia
            </Txt>
          </View>

          {rows.length === 0 ? (
            <EmptyState
              icon={<TrendingDown size={24} color={colors.muted} />}
              title={mode === 'exact' ? 'Nenhum item igual mais barato' : 'Nenhum item mais barato'}
              text={
                mode === 'exact' && anyTotal > 0
                  ? 'Mas há similares de outras marcas mais baratos. Veja em "Aceito similares".'
                  : 'Nesta compra o mercado ganhou: não achamos preço menor na Amazon nem na Shopee.'
              }
            />
          ) : (
            rows.map((row) => <SavingCard key={`${row.item.id}-${row.offer.id}`} row={row} />)
          )}

          {notice}

          {consulted && (
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
              <Info size={16} color={colors.muted} style={{ marginTop: 1 }} />
              <Txt size={12} lh={18} color={colors.muted} style={{ flex: 1 }}>
                Preços online consultados {consulted}, com frete quando a loja informa. Produtos já pesquisados
                reaproveitam o preço guardado. Podem mudar até a compra.
              </Txt>
            </View>
          )}
        </View>
      </ScrollView>

      <StickyFooter>
        <Button
          label="Montar lista de compras online"
          icon={<List size={20} color={colors.lime} />}
          onPress={createList}
          disabled={rows.length === 0}
          style={{ flex: 1 }}
        />
      </StickyFooter>
    </View>
  );
}

const itemsLabel = (n: number) => `${n} ${n === 1 ? 'item' : 'itens'}`;

function Bar({ label, value, pct, color }: { label: string; value: number; pct: number; color: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Txt size={12} lh={16} weight="semibold" color={colors.limeInk} style={{ width: 76 }}>
        {label}
      </Txt>
      <View style={{ flex: 1, height: 10, borderRadius: 5, backgroundColor: 'rgba(22, 24, 26, 0.12)' }}>
        <View style={{ width: `${pct}%`, height: 10, borderRadius: 5, backgroundColor: color }} />
      </View>
      <Money size={13} lh={16} align="right" style={{ width: 84 }}>
        {brl(value)}
      </Money>
    </View>
  );
}

function SavingCard({ row }: { row: SavingRow }) {
  const { item, offer } = row;
  const itemName = item.display_name ?? item.description;
  const exact = offer.match === 'exact';
  const kit = offer.units_equivalent > 1 && Number.isInteger(offer.units_equivalent) ? ` · kit com ${offer.units_equivalent}` : '';
  const sub = exact ? `Mesmo produto · ${shippingLabel(offer.shipping)}${kit}` : `No lugar de ${itemName}`;

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${exact ? itemName : offer.title}: ${brl(row.online)} na ${storeName(offer.store)}, economia de ${brl(row.savings)}`}
      onPress={() => router.push({ pathname: '/produto/[id]', params: { id: item.id } })}
      style={({ pressed }) => ({
        gap: 8,
        padding: 14,
        borderRadius: radius.lg,
        backgroundColor: pressed ? colors.limeSoft : colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Txt size={15} lh={20} weight="semibold" numberOfLines={2}>
            {exact ? itemName : offer.title}
          </Txt>
          <Txt size={12} lh={16} color={colors.muted} numberOfLines={1}>
            {sub}
          </Txt>
        </View>
        <View style={{ paddingVertical: 4, paddingHorizontal: 8, borderRadius: 8, backgroundColor: colors.lime }}>
          <Money size={13} lh={18} weight="bold">
            {saving(row.savings)}
          </Money>
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Money size={13} lh={20} color={colors.muted} style={{ textDecorationLine: 'line-through' }}>
          {brl(row.market)}
        </Money>
        <ArrowRight size={16} color={colors.muted} />
        <Money size={13} lh={20} weight="bold" color={colors.green}>
          {brl(row.online)}
        </Money>
        <View style={{ paddingHorizontal: 8, paddingVertical: 1, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border }}>
          <Txt size={12} lh={18} weight="semibold">
            {storeName(offer.store)}
          </Txt>
        </View>
        <ChevronRight size={18} color={colors.muted} style={{ marginLeft: 'auto' }} />
      </View>
    </Pressable>
  );
}
