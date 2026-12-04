// Shared tokens, kept in step with tailwind.config.js on the web app.
export const colors = {
  ink: '#0B0B14',
  inkSoft: '#5C5C70',
  inkFaint: '#8B8B9E',
  paper: '#FBF8F2',
  card: '#FFFFFF',
  brand: '#0B57FF',
  brandSoft: '#E8EFFF',
  brandDark: '#0040CC',
  accent: '#FF7A1A',
  accentSoft: '#FFF0E2',
  good: '#0F9D58',
  goodSoft: '#E3F6EC',
  bad: '#E5484D',
  badSoft: '#FDEBEC',
  line: 'rgba(11,11,20,0.10)',
  lineSoft: 'rgba(11,11,20,0.06)',
  white: '#FFFFFF',
};

export const radius = { sm: 8, md: 12, lg: 16, pill: 999 };

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };

export const typography = {
  display: { fontSize: 28, fontWeight: '600' as const, color: colors.ink, letterSpacing: -0.5 },
  h2: { fontSize: 20, fontWeight: '600' as const, color: colors.ink },
  h3: { fontSize: 16, fontWeight: '600' as const, color: colors.ink },
  body: { fontSize: 15, color: colors.ink, lineHeight: 22 },
  small: { fontSize: 13, color: colors.inkSoft, lineHeight: 19 },
  tiny: { fontSize: 12, fontWeight: '600' as const, color: colors.inkFaint },
};
