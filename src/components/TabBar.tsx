import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { House, type LucideIcon, ReceiptText, ScanQrCode, TrendingDown, User } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { colors, shadow } from '@/theme';
import { Txt } from './Txt';

const TABS: ({ name: string; label: string; Icon: LucideIcon } | 'scan')[] = [
  { name: 'index', label: 'Início', Icon: House },
  { name: 'notas', label: 'Notas', Icon: ReceiptText },
  'scan',
  { name: 'economia', label: 'Economia', Icon: TrendingDown },
  { name: 'perfil', label: 'Perfil', Icon: User },
];

export function TabBar({ state, navigateToTab, insets }: BottomTabBarProps) {
  const active = state.routes[state.index]?.name;

  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        paddingTop: 8,
        paddingHorizontal: 8,
        paddingBottom: Math.max(insets.bottom, 12),
        backgroundColor: colors.surface,
        borderTopWidth: 1,
        borderTopColor: colors.border,
      }}
    >
      {TABS.map((tab) => {
        if (tab === 'scan') {
          return (
            <View key="scan" style={{ flex: 1, alignItems: 'center' }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Escanear nota fiscal ou produto"
                onPress={() => router.push('/escanear')}
                style={({ pressed }) => [
                  {
                    width: 56,
                    height: 56,
                    marginTop: -24,
                    borderRadius: 18,
                    backgroundColor: colors.ink,
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: pressed ? 0.85 : 1,
                  },
                  shadow.raised,
                ]}
              >
                <ScanQrCode size={26} color={colors.lime} strokeWidth={2} />
              </Pressable>
            </View>
          );
        }
        const route = state.routes.find((r) => r.name === tab.name);
        const selected = active === tab.name;
        const color = selected ? colors.ink : colors.muted;
        return (
          <Pressable
            key={tab.name}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => route && navigateToTab(route.key)}
            style={{ flex: 1, alignItems: 'center', gap: 4, minHeight: 48, paddingTop: 4 }}
          >
            <tab.Icon size={22} color={color} strokeWidth={2} />
            <Txt size={11} lh={14} weight={selected ? 'bold' : 'semibold'} color={color}>
              {tab.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}
