import { Pressable, View } from 'react-native';
import { colors, radius, shadow } from '@/theme';
import { Money, Txt } from './Txt';

interface Option<T extends string> {
  value: T;
  label: string;
  caption: string;
}

export function SegmentedToggle<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
}: {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel: string;
}) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={{
        flexDirection: 'row',
        gap: 4,
        padding: 4,
        borderRadius: 14,
        backgroundColor: colors.segmentBg,
      }}
    >
      {options.map((opt) => {
        const on = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => onChange(opt.value)}
            style={[
              {
                flex: 1,
                height: 52,
                borderRadius: 11,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 2,
                backgroundColor: on ? colors.surface : 'transparent',
              },
              on && shadow.segment,
            ]}
          >
            <Txt size={14} lh={18} weight="bold" color={on ? colors.ink : colors.segmentOff}>
              {opt.label}
            </Txt>
            <Money size={12} lh={16} color={on ? colors.ink : colors.segmentOff}>
              {opt.caption}
            </Money>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({
  label,
  count,
  countColor,
  selected,
  onPress,
}: {
  label: string;
  count: number;
  countColor: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        height: 44,
        paddingHorizontal: 14,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: selected ? colors.ink : colors.border,
        backgroundColor: selected ? colors.ink : colors.surface,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
      }}
    >
      <Txt size={13} weight="semibold" color={selected ? colors.onDark : colors.ink}>
        {label}
      </Txt>
      <Money size={13} color={selected ? colors.lime : countColor}>
        {String(count)}
      </Money>
    </Pressable>
  );
}
