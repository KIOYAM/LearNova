import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, StyleProp, Text, TextInput, TextInputProps, View, ViewStyle,
} from 'react-native';
import { colors, radius, space, typography } from './theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function T({ variant = 'body', children, style, numberOfLines }: { variant?: keyof typeof typography; children: ReactNode; style?: any; numberOfLines?: number }) {
  return <Text numberOfLines={numberOfLines} style={[typography[variant], style]}>{children}</Text>;
}

/** The flat brand mark, drawn with views so it matches the web glyph. */
export function BrandMark({ size = 36, tone = 'light' }: { size?: number; tone?: 'light' | 'brand' }) {
  const bar = Math.round(size * 0.11);
  const gap = Math.round(size * 0.07);
  const width = Math.round(size * 0.42);
  const height = bar * 3 + gap * 2;
  const ink = tone === 'brand' ? colors.white : colors.brand;
  return (
    <View
      style={{
        width: size, height: size, borderRadius: Math.round(size * 0.28),
        backgroundColor: tone === 'brand' ? colors.brand : colors.white,
        borderWidth: tone === 'brand' ? 0 : 1, borderColor: colors.lineSoft,
        alignItems: 'center', justifyContent: 'center',
      }}
    >
      <View style={{ width, height }}>
        <View style={{ position: 'absolute', left: 0, top: 0, width: bar, height, borderRadius: bar / 2, backgroundColor: ink }} />
        <View style={{ position: 'absolute', left: bar + gap, top: 0, width: width - bar - gap, height: bar, borderRadius: bar / 2, backgroundColor: ink }} />
        <View style={{ position: 'absolute', left: bar + gap, top: (height - bar) / 2, width: width - bar - gap, height: bar, borderRadius: bar / 2, backgroundColor: ink }} />
        <View style={{ position: 'absolute', left: bar + gap, bottom: 0, width: width - bar - gap, height: bar, borderRadius: bar / 2, backgroundColor: ink }} />
      </View>
    </View>
  );
}

export function Wordmark({ size = 20, color = colors.ink }: { size?: number; color?: string }) {
  return <Text style={{ fontSize: size, fontWeight: '700', letterSpacing: -0.6, color }}>Learnova</Text>;
}

/**
 * The hand-drawn underline that sits under section titles on the web. Drawn
 * from two rotated bars so the mobile build carries the same signature detail
 * without an SVG dependency.
 */
export function InkUnderline({ width = 56 }: { width?: number }) {
  return (
    <View style={{ height: 6, width, marginTop: 3 }} accessibilityElementsHidden importantForAccessibility="no">
      <View style={{ position: 'absolute', top: 1, left: 0, width, height: 2.4, borderRadius: 2, backgroundColor: colors.accent, opacity: 0.75, transform: [{ rotate: '-1.2deg' }] }} />
      <View style={{ position: 'absolute', top: 4.4, left: 4, width: width * 0.6, height: 1.4, borderRadius: 1, backgroundColor: colors.accent, opacity: 0.35, transform: [{ rotate: '0.6deg' }] }} />
    </View>
  );
}

export function Screen({ children, scroll = true, onRefresh, refreshing, contentStyle }: {
  children: ReactNode;
  scroll?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  if (!scroll) return <View style={[styles.screen, contentStyle]}>{children}</View>;
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, contentStyle]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      refreshControl={onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor={colors.brand} colors={[colors.brand]} /> : undefined}
    >
      {children}
    </ScrollView>
  );
}

