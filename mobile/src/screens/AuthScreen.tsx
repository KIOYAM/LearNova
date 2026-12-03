import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { ApiError, DEFAULT_BASE, getBaseUrl, login, normalizeBase, register } from '../api';
import { colors, radius, space, typography } from '../theme';
import { Button, Field, Notice, Screen, T } from '../ui';

export default function AuthScreen({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [base, setBase] = useState(getBaseUrl() || DEFAULT_BASE);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<'student' | 'teacher'>('student');
  const [portal, setPortal] = useState<'student' | 'teacher' | 'admin'>('student');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    setError('');
    if (!email.trim() || !password) { setError('Enter your email and password.'); return; }
    if (mode === 'register' && name.trim().length < 2) { setError('Enter your full name.'); return; }
    if (password.length < 8) { setError('Passwords must be at least 8 characters.'); return; }
    setBusy(true);
    try {
      if (mode === 'login') await login(normalizeBase(base), email, password, portal);
      else await register(normalizeBase(base), name, email, password, role, role);
      onDone();
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.paper }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen>
        <View style={{ marginTop: 24, marginBottom: 20 }}>
          <Text style={styles.wordmark}>Learnova</Text>
          <T variant="tiny" style={{ marginTop: 4, color: colors.accent }}>TEACH · LEARN · ASSESS</T>
          <T variant="display" style={{ marginTop: 18 }}>{mode === 'login' ? 'Welcome back' : 'Create your account'}</T>
          <T variant="small" style={{ marginTop: 4 }}>
            {mode === 'login' ? 'Your classrooms, assessments and results on your phone.' : 'The first account on a fresh server becomes the platform administrator.'}
          </T>
        </View>

        <View style={styles.tabs}>
          {(['login', 'register'] as const).map(tab => (
            <Pressable key={tab} onPress={() => { setMode(tab); setError(''); }} style={[styles.tab, mode === tab && styles.tabActive]} accessibilityRole="tab" accessibilityState={{ selected: mode === tab }}>
              <Text style={[styles.tabLabel, mode === tab && { color: colors.white }]}>{tab === 'login' ? 'Sign in' : 'Register'}</Text>
            </Pressable>
          ))}
        </View>

        {error ? <Notice>{error}</Notice> : null}

        {mode === 'register' ? (
          <Field label="Full name" value={name} onChangeText={setName} autoCapitalize="words" placeholder="Asha Rao" />
        ) : null}
        <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" placeholder="you@school.edu" />
        <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry placeholder="At least 8 characters" />

        {mode === 'login' ? (
          <View style={{ marginBottom: space.md }}>
            <Text style={styles.fieldLabel}>Sign in as</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['student', 'teacher', 'admin'] as const).map(option => (
                <Pressable key={option} onPress={() => setPortal(option)} style={[styles.chip, portal === option && styles.chipActive]} accessibilityRole="radio" accessibilityState={{ checked: portal === option }}>
                  <Text style={{ color: portal === option ? colors.brand : colors.inkSoft, fontWeight: '600', fontSize: 12, textTransform: 'capitalize' }}>{option}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {mode === 'register' ? (
          <View style={{ marginBottom: space.md }}>
            <Text style={styles.fieldLabel}>I am a</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['student', 'teacher'] as const).map(option => (
                <Pressable key={option} onPress={() => setRole(option)} style={[styles.chip, role === option && styles.chipActive]} accessibilityRole="radio" accessibilityState={{ checked: role === option }}>
                  <Text style={{ color: role === option ? colors.brand : colors.inkSoft, fontWeight: '600', fontSize: 13, textTransform: 'capitalize' }}>{option}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        <Button title={mode === 'login' ? 'Sign in' : 'Create account'} onPress={() => void submit()} loading={busy} style={{ marginTop: 4 }} />

        <View style={{ marginTop: 24 }}>
          <Field
            label="Server address"
            value={base}
            onChangeText={setBase}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            hint={'The Learnova API this app talks to. On the Android emulator use ' + DEFAULT_BASE + '; on a phone use your computer’s Wi-Fi address, e.g. http://192.168.1.20:8787.'}
          />
        </View>

        <View style={styles.demoCard}>
          <T variant="tiny" style={{ color: colors.inkFaint }}>DEMO</T>
          <T variant="small" style={{ marginTop: 4 }}>
            After seeding: student@learnova.demo / teacher@learnova.demo · password Learnova#2026
          </T>
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wordmark: { ...typography.h2, letterSpacing: 1.4, textTransform: 'uppercase', color: colors.ink },
  tabs: { flexDirection: 'row', backgroundColor: 'rgba(33,31,69,0.06)', borderRadius: radius.pill, padding: 4, marginBottom: space.lg },
  tab: { flex: 1, paddingVertical: 9, borderRadius: radius.pill, alignItems: 'center' },
  tabActive: { backgroundColor: colors.brand },
  tabLabel: { fontSize: 13, fontWeight: '700', color: colors.inkSoft },
  fieldLabel: { fontSize: 11, fontWeight: '700', color: colors.inkSoft, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 },
  chip: { flex: 1, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, borderRadius: radius.md, paddingVertical: 10, alignItems: 'center' },
  chipActive: { borderColor: 'rgba(59,58,143,0.4)', backgroundColor: colors.brandSoft },
  demoCard: { borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line, borderRadius: radius.lg, padding: 14, marginTop: 8 },
});
