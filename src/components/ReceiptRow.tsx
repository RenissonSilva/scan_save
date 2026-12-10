import { router } from 'expo-router';
import { ReceiptText } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { isComparing } from '@/lib/api';
import { brl, dayMonth, saving } from '@/lib/format';
import type { Receipt } from '@/lib/types';
import { colors } from '@/theme';
import { Money, Txt } from './Txt';

export function ReceiptRow({ receipt, first }: { receipt: Receipt; first?: boolean }) {
  const comparing = isComparing(receipt);
  const right = comparing
    ? { text: 'comparando…', color: colors.muted }
    : receipt.status === 'error'
    ? { text: 'sem comparação', color: colors.muted }
    : receipt.savings_exact > 0
    ? { text: saving(receipt.savings_exact), color: colors.green }
    : { text: 'sem economia', color: colors.muted };

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${receipt.store_name}, ${dayMonth(receipt.issued_at)}, ${brl(receipt.total_amount)}`}
      onPress={() => router.push({ pathname: '/nota/[id]', params: { id: receipt.id } })}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: colors.divider,
        backgroundColor: pressed ? colors.bg : colors.surface,
      })}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 10,
          backgroundColor: colors.bg,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ReceiptText size={18} color={colors.ink} strokeWidth={2} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Txt size={15} lh={20} weight="semibold" numberOfLines={1}>
          {receipt.store_name}
        </Txt>
        <Txt size={13} lh={18} color={colors.muted}>
          {dayMonth(receipt.issued_at)} · {receipt.items_count} {receipt.items_count === 1 ? 'item' : 'itens'}
        </Txt>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Money size={14} lh={20}>
          {brl(receipt.total_amount)}
        </Money>
        <Money size={12} lh={18} weight="bold" color={right.color}>
          {right.text}
        </Money>
      </View>
    </Pressable>
  );
}
