/** Tokens do design "Save Scan — do cupom à economia". */
export const colors = {
  bg: '#F4F2EC',
  surface: '#FFFFFF',
  ink: '#16181A',
  lime: '#D7F25C',
  limeSoft: '#F7FBE4',
  limeInk: '#3F4520',
  green: '#0B7A4B',
  greenSoft: '#E4F1EA',
  muted: '#5E6168',
  mutedStrong: '#3B3E44',
  border: '#E3E0D7',
  divider: '#EEEBE3',
  dashed: '#CFCBC0',
  segmentBg: '#E9E6DD',
  segmentOff: '#4F5259',
  onDark: '#FFFFFF',
  onDarkMuted: '#B9BCC2',
  darkDivider: '#2E3135',
  scannerBg: '#2B2925',
  scannerCard: '#1F2124',
  scannerCardBorder: '#34373B',
  danger: '#A4262C',
  dangerSoft: '#FBEAEA',
} as const;

export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  display: 'SpaceGrotesk_700Bold',
  displayMedium: 'SpaceGrotesk_500Medium',
  mono: 'JetBrainsMono_500Medium',
  monoBold: 'JetBrainsMono_700Bold',
} as const;

export const radius = {
  sm: 6,
  md: 12,
  lg: 16,
  xl: 18,
  xxl: 20,
  pill: 999,
} as const;

export const shadow = {
  raised: {
    shadowColor: '#16181A',
    shadowOpacity: 0.25,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  segment: {
    shadowColor: '#16181A',
    shadowOpacity: 0.12,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
} as const;