export function Header({ title, subtitle, onBack, right, eyebrow }: { title: string; subtitle?: string; onBack?: () => void; right?: ReactNode; eyebrow?: string }) {
  return (
    <View style={styles.header}>
      <View style={{ flex: 1 }}>
        {onBack ? (
          <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Go back" hitSlop={12} style={styles.back}>
            <Ionicons name="chevron-back" size={16} color={colors.brand} />
            <Text style={styles.backLabel}>Back</Text>
          </Pressable>
        ) : null}
        {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
        <T variant="display">{title}</T>
        {subtitle ? <T variant="small" style={{ marginTop: 3 }}>{subtitle}</T> : null}
      </View>
      {right}
    </View>
  );
}

export function SectionTitle({ title, subtitle, action, onAction, style }: {
  title: string;
  subtitle?: string;
  action?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ marginTop: space.xl, marginBottom: space.md }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T variant="h2">{title}</T>
          <InkUnderline />
          {subtitle ? <T variant="small" style={{ marginTop: 5 }}>{subtitle}</T> : null}
        </View>
        {action ? (
          <Pressable onPress={onAction} accessibilityRole="button" hitSlop={10}>
            <Text style={styles.sectionAction}>{action}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function Button({ title, onPress, variant = 'primary', loading, disabled, style }: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'ghost' | 'soft' | 'danger';
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const palette = variant === 'primary'
    ? { backgroundColor: colors.brand, borderColor: colors.brand, color: colors.white }
    : variant === 'danger'
      ? { backgroundColor: colors.white, borderColor: 'rgba(229,72,77,0.35)', color: colors.bad }
      : variant === 'soft'
        ? { backgroundColor: colors.brandSoft, borderColor: 'transparent', color: colors.brand }
        : { backgroundColor: colors.white, borderColor: colors.line, color: colors.ink };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: Boolean(loading) }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: palette.backgroundColor, borderColor: palette.borderColor, opacity: disabled ? 0.5 : pressed ? 0.88 : 1, transform: [{ scale: pressed ? 0.99 : 1 }] }, style]}
    >
      {loading ? <ActivityIndicator size="small" color={palette.color} /> : <Text style={[styles.buttonLabel, { color: palette.color }]}>{title}</Text>}
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

/** Title/subtitle row with a hairline, matching the web CardHead. */
export function CardHead({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <View style={styles.cardHead}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T variant="h3">{title}</T>
        {subtitle ? <T variant="small" style={{ marginTop: 2 }}>{subtitle}</T> : null}
      </View>
      {action}
    </View>
  );
}

export function Badge({ label, tone = 'neutral', children }: { label?: string; tone?: 'neutral' | 'good' | 'bad' | 'brand' | 'warn'; children?: ReactNode }) {
  const map = {
    neutral: { bg: colors.paper, fg: colors.inkSoft, border: colors.line },
    good: { bg: colors.goodSoft, fg: colors.good, border: 'rgba(15,157,88,0.25)' },
    bad: { bg: colors.badSoft, fg: colors.bad, border: 'rgba(229,72,77,0.25)' },
    brand: { bg: colors.brandSoft, fg: colors.brand, border: 'rgba(11,87,255,0.2)' },
    warn: { bg: colors.accentSoft, fg: colors.accent, border: 'rgba(255,122,26,0.25)' },
  }[tone];
  return (
    <View style={{ backgroundColor: map.bg, borderColor: map.border, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 2, alignSelf: 'flex-start' }}>
      <Text style={{ color: map.fg, fontSize: 11, fontWeight: '600' }}>{label ?? children}</Text>
    </View>
  );
}

export function Avatar({ name, size = 38, tone = 'brand' }: { name: string; size?: number; tone?: 'brand' | 'neutral' | 'warn' }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase()).join('') || '?';
  const map = tone === 'warn'
    ? { bg: colors.accentSoft, fg: colors.accent }
    : tone === 'neutral'
      ? { bg: colors.paperSunk, fg: colors.inkSoft }
      : { bg: colors.brandSoft, fg: colors.brand };
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: map.bg, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: Math.round(size * 0.36), fontWeight: '700', color: map.fg }}>{initials}</Text>
    </View>
  );
}

