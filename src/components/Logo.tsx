import Svg, { Path } from 'react-native-svg';
import { View } from 'react-native';
import { colors } from '@/theme';
import { Txt } from './Txt';

/** Cupom com check, o ícone do Save Scan. */
export function ReceiptCheckIcon({ size = 20, color = colors.lime }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M5 3v18l2.5-1.5L10 21l2-1.5 2 1.5 2.5-1.5L19 21V3l-2.5 1.5L14 3l-2 1.5L10 3 7.5 4.5z" />
      <Path d="M9 11l2 2 4-4" />
    </Svg>
  );
}

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size * 0.28,
          backgroundColor: colors.ink,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ReceiptCheckIcon size={size * 0.56} />
      </View>
      <Txt size={20} lh={24} family="display" weight="bold" tracking={-0.02}>
        Save Scan
      </Txt>
    </View>
  );
}
