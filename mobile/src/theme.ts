// Shared tokens, kept in step with tailwind.config.js on the web app.
// Colours, radii and the type scale are the same values the web build uses,
// so a screen on the phone reads as the same product as the browser.
export const colors = {
  ink: '#0B0B14',
  inkSoft: '#5C5C70',
  inkFaint: '#8B8B9E',
  inkMute: '#BDBDCA',
  paper: '#FBF8F2',
  paperSunk: '#F3EFE7',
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
  sun: '#FFD43B',
  sunSoft: '#FFF6D4',
  sunInk: '#B98600',
  grape: '#7A3FF2',
  grapeSoft: '#F1EAFF',
  sky: '#CFE2FF',
  skySoft: '#EAF2FF',
  skyInk: '#2A6BE0',
  mintInk: '#1C7C4A',
  line: 'rgba(11,11,20,0.10)',
  lineSoft: 'rgba(11,11,20,0.06)',
  white: '#FFFFFF',
};

// Web controls are 10px, cards 20px, hero panels 26px.
export const radius = { sm: 8, md: 10, lg: 20, xl: 26, pill: 999 };

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };

export const typography = {
  display: { fontSize: 30, fontWeight: '700' as const, color: colors.ink, letterSpacing: -0.8, lineHeight: 35 },
  h2: { fontSize: 21, fontWeight: '700' as const, color: colors.ink, letterSpacing: -0.3 },
  h3: { fontSize: 16, fontWeight: '700' as const, color: colors.ink },
  body: { fontSize: 15, color: colors.ink, lineHeight: 22 },
  small: { fontSize: 13, color: colors.inkSoft, lineHeight: 19 },
  tiny: { fontSize: 12, fontWeight: '600' as const, color: colors.inkSoft },
};
