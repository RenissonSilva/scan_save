import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SavingsView } from '@/components/SavingsView';
import { CompareStatus, ErrorState, Loading } from '@/components/States';
import { Txt } from '@/components/Txt';
import { isComparing, useMonthItems, useReceipts } from '@/lib/api';
import { monthTitle, startOfMonth } from '@/lib/format';
import { colors } from '@/theme';

/** Economia somando todas as notas do mês. */
export default function MonthSavingsScreen() {
  const insets = useSafeAreaInsets();
  const items = useMonthItems();
  const receipts = useReceipts();
  const refetchItems = items.refetch;

  useFocusEffect(
    useCallback(() => {
      refetchItems();
    }, [refetchItems]),
  );

  if (items.isLoading || receipts.isLoading) return <Loading />;
  if (items.error || receipts.error) {
    return <ErrorState message="Não conseguimos carregar a economia do mês." onRetry={() => items.refetch()} />;
  }

  const from = startOfMonth(new Date()).getTime();
  const month = (receipts.data ?? []).filter((r) => new Date(r.issued_at).getTime() >= from);
  const spent = month.reduce((acc, r) => acc + r.total_amount, 0);
  const itemsCount = month.reduce((acc, r) => acc + r.items_count, 0);
  const comparing = month.filter(isComparing).length;

  return (
    <SavingsView
      topInset={insets.top}
      items={items.data ?? []}
      spent={spent}
      itemsCount={itemsCount}
      scope="do mês"
      header={
        <View style={{ gap: 2, paddingTop: 4 }}>
          <Txt size={13} lh={18} weight="medium" color={colors.muted}>
            {monthTitle(new Date())} · {month.length} {month.length === 1 ? 'nota' : 'notas'}
          </Txt>
          <Txt size={28} lh={34} family="display" weight="bold" tracking={-0.02} accessibilityRole="header">
            Onde economizar
          </Txt>
        </View>
      }
      notice={
        comparing > 0 ? (
          <CompareStatus
            state="comparing"
            message={`Ainda comparando ${comparing === 1 ? '1 nota' : `${comparing} notas`}. A lista atualiza sozinha.`}
          />
        ) : undefined
      }
    />
  );
}
