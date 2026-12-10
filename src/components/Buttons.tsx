import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, type PressableProps, StyleSheet, type ViewStyle } from 'react-native';
import { colors, radius } from '@/theme';
import { Txt } from './Txt';

interface CircleButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  icon: ReactNode;
  accessibilityLabel: string;
  variant?: 'light' | 'glass';
}

/** Botão redondo de 44 px do cabeçalho (voltar, compartilhar, lanterna). */
export function CircleButton({ icon, variant = 'light', ...rest }: CircleButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={4}
      {...rest}
      style={({ pressed }) => [
        styles.circle,
        variant === 'light' ? styles.circleLight : styles.circleGlass,
        pressed && { opacity: 0.7 },
      ]}
    >
      {icon}
    </Pressable>
  );
}

interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  label: string;
  icon?: ReactNode;
  trailing?: ReactNode;
  variant?: 'dark' | 'light' | 'lime' | 'danger';
  height?: number;
  loading?: boolean;
  style?: ViewStyle;
}

export function Button({
  label,
  icon,
  trailing,
  variant = 'dark',
  height = 56,
  loading,
  disabled,
  style,
  ...rest
}: ButtonProps) {
  const palette = {
    dark: { bg: colors.ink, fg: colors.onDark, border: colors.ink },
    light: { bg: colors.surface, fg: colors.ink, border: colors.border },
    lime: { bg: colors.lime, fg: colors.ink, border: colors.lime },
    danger: { bg: colors.danger, fg: colors.onDark, border: colors.danger },
  }[variant];
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      {...rest}
      style={({ pressed }) => [
        styles.button,
        { height, backgroundColor: palette.bg, borderColor: palette.border, borderRadius: height >= 56 ? radius.lg : 14 },
        (pressed || disabled) && { opacity: disabled ? 0.5 : 0.85 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={palette.fg} />
      ) : (
        <>
          {icon}
          <Txt size={height >= 52 ? 16 : 14} weight="bold" color={palette.fg}>
            {label}
          </Txt>
          {trailing}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  circle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleLight: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  circleGlass: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderWidth: 1,
    paddingHorizontal: 16,
  },
});
