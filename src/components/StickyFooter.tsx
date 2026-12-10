import type { PropsWithChildren } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/theme';

/** Barra fixa no rodapé com o botão principal da tela. */
export function StickyFooter({ children }: PropsWithChildren) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        paddingTop: 12,
        paddingHorizontal: 16,
        paddingBottom: Math.max(insets.bottom, 12) + 12,
        backgroundColor: colors.bg,
        borderTopWidth: 1,
        borderTopColor: colors.border,
        flexDirection: 'row',
        gap: 10,
      }}
    >
      {children}
    </View>
  );
}

/** Espaço no fim do conteúdo para não ficar atrás do StickyFooter. */
export const FOOTER_SPACE = 120;
