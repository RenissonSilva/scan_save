import { CircleAlert, Clock } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { colors, radius } from '@/theme';
import { Button } from './Buttons';
import { Txt } from './Txt';

export function Loading() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <ActivityIndicator color={colors.ink} />
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 }}>
      <CircleAlert size={28} color={colors.danger} />
      <Txt size={15} lh={20} align="center" color={colors.mutedStrong}>
        {message}
      </Txt>
      {onRetry && <Button label="Tentar de novo" variant="light" height={48} onPress={onRetry} />}
    </View>
  );
}

export function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return (
    <View
      style={{
        alignItems: 'center',
        gap: 8,
        paddingVertical: 28,
        paddingHorizontal: 20,
        borderRadius: radius.xl,
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: colors.dashed,
      }}
    >
      {icon}
      <Txt size={16} lh={22} family="display" weight="bold" align="center">
        {title}
      </Txt>
      <Txt size={14} lh={20} color={colors.muted} align="center">
        {text}
      </Txt>
      {action}
    </View>
  );
}

/** Aviso de "comparando preços" ou de erro na comparação. */
export function CompareStatus({
  state,
  message,
  action,
}: {
  state: 'comparing' | 'error' | 'notice';
  message: string;
  action?: ReactNode;
}) {
  const palette = {
    comparing: { bg: colors.limeSoft, border: '#E5EFB8' },
    error: { bg: colors.dangerSoft, border: '#F1C9CB' },
    notice: { bg: colors.surface, border: colors.border },
  }[state];
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 14,
        borderRadius: radius.xl,
        backgroundColor: palette.bg,
        borderWidth: 1,
        borderColor: palette.border,
      }}
    >
      {state === 'comparing' ? (
        <ActivityIndicator color={colors.ink} />
      ) : state === 'error' ? (
        <CircleAlert size={20} color={colors.danger} />
      ) : (
        <Clock size={20} color={colors.mutedStrong} />
      )}
      <Txt size={14} lh={20} color={colors.mutedStrong} style={{ flex: 1 }}>
        {message}
      </Txt>
      {action}
    </View>
  );
}
