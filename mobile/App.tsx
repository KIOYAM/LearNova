import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { api, clearSession, restoreSession } from './src/api';
import type { Bootstrap, User } from './src/types';
import AuthScreen from './src/screens/AuthScreen';
import WelcomeScreen from './src/screens/WelcomeScreen';
import HomeScreen from './src/screens/HomeScreen';
import ExploreScreen from './src/screens/ExploreScreen';
import AttemptScreen from './src/screens/AttemptScreen';
import { ClassDetailScreen, ClassesScreen } from './src/screens/ClassesScreen';
import ReviewScreen from './src/screens/ReviewScreen';
import AdminScreen from './src/screens/AdminScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import { colors, radius } from './src/theme';
import { BrandMark } from './src/ui';

type Tab = 'home' | 'explore' | 'classes' | 'review' | 'admin' | 'settings';
type Overlay = { kind: 'attempt'; id: string } | { kind: 'class'; id: string };

export default function App() {
  return (
    <SafeAreaProvider>
      <Root />
    </SafeAreaProvider>
  );
}

function Root() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [offline, setOffline] = useState('');
  const [tab, setTab] = useState<Tab>('home');
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [auth, setAuth] = useState<null | 'login' | 'register'>(null);

  const bootstrap = useCallback(async () => {
    setBooting(true);
    const session = await restoreSession();
    if (!session) { setUser(null); setBooting(false); return; }
    try {
      const result = await api.get<Bootstrap>('/api/bootstrap');
      setUser(result.user);
      setOffline('');
    } catch {
      await clearSession();
      setUser(null);
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => { void bootstrap(); }, [bootstrap]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (overlay) { setOverlay(null); return true; }
      if (tab !== 'home') { setTab('home'); return true; }
      return false;
    });
    return () => subscription.remove();
  }, [overlay, tab]);

  if (booting) {
    return (
      <View style={styles.splash}>
        <StatusBar style="light" />
        <BrandMark size={64} />
        <Text style={styles.splashWordmark}>Learnova</Text>
        <ActivityIndicator color={colors.white} />
      </View>
    );
  }

  if (!user) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.paper }} edges={['top', 'bottom']}>
        <StatusBar style="dark" />
        {auth ? (
          <AuthScreen
            initialMode={auth}
            onBack={() => setAuth(null)}
            onDone={() => { setAuth(null); void bootstrap(); }}
          />
        ) : (
          <WelcomeScreen onStart={() => setAuth('register')} onSignIn={() => setAuth('login')} />
        )}
      </SafeAreaView>
    );
  }

  if (overlay?.kind === 'attempt') {
    return (
      <SafeAreaView style={styles.app} edges={['top', 'bottom']}>
        <StatusBar style="dark" />
        <AttemptScreen id={overlay.id} onBack={() => setOverlay(null)} />
      </SafeAreaView>
    );
  }

  if (overlay?.kind === 'class') {
    return (
      <SafeAreaView style={styles.app} edges={['top', 'bottom']}>
        <StatusBar style="dark" />
        <ClassDetailScreen id={overlay.id} user={user} onBack={() => setOverlay(null)} />
      </SafeAreaView>
    );
  }

  const tabs: Array<{ key: Tab; label: string }> = user.role === 'admin'
    ? [{ key: 'home', label: 'Home' }, { key: 'admin', label: 'Accounts' }, { key: 'settings', label: 'Settings' }]
    : user.role === 'teacher'
      ? [{ key: 'home', label: 'Home' }, { key: 'explore', label: 'Explore' }, { key: 'classes', label: 'Classes' }, { key: 'settings', label: 'Settings' }]
      : [{ key: 'home', label: 'Home' }, { key: 'explore', label: 'Explore' }, { key: 'classes', label: 'Classes' }, { key: 'review', label: 'Review' }, { key: 'settings', label: 'Settings' }];

  return (
    <SafeAreaView style={styles.app} edges={['top', 'bottom']}>
      <StatusBar style="dark" />
      <View style={{ flex: 1 }}>
        {offline ? <Text style={styles.offline}>{offline}</Text> : null}
        {tab === 'home' ? (
          <HomeScreen
            user={user}
            onOpenAssessment={id => setOverlay({ kind: 'attempt', id })}
            onOpenClass={id => setOverlay({ kind: 'class', id })}
            onOpenReview={() => setTab('review')}
            onOpenAdmin={() => setTab('admin')}
          />
        ) : null}
        {tab === 'explore' ? <ExploreScreen /> : null}
        {tab === 'classes' ? <ClassesScreen user={user} onOpenClass={id => setOverlay({ kind: 'class', id })} /> : null}
        {tab === 'review' ? <ReviewScreen /> : null}
        {tab === 'admin' ? <AdminScreen /> : null}
        {tab === 'settings' ? <SettingsScreen user={user} onSignOut={() => { setUser(null); setTab('home'); setAuth(null); }} /> : null}
      </View>

      <View style={styles.tabs}>
        {tabs.map(item => {
          const active = tab === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => setTab(item.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={styles.tab}
            >
              <View style={[styles.tabDot, active ? { backgroundColor: colors.brand } : null]} />
              <Text style={[styles.tabLabel, active ? { color: colors.brand, fontWeight: '700' } : null]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: colors.paper },
  splash: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brand, gap: 18 },
  splashWordmark: { fontSize: 22, fontWeight: '600', letterSpacing: -0.4, color: colors.white },
  offline: { backgroundColor: colors.badSoft, color: colors.bad, fontSize: 12, padding: 8, textAlign: 'center' },
  tabs: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.white, paddingVertical: 6 },
  tab: { flex: 1, alignItems: 'center', gap: 3, paddingVertical: 4 },
  tabDot: { width: 6, height: 6, borderRadius: radius.pill, backgroundColor: 'transparent' },
  tabLabel: { fontSize: 11, color: colors.inkFaint },
});
