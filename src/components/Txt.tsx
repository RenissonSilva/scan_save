import { Text, type TextProps, type TextStyle } from 'react-native';
import { colors, fonts } from '@/theme';

type Family = 'sans' | 'display' | 'mono';
type Weight = 'regular' | 'medium' | 'semibold' | 'bold';

export interface TxtProps extends TextProps {
  size?: number;
  /** line-height em px; padrão ≈ 1,33 × size */
  lh?: number;
  weight?: Weight;
  family?: Family;
  color?: string;
  align?: TextStyle['textAlign'];
  /** letter-spacing em "em", como no design (ex.: -0.02) */
  tracking?: number;
}

function fontFor(family: Family, weight: Weight): string {
  if (family === 'display') return weight === 'bold' || weight === 'semibold' ? fonts.display : fonts.displayMedium;
  if (family === 'mono') return weight === 'bold' || weight === 'semibold' ? fonts.monoBold : fonts.mono;
  return { regular: fonts.regular, medium: fonts.medium, semibold: fonts.semibold, bold: fonts.bold }[weight];
}

export function Txt({
  size = 15,
  lh,
  weight = 'regular',
  family = 'sans',
  color = colors.ink,
  align,
  tracking,
  style,
  ...rest
}: TxtProps) {
  return (
    <Text
      {...rest}
      style={[
        {
          fontFamily: fontFor(family, weight),
          fontSize: size,
          lineHeight: lh ?? Math.round(size * 1.33),
          color,
          textAlign: align,
          letterSpacing: tracking ? tracking * size : undefined,
        },
        style,
      ]}
    />
  );
}

/** Valores em reais: sempre JetBrains Mono, como no design. */
export function Money(props: Omit<TxtProps, 'family'>) {
  return <Txt weight="medium" {...props} family="mono" />;
}
