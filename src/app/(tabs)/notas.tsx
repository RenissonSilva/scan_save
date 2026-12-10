import { router } from 'expo-router';
import { ReceiptText } from 'lucide-react-native';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/Buttons';
import { ReceiptRow } from '@/components/ReceiptRow';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { Txt } from '@/components/Txt';
import { useReceipts } from '@/lib/api';
import { monthTitle } from '@/lib/format';
import type { Receipt } from '@/lib/types';
import { colors, radius } from '@/theme';

function groupByMonth(receipts: Receipt[]) {
  const groups: { title: string; receipts: Receipt[] }[] = [];
  for (const r of receipts) {
    const title = monthTitle(new Date(r.issued_at));
    const last = groups.at(-1);
    if (last?.title === title) last.receipts.push(r);
    else groups.push({ title, receipts: [r] });
  }
  return groups;
}

export default function ReceiptsScreen() {
  const insets = useSafeAreaInsets();
  const { data, isLoading, error, refetch, isRefetching } = useReceipts();

  if (isLoading) return <Loading />;
  if (error) return <ErrorState message="Não conseguimos carregar suas notas." onRetry={refetch} />;

  const receipts = data ?? [];

  return (
    <ScrollView
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingTop: insets.top + 20, paddingHorizontal: 20, paddingBottom: 32, gap: 20 }}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />}
    >
      <Txt size={28} lh={34} family="display" weight="bold" tracking={-0.02} accessibilityRole="header">
        Suas notas
      </Txt>

      {receipts.length === 0 ? (
        <EmptyState
          icon={<ReceiptText size={24} color={colors.muted} />}
          title="Nenhuma nota ainda"
          text="As notas que você escanear aparecem aqui, com a economia que daria para ter online."
          action={
            <Button label="Escanear nota fiscal" height={48} onPress={() => router.push('/escanear')} style={{ marginTop: 8 }} />
          }
        />
      ) : (
        groupByMonth(receipts).map((group) => (
          <View key={group.title} style={{ gap: 10 }}>
            <Txt size={13} lh={18} weight="semibold" color={colors.muted}>
              {group.title}
            </Txt>
            <View style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.xl, overflow: 'hidden' }}>
              {group.receipts.map((r, i) => (
                <ReceiptRow key={r.id} receipt={r} first={i === 0} />
              ))}
            </View>
          </View>
        ))
      )}
    </ScrollView>
  );
}
