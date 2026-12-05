import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { ApiError, DEFAULT_BASE, getBaseUrl, login, normalizeBase, register } from '../api';
import { colors, radius, space } from '../theme';
import type { IconName } from '../ui';
import { Button, Field, Notice, Screen, Segmented, T } from '../ui';

const PORTALS: Array<{ value: 'student' | 'teacher' | 'admin'; label: string; icon: IconName }> = [
  { value: 'student', label: 'Student', icon: 'person-outline' },
  { value: 'teacher', label: 'Teacher', icon: 'briefcase-outline' },
  { value: 'admin', label: 'Admin', icon: 'shield-checkmark-outline' },
];

export default function AuthScreen({ onDone, initialMode = 'login', onBack }: { onDone: () => void; initialMode?: 'login' | 'register'; onBack?: () => void }) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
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
        {onBack ? (
          <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back to the welcome screen" hitSlop={12} style={styles.back}>
            <Ionicons name="chevron-back" size={16} color={colors.brand} />
            <Text style={styles.backLabel}>Back</Text>
          </Pressable>
        ) : null}

        <View style={{ marginTop: 8, marginBottom: 20 }}>
          <Text style={styles.wordmark}>Learnova</Text>
          <T variant="small" style={{ marginTop: 3 }}>Read, practise, master.</T>
          <T variant="display" style={{ marginTop: 20 }}>{mode === 'login' ? 'Sign in' : 'Create your account'}</T>
          <T variant="small" style={{ marginTop: 5 }}>
            {mode === 'login' ? 'Your classrooms, assessments and results on your phone.' : 'The first account on a fresh server becomes the platform administrator.'}
          </T>
        </View>

        <Segmented
          value={mode}
          onChange={tab => { setMode(tab); setError(''); }}
          options={[{ value: 'login', label: 'Sign in' }, { value: 'register', label: 'Register' }]}
        />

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
              {PORTALS.map(option => {
                const active = portal === option.value;
                return (
                  <Pressable key={option.value} onPress={() => setPortal(option.value)} style={[styles.chip, active ? styles.chipActive : null]} accessibilityRole="radio" accessibilityState={{ checked: active }}>
                    <Ionicons name={option.icon} size={14} color={active ? colors.brand : colors.inkSoft} />
                    <Text style={{ color: active ? colors.brand : colors.inkSoft, fontWeight: '600', fontSize: 12 }}>{option.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {mode === 'register' ? (
          <View style={{ marginBottom: space.md }}>
            <Text style={styles.fieldLabel}>I am a</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {PORTALS.filter(option => option.value !== 'admin').map(option => {
                const active = role === option.value;
                return (
                  <Pressable key={option.value} onPress={() => setRole(option.value as 'student' | 'teacher')} style={[styles.chip, active ? styles.chipActive : null]} accessibilityRole="radio" accessibilityState={{ checked: active }}>
                    <Ionicons name={option.icon} size={14} color={active ? colors.brand : colors.inkSoft} />
                    <Text style={{ color: active ? colors.brand : colors.inkSoft, fontWeight: '600', fontSize: 12 }}>{option.label}</Text>
                  </Pressable>
                );
              })}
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
          <Text style={styles.fieldLabel}>Demo account</Text>
          <T variant="small" style={{ marginTop: 4 }}>
            After seeding: student@learnova.demo / teacher@learnova.demo · password Learnova#2026
          </T>
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: 'row', alignItems: 'center', gap: 1, marginTop: 12, marginBottom: 4, alignSelf: 'flex-start' },
  backLabel: { color: colors.brand, fontWeight: '600', fontSize: 14 },
  wordmark: { fontSize: 20, fontWeight: '700', color: colors.ink, letterSpacing: -0.5 },
  fieldLabel: { fontSize: 12, fontWeight: '600', color: colors.inkSoft, marginBottom: 6 },
  chip: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, borderRadius: radius.md, paddingVertical: 10 },
  chipActive: { borderColor: 'rgba(11,87,255,0.4)', backgroundColor: colors.brandSoft },
  demoCard: { borderWidth: 1, borderColor: colors.lineSoft, backgroundColor: colors.paperSunk, borderRadius: radius.lg, padding: 14, marginTop: 8 },
});