export function IconTile({ icon, tone = 'sky', size = 44 }: { icon: IconName; tone?: 'sky' | 'mint' | 'sun' | 'grape' | 'accent' | 'brand'; size?: number }) {
  const map = {
    sky: { bg: colors.skySoft, fg: colors.skyInk },
    mint: { bg: '#E7F6EE', fg: colors.mintInk },
    sun: { bg: colors.sunSoft, fg: colors.sunInk },
    grape: { bg: colors.grapeSoft, fg: colors.grape },
    accent: { bg: colors.accentSoft, fg: colors.accent },
    brand: { bg: colors.brandSoft, fg: colors.brand },
  }[tone];
  return (
    <View style={{ width: size, height: size, borderRadius: Math.round(size * 0.34), backgroundColor: map.bg, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={icon} size={Math.round(size * 0.46)} color={map.fg} />
    </View>
  );
}

export function Field({ label, hint, error, multiline, ...rest }: TextInputProps & { label: string; hint?: string; error?: string }) {
  return (
    <View style={{ marginBottom: space.md }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        {...rest}
        multiline={multiline}
        placeholderTextColor={colors.inkFaint}
        style={[styles.input, multiline ? { minHeight: 84, textAlignVertical: 'top' } : null, error ? { borderColor: colors.bad } : null]}
        accessibilityLabel={rest.accessibilityLabel ?? label}
      />
      {error ? <Text style={{ color: colors.bad, fontSize: 12, marginTop: 4 }}>{error}</Text> : hint ? <Text style={{ color: colors.inkFaint, fontSize: 12, marginTop: 4 }}>{hint}</Text> : null}
    </View>
  );
}

export function SearchField({ value, onChangeText, placeholder = 'Search' }: { value: string; onChangeText: (value: string) => void; placeholder?: string }) {
  return (
    <View style={styles.search}>
      <Ionicons name="search" size={17} color={colors.inkFaint} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.inkFaint}
        style={styles.searchInput}
        accessibilityLabel={placeholder}
        autoCapitalize="none"
        returnKeyType="search"
      />
      {value ? (
        <Pressable onPress={() => onChangeText('')} accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8}>
          <Ionicons name="close-circle" size={17} color={colors.inkFaint} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function Segmented<T extends string>({ options, value, onChange }: { options: Array<{ value: T; label: string }>; value: T; onChange: (value: T) => void }) {
  return (
    <View style={styles.segmented}>
      {options.map(option => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[styles.segment, active ? styles.segmentActive : null]}
          >
            <Text style={[styles.segmentLabel, active ? { color: colors.brand } : null]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Stat({ label, value, note, icon }: { label: string; value: string | number; note?: string; icon?: IconName }) {
  return (
    <View style={styles.stat}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <Text style={styles.statLabel}>{label}</Text>
        {icon ? <Ionicons name={icon} size={15} color={colors.inkFaint} /> : null}
      </View>
      <Text style={styles.statValue}>{value}</Text>
      {note ? <Text style={styles.statNote}>{note}</Text> : null}
    </View>
  );
}

/** The dashboard variant: icon tile, figure, then label. */
export function StatTile({ label, value, icon, tone = 'brand' }: { label: string; value: string | number; icon: IconName; tone?: 'sky' | 'mint' | 'sun' | 'grape' | 'accent' | 'brand' }) {
  const map = {
    sky: { bg: colors.skySoft, fg: colors.skyInk },
    mint: { bg: '#E7F6EE', fg: colors.mintInk },
    sun: { bg: colors.sunSoft, fg: colors.sunInk },
    grape: { bg: colors.grapeSoft, fg: colors.grape },
    accent: { bg: colors.accentSoft, fg: colors.accent },
    brand: { bg: colors.brandSoft, fg: colors.brand },
  }[tone];
  return (
    <View style={styles.statTile}>
      <View style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: map.bg, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={15} color={map.fg} />
      </View>
      <Text style={styles.statTileValue}>{value}</Text>
      <Text style={styles.statTileLabel}>{label}</Text>
    </View>
  );
}

export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <View style={styles.empty}>
      <Ionicons name="book-outline" size={38} color={colors.inkMute} />
      <Text style={styles.emptyTitle}>{title}</Text>
      {hint ? <Text style={styles.emptyHint}>{hint}</Text> : null}
      {action ? <View style={{ marginTop: 8 }}>{action}</View> : null}
    </View>
  );
}

export function Loader({ label = 'Loading…' }: { label?: string }) {
  return (
    <View style={{ paddingVertical: 40, alignItems: 'center', gap: 8 }}>
      <ActivityIndicator color={colors.brand} />
      <Text style={{ color: colors.inkSoft, fontSize: 13 }}>{label}</Text>
    </View>
  );
}

export function Notice({ tone = 'error', children }: { tone?: 'error' | 'info' | 'success'; children: ReactNode }) {
  const map = tone === 'error' ? { bg: colors.badSoft, fg: colors.bad } : tone === 'success' ? { bg: colors.goodSoft, fg: colors.good } : { bg: colors.paperSunk, fg: colors.inkSoft };
  return <View style={{ backgroundColor: map.bg, borderRadius: radius.md, padding: 12, marginBottom: space.md }}><Text style={{ color: map.fg, fontSize: 13 }}>{children}</Text></View>;
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8 }, style]}>{children}</View>;
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[{ height: 1, backgroundColor: colors.lineSoft }, style]} />;
}

export function Progress({ value, tone = 'brand' }: { value: number; tone?: 'brand' | 'good' | 'bad' }) {
  const width = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <View style={{ height: 8, borderRadius: 99, backgroundColor: 'rgba(11,11,20,0.08)', overflow: 'hidden' }}>
      <View style={{ width: `${width}%` as `${number}%`, height: '100%', borderRadius: 99, backgroundColor: tone === 'good' ? colors.good : tone === 'bad' ? colors.bad : colors.brand }} />
    </View>
  );
}

export const text = {
  tiny: typography.tiny,
  small: typography.small,
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { padding: space.lg, paddingBottom: 44 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: space.lg },
  back: { flexDirection: 'row', alignItems: 'center', gap: 1, marginBottom: 8, alignSelf: 'flex-start' },
  backLabel: { color: colors.brand, fontWeight: '600', fontSize: 14 },
  eyebrow: { fontSize: 12, fontWeight: '600', color: colors.inkSoft, marginBottom: 3 },
  sectionAction: { fontSize: 13, fontWeight: '700', color: colors.inkSoft },
  button: { minHeight: 44, borderRadius: radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  buttonLabel: { fontSize: 14, fontWeight: '700' },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.lineSoft, padding: space.lg, marginBottom: space.md },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingBottom: 10, marginBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.lineSoft },
  fieldLabel: { fontSize: 12, fontWeight: '600', color: colors.inkSoft, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 11, fontSize: 15, color: colors.ink, backgroundColor: colors.white },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.white, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.lineSoft, paddingHorizontal: 14, paddingVertical: 10, marginBottom: space.md },
  searchInput: { flex: 1, fontSize: 15, color: colors.ink, paddingVertical: 1 },
  segmented: { flexDirection: 'row', backgroundColor: 'rgba(11,11,20,0.05)', borderRadius: radius.pill, padding: 3, marginBottom: space.md },
  segment: { flex: 1, paddingVertical: 8, borderRadius: radius.pill, alignItems: 'center' },
  segmentActive: { backgroundColor: colors.white },
  segmentLabel: { fontSize: 13, fontWeight: '600', color: colors.inkSoft },
  stat: { flex: 1, minWidth: 130, backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.lineSoft, padding: 13 },
  statLabel: { fontSize: 11, fontWeight: '600', color: colors.inkSoft, flexShrink: 1 },
  statValue: { fontSize: 24, fontWeight: '700', color: colors.ink, marginTop: 3, letterSpacing: -0.4 },
  statNote: { fontSize: 11, color: colors.inkSoft, marginTop: 1 },
  statTile: { flex: 1, backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.lineSoft, padding: 12 },
  statTileValue: { fontSize: 21, fontWeight: '700', color: colors.ink, marginTop: 8, letterSpacing: -0.5 },
  statTileLabel: { fontSize: 11, fontWeight: '600', color: colors.inkSoft, marginTop: 1 },
  empty: { borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(11,11,20,0.15)', borderRadius: radius.lg, paddingVertical: 26, paddingHorizontal: 20, backgroundColor: 'rgba(255,255,255,0.55)', alignItems: 'center' },
  emptyTitle: { fontWeight: '700', color: colors.ink, fontSize: 17, textAlign: 'center', marginTop: 6 },
  emptyHint: { color: colors.inkSoft, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 4 },
});
