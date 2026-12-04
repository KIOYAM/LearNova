import { ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle,
} from 'react-native';
import { colors, radius, space, typography } from './theme';

export function T({ variant = 'body', children, style, numberOfLines }: { variant?: keyof typeof typography; children: ReactNode; style?: any; numberOfLines?: number }) {
  return <Text numberOfLines={numberOfLines} style={[typography[variant], style]}>{children}</Text>;
}

/** The flat brand mark, drawn with views so it matches the web glyph. */
export function BrandMark({ size = 36 }: { size?: number }) {
  const bar = Math.round(size * 0.11);
  const gap = Math.round(size * 0.07);
  const width = Math.round(size * 0.42);
  const height = bar * 3 + gap * 2;
  return (
    <View
      style={{
        width: size, height: size, borderRadius: Math.round(size * 0.28),
        backgroundColor: colors.white, borderWidth: 1, borderColor: colors.lineSoft,
        alignItems: 'center', justifyContent: 'center',
      }}
    >
      <View style={{ width, height }}>
        <View style={{ position: 'absolute', left: 0, top: 0, width: bar, height, borderRadius: bar / 2, backgroundColor: colors.brand }} />
        <View style={{ position: 'absolute', left: bar + gap, top: 0, width: width - bar - gap, height: bar, borderRadius: bar / 2, backgroundColor: colors.brand }} />
        <View style={{ position: 'absolute', left: bar + gap, top: (height - bar) / 2, width: width - bar - gap, height: bar, borderRadius: bar / 2, backgroundColor: colors.brand }} />
        <View style={{ position: 'absolute', left: bar + gap, bottom: 0, width: width - bar - gap, height: bar, borderRadius: bar / 2, backgroundColor: colors.brand }} />
      </View>
    </View>
  );
}

export function Screen({ children, scroll = true, onRefresh, refreshing, contentStyle }: {
  children: ReactNode;
  scroll?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  contentStyle?: ViewStyle;
}) {
  if (!scroll) return <View style={[styles.screen, contentStyle]}>{children}</View>;
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, contentStyle]}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor={colors.brand} /> : undefined}
    >
      {children}
    </ScrollView>
  );
}

export function Header({ title, subtitle, onBack, right }: { title: string; subtitle?: string; onBack?: () => void; right?: ReactNode }) {
  return (
    <View style={styles.header}>
      <View style={{ flex: 1 }}>
        {onBack ? (
          <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Go back" hitSlop={12} style={{ marginBottom: 6 }}>
            <Text style={{ color: colors.brand, fontWeight: '700', fontSize: 14 }}>‹ Back</Text>
          </Pressable>
        ) : null}
        <T variant="display">{title}</T>
        {subtitle ? <T variant="small" style={{ marginTop: 2 }}>{subtitle}</T> : null}
      </View>
      {right}
    </View>
  );
}

export function Button({ title, onPress, variant = 'primary', loading, disabled, style }: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'ghost' | 'soft' | 'danger';
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const palette = variant === 'primary'
    ? { backgroundColor: colors.brand, borderColor: colors.brand, color: colors.white }
    : variant === 'danger'
      ? { backgroundColor: colors.badSoft, borderColor: 'rgba(229,72,77,0.35)', color: colors.bad }
      : variant === 'soft'
        ? { backgroundColor: colors.brandSoft, borderColor: 'rgba(11,87,255,0.2)', color: colors.brand }
        : { backgroundColor: colors.card, borderColor: colors.line, color: colors.ink };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: Boolean(loading) }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: palette.backgroundColor, borderColor: palette.borderColor, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 }, style]}
    >
      {loading ? <ActivityIndicator size="small" color={palette.color} /> : <Text style={[styles.buttonLabel, { color: palette.color }]}>{title}</Text>}
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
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
      <Text style={{ color: map.fg, fontSize: 11, fontWeight: '700' }}>{label ?? children}</Text>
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

export function Stat({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
      {note ? <Text style={{ color: colors.inkFaint, fontSize: 11 }}>{note}</Text> : null}
    </View>
  );
}

export function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <View style={styles.empty}>
      <Text style={{ fontWeight: '700', color: colors.ink, fontSize: 16, textAlign: 'center' }}>{title}</Text>
      {hint ? <Text style={{ color: colors.inkSoft, fontSize: 13, textAlign: 'center', marginTop: 4 }}>{hint}</Text> : null}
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
  const map = tone === 'error' ? { bg: colors.badSoft, fg: colors.bad } : tone === 'success' ? { bg: colors.goodSoft, fg: colors.good } : { bg: colors.paper, fg: colors.inkSoft };
  return <View style={{ backgroundColor: map.bg, borderRadius: radius.md, padding: 12, marginBottom: space.md }}><Text style={{ color: map.fg, fontSize: 13 }}>{children}</Text></View>;
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8 }, style]}>{children}</View>;
}

export function Progress({ value, tone = 'brand' }: { value: number; tone?: 'brand' | 'good' | 'bad' }) {
  const width = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <View style={{ height: 7, borderRadius: 99, backgroundColor: 'rgba(11,11,20,0.08)', overflow: 'hidden' }}>
      <View style={{ width: `${width}%` as `${number}%`, height: '100%', backgroundColor: tone === 'good' ? colors.good : tone === 'bad' ? colors.bad : colors.brand }} />
    </View>
  );
}

export const text = {
  tiny: typography.tiny,
  small: typography.small,
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { padding: space.lg, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: space.lg },
  button: { minHeight: 44, borderRadius: radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  buttonLabel: { fontSize: 14, fontWeight: '700' },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: space.lg, marginBottom: space.md },
  fieldLabel: { fontSize: 12, fontWeight: '600', color: colors.inkSoft, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 11, fontSize: 15, color: colors.ink, backgroundColor: colors.white },
  stat: { flex: 1, minWidth: 140, backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 12 },
  statLabel: { fontSize: 11, fontWeight: '600', color: colors.inkFaint },
  statValue: { fontSize: 24, fontWeight: '700', color: colors.ink, marginTop: 2 },
  empty: { borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line, borderRadius: radius.lg, padding: 24, backgroundColor: 'rgba(255,255,255,0.5)' },
});
