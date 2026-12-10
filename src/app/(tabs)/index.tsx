import { Link, router } from 'expo-router';
import { ChevronRight, ReceiptText, ScanBarcode, ScanQrCode } from 'lucide-react-native';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Logo } from '@/components/Logo';
import { ReceiptRow } from '@/components/ReceiptRow';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { Money, Txt } from '@/components/Txt';
import { useReceipts } from '@/lib/api';
import { brl, monthTitle, percent, startOfMonth } from '@/lib/format';
import type { Receipt } from '@/lib/types';
import { colors, radius } from '@/theme';

function monthSummary(receipts: Receipt[]) {
  const from = startOfMonth(new Date()).getTime();
  const month = receipts.filter((r) => new Date(r.issued_at).getTime() >= from);
  const spent = month.reduce((acc, r) => acc + r.total_amount, 0);
  const savings = month.reduce((acc, r) => acc + (r.status === 'done' ? r.savings_exact : 0), 0);
  return { count: month.length, spent, savings, online: spent - savings };
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { data, isLoading, error, refetch, isRefetching } = useReceipts();

  if (isLoading) return <Loading />;
  if (error) return <ErrorState message="Não conseguimos carregar suas notas." onRetry={refetch} />;

  const receipts = data ?? [];
  const summary = monthSummary(receipts);

  return (
    <ScrollView
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingTop: insets.top + 20, paddingHorizontal: 20, paddingBottom: 32, gap: 20 }}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />}
    >
      <View style={{ height: 44, justifyContent: 'center' }}>
        <Logo />
      </View>

      <View style={{ gap: 2 }}>
        <Txt size={13} lh={18} weight="medium" color={colors.muted}>
          {monthTitle(new Date())}
        </Txt>
        <Txt size={28} lh={34} family="display" weight="bold" tracking={-0.02} accessibilityRole="header">
          Seu resumo do mês
        </Txt>
      </View>

      <View style={{ backgroundColor: colors.ink, borderRadius: radius.xxl, padding: 20, gap: 14 }}>
        <View style={{ gap: 4 }}>
          <Txt size={13} lh={18} weight="medium" color={colors.onDarkMuted}>
            Economia possível este mês
          </Txt>
          <Money size={42} lh={50} weight="bold" color={colors.lime} tracking={-0.03} adjustsFontSizeToFit numberOfLines={1}>
            {brl(summary.savings)}
          </Money>
          <Txt size={13} lh={18} color={colors.onDarkMuted}>
            {summary.count === 0
              ? 'Escaneie uma nota para começar'
              : `${percent(summary.spent > 0 ? summary.savings / summary.spent : 0)} do que você gastou, em ${summary.count} ${
                summary.count === 1 ? 'nota' : 'notas'
              }`}
          </Txt>
        </View>
        <View style={{ height: 1, backgroundColor: colors.darkDivider }} />
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt size={12} lh={16} color={colors.onDarkMuted}>
              Pago no mercado
            </Txt>
            <Money size={16} lh={22} color={colors.onDark}>
              {brl(summary.spent)}
            </Money>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt size={12} lh={16} color={colors.onDarkMuted}>
              Mesmos itens online
            </Txt>
            <Money size={16} lh={22} color={colors.onDark}>
              {brl(summary.online)}
            </Money>
          </View>
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/escanear')}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          paddingVertical: 14,
          paddingHorizontal: 16,
          borderRadius: radius.xl,
          backgroundColor: colors.lime,
          opacity: pressed ? 0.85 : 1,
        })}
      >
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            backgroundColor: colors.ink,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <ScanQrCode size={22} color={colors.lime} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt size={16} lh={22} weight="bold">
            Escanear nota fiscal
          </Txt>
          <Txt size={13} lh={18} color={colors.limeInk}>
            Aponte para o QR Code da NFC-e
          </Txt>
        </View>
        <ChevronRight size={20} color={colors.ink} />
      </Pressable>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push({ pathname: '/escanear', params: { modo: 'produto' } })}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          paddingVertical: 14,
          paddingHorizontal: 16,
          marginTop: -8,
          borderRadius: radius.xl,
          backgroundColor: pressed ? colors.bg : colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
        })}
      >
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            backgroundColor: colors.ink,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <ScanBarcode size={22} color={colors.lime} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt size={16} lh={22} weight="bold">
            Escanear produto
          </Txt>
          <Txt size={13} lh={18} color={colors.muted}>
            Na prateleira: veja se sai mais barato online
          </Txt>
        </View>
        <ChevronRight size={20} color={colors.ink} />
      </Pressable>

      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <Txt size={17} lh={22} family="display" weight="bold" accessibilityRole="header">
            Notas recentes
          </Txt>
          {receipts.length > 0 && (
            <Link href="/notas">
              <Txt size={14} lh={20} weight="semibold" color={colors.green}>
                Ver todas
              </Txt>
            </Link>
          )}
        </View>
        {receipts.length === 0 ? (
          <EmptyState
            icon={<ReceiptText size={24} color={colors.muted} />}
            title="Nenhuma nota ainda"
            text="Na próxima ida ao mercado, escaneie o QR Code do cupom e veja o que sairia mais barato na Amazon ou na Shopee."
          />
        ) : (
          <View style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.xl, overflow: 'hidden' }}>
            {receipts.slice(0, 3).map((r, i) => (
              <ReceiptRow key={r.id} receipt={r} first={i === 0} />
            ))}
          </View>
        )}
      </View>
    </ScrollView>
  );
}
