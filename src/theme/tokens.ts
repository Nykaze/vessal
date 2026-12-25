/**
 * Tokens visuais do Vessal — "Caderno de Cartografia em Ardósia & Latão"
 * Todos os pares de texto principal/secundário atendem contraste >= 4.5:1.
 */
export const colors = {
  bgBase: '#121518',
  bgSurface: '#1A1F24',
  bgElevated: '#232A31',
  bgOverlay: 'rgba(10, 12, 15, 0.78)',

  borderSubtle: '#2E3740',
  borderStrong: '#465360',

  textPrimary: '#EDF1F5',
  textSecondary: '#A8B5C2',
  textMuted: '#8392A1',
  textOnAccent: '#121518',

  accentPrimary: '#C99A45',
  accentPrimaryPressed: '#B08436',
  accentSecondary: '#4FA997',
  accentSecondaryPressed: '#3F8E7E',

  dangerBg: '#B83B3B',
  dangerText: '#F08585',
  dangerSurface: '#2C1719',
  dangerBorder: '#6B282B',

  gmBadgeBg: '#2F2516',
  gmBadgeText: '#E6BE6A',
  gmBorder: '#7D6027',

  playerBadgeBg: '#162926',
  playerBadgeText: '#7CD1BF',
  playerBorder: '#2C635A',

  warningBg: '#332613',
  warningBorder: '#8C6726',
  warningText: '#F0C978',

  white: '#FFFFFF',
  black: '#000000',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 6,
  md: 10,
  lg: 14,
  pill: 999,
} as const;

export const iconSize = {
  sm: 16,
  md: 20,
  lg: 24,
} as const;

export const touchTarget = {
  minHeight: 48,
} as const;

export const type = {
  display: { fontSize: 28, fontWeight: '700' as const, lineHeight: 34, letterSpacing: -0.4 },
  title: { fontSize: 20, fontWeight: '700' as const, lineHeight: 26, letterSpacing: -0.2 },
  heading: { fontSize: 16, fontWeight: '600' as const, lineHeight: 22 },
  body: { fontSize: 15, fontWeight: '400' as const, lineHeight: 22 },
  bodyStrong: { fontSize: 15, fontWeight: '600' as const, lineHeight: 22 },
  caption: { fontSize: 13, fontWeight: '400' as const, lineHeight: 18 },
  label: { fontSize: 13, fontWeight: '600' as const, lineHeight: 18 },
  mono: { fontFamily: 'monospace' as const, fontSize: 14, lineHeight: 20 },
} as const;
