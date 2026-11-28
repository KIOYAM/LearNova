export const colors = {
  ink: '#211f45',
  inkSoft: '#5a5691',
  inkFaint: '#9a97b8',
  paper: '#f7f5f0',
  card: '#ffffff',
  brand: '#3b3a8f',
  brandSoft: '#ecebff',
  accent: '#c2703d',
  accentSoft: '#fbeade',
  good: '#1f7a53',
  goodSoft: '#e2f3ea',
  bad: '#b23b3b',
  badSoft: '#fbe7e7',
  line: 'rgba(33,31,69,0.12)',
  lineSoft: 'rgba(33,31,69,0.06)',
  white: '#ffffff',
};

export const radius = { sm: 10, md: 14, lg: 20, pill: 999 };

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };

export const typography = {
  display: { fontSize: 28, fontWeight: '700' as const, color: colors.ink, letterSpacing: -0.4 },
  h2: { fontSize: 20, fontWeight: '700' as const, color: colors.ink },
  h3: { fontSize: 16, fontWeight: '600' as const, color: colors.ink },
  body: { fontSize: 15, color: colors.ink, lineHeight: 21 },
  small: { fontSize: 13, color: colors.inkSoft, lineHeight: 18 },
  tiny: { fontSize: 11, color: colors.inkFaint, letterSpacing: 0.6, textTransform: 'uppercase' as const },
};
