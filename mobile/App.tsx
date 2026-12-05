import { Ionicons } from '@expo/vector-icons';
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
import { Avatar, BrandMark, Wordmark, type IconName } from './src/ui';

type Tab = 'home' | 'explore' | 'classes' | 'review' | 'admin' | 'settings';
type Overlay = { kind: 'attempt'; id: string } | { kind: 'class'; id: string };

type NavItem = { key: Tab; label: string; icon: IconName; activeIcon: IconName };

const NAV: Record<User['role'], NavItem[]> = {
  student: [
    { key: 'home', label: 'Home', icon: 'home-outline', activeIcon: 'home' },
    { key: 'explore', label: 'Explore', icon: 'compass-outline', activeIcon: 'compass' },
    { key: 'classes', label: 'Classes', icon: 'people-outline', activeIcon: 'people' },
    { key: 'review', label: 'Review', icon: 'refresh-outline', activeIcon: 'refresh' },
    { key: 'settings', label: 'Settings', icon: 'settings-outline', activeIcon: 'settings' },
  ],
  teacher: [
    { key: 'home', label: 'Home', icon: 'home-outline', activeIcon: 'home' },
    { key: 'explore', label: 'Explore', icon: 'compass-outline', activeIcon: 'compass' },
    { key: 'classes', label: 'Classes', icon: 'people-outline', activeIcon: 'people' },
    { key: 'settings', label: 'Settings', icon: 'settings-outline', activeIcon: 'settings' },
  ],
  admin: [
    { key: 'home', label: 'Home', icon: 'home-outline', activeIcon: 'home' },
    { key: 'admin', label: 'Accounts', icon: 'shield-checkmark-outline', activeIcon: 'shield-checkmark' },
    { key: 'settings', label: 'Settings', icon: 'settings-outline', activeIcon: 'settings' },
  ],
};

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
        <BrandMark size={64} tone="light" />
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

  const nav = NAV[user.role];

  return (
    <SafeAreaView style={styles.app} edges={['top', 'bottom']}>
      <StatusBar style="dark" />
      <View style={styles.topBar}>
        <Pressable onPress={() => setTab('home')} accessibilityRole="button" accessibilityLabel="Learnova home" style={styles.brandRow}>
          <BrandMark size={30} tone="brand" />
          <Wordmark size={18} />
        </Pressable>
        <Pressable onPress={() => setTab('settings')} accessibilityRole="button" accessibilityLabel="Open settings" hitSlop={8}>
          <Avatar name={user.name} size={32} tone="neutral" />
        </Pressable>
      </View>

      <View style={{ flex: 1, paddingBottom: 78 }}>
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

      <View style={styles.tabBar}>
        {nav.map(item => {
          const active = tab === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => setTab(item.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={[styles.tab, active ? styles.tabActive : null]}
            >
              <Ionicons name={active ? item.activeIcon : item.icon} size={21} color={active ? colors.brand : colors.inkSoft} />
              <Text style={[styles.tabLabel, active ? styles.tabLabelActive : null]}>{item.label}</Text>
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
  splashWordmark: { fontSize: 24, fontWeight: '700', letterSpacing: -0.6, color: colors.white },
  offline: { backgroundColor: colors.badSoft, color: colors.bad, fontSize: 12, padding: 8, textAlign: 'center' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.lineSoft, backgroundColor: colors.paper },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  tabBar: {
    position: 'absolute', left: 12, right: 12, bottom: 10,
    flexDirection: 'row', alignItems: 'stretch', gap: 2,
    backgroundColor: colors.white, borderRadius: 26, borderWidth: 1, borderColor: colors.lineSoft,
    paddingHorizontal: 6, paddingVertical: 6,
    shadowColor: '#0B0B14', shadowOpacity: 0.12, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 10,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, paddingVertical: 6, borderRadius: 20 },
  tabActive: { backgroundColor: colors.brandSoft },
  tabLabel: { fontSize: 10, fontWeight: '600', color: colors.inkSoft },
  tabLabelActive: { color: colors.brand, fontWeight: '700' },
});
