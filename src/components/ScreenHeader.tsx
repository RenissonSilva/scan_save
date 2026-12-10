import { router } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { colors } from '@/theme';
import { CircleButton } from './Buttons';
import { Txt } from './Txt';

interface Props {
  title: string;
  /** Ação à direita (ex.: compartilhar). Sem ela, guarda o espaço para centralizar o título. */
  right?: ReactNode;
  onBack?: () => void;
  backLabel?: string;
}

export function ScreenHeader({ title, right, onBack, backLabel = 'Voltar' }: Props) {
  return (
    <View style={{ height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <CircleButton
        accessibilityLabel={backLabel}
        icon={<ArrowLeft size={20} color={colors.ink} strokeWidth={2} />}
        onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
      />
      <Txt size={17} lh={22} family="display" weight="bold" accessibilityRole="header">
        {title}
      </Txt>
      {right ?? <View style={{ width: 44 }} />}
    </View>
  );
}
