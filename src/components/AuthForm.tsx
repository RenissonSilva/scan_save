import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, type TextInputProps, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radius } from '@/theme';
import { Logo } from './Logo';
import { Txt } from './Txt';

export function AuthScreen({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24, paddingHorizontal: 20, gap: 28 }}
      >
        <Logo />
        <View style={{ gap: 6 }}>
          <Txt size={28} lh={34} family="display" weight="bold" tracking={-0.02} accessibilityRole="header">
            {title}
          </Txt>
          <Txt size={15} lh={21} color={colors.muted}>
            {subtitle}
          </Txt>
        </View>
        <View style={{ gap: 14 }}>{children}</View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Txt size={13} lh={18} weight="semibold" color={colors.mutedStrong} nativeID={`label-${label}`}>
        {label}
      </Txt>
      <TextInput
        accessibilityLabelledBy={`label-${label}`}
        accessibilityLabel={label}
        placeholderTextColor="#8A8D93"
        {...props}
        style={{
          height: 52,
          borderRadius: radius.md + 2,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          paddingHorizontal: 14,
          fontFamily: fonts.regular,
          fontSize: 16,
          color: colors.ink,
        }}
      />
    </View>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ padding: 12, borderRadius: radius.md, backgroundColor: colors.dangerSoft }}
    >
      <Txt size={14} lh={20} color={colors.danger}>
        {message}
      </Txt>
    </View>
  );
}
