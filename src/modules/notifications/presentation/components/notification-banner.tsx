import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRef, useSyncExternalStore } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { authSession } from '@/src/core/application/session/auth-session';
import { notificationPolling } from '../../application/use-cases/notification-polling';
import { ThemedText } from '@/src/shared/presentation/components/themed-text';
import { useColorScheme } from '@/src/shared/presentation/hooks/use-color-scheme';
import { Colors } from '@/src/shared/presentation/theme';
import { notificationAppearance } from './notifications-view';

/** Aviso interno exclusivamente de datos de la API, nunca de contenido push no verificado. */
export function NotificationBanner() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const theme = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const session = useSyncExternalStore(authSession.subscribe, authSession.snapshot, authSession.snapshot);
  const revision = useSyncExternalStore(authSession.subscribe, authSession.generation, authSession.generation);
  const { owner, banner } = useSyncExternalStore(notificationPolling.subscribe, notificationPolling.snapshot, notificationPolling.snapshot);
  const opening = useRef(false);
  if (!banner || !owner || session.mode !== 'backend' || !session.tokens?.accessToken ||
      session.user?.id !== owner.id || owner.revision !== revision) return null;
  const appearance = notificationAppearance(banner.type);
  const open = async () => {
    if (opening.current) return;
    opening.current = true;
    try {
      const opened = await notificationPolling.openBanner(banner.id, owner.id, revision);
      if (authSession.generation() !== revision || authSession.user()?.id !== owner.id) return;
      if (opened) router.push({ pathname: '/notificacion/[id]', params: { id: banner.id } });
      else if (notificationPolling.snapshot().banner?.id === banner.id) router.navigate('/notificaciones');
    } finally { opening.current = false; }
  };
  const side = 12;
  const bannerWidth = Math.max(0, Math.min(420, width - insets.left - insets.right - side * 2));
  return <View accessibilityLiveRegion="polite" style={[styles.banner, {
    bottom: insets.bottom + 76, right: insets.right + side, width: bannerWidth,
    backgroundColor: theme.surface, borderColor: theme.border, borderLeftColor: appearance.colors.foreground,
  }]}>
    <View style={styles.header}>
      <View style={[styles.icon, { backgroundColor: appearance.colors.background }]}>
        <MaterialCommunityIcons name={appearance.icon} size={22} color={appearance.colors.foreground} />
      </View>
      <View style={styles.copy}>
        <ThemedText style={[styles.eyebrow, { color: appearance.colors.foreground }]}>NUEVA NOTIFICACIÓN</ThemedText>
        <ThemedText style={styles.title} numberOfLines={2}>{banner.title}</ThemedText>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Cerrar aviso" onPress={() => notificationPolling.dismiss(banner.id, owner.id, revision)}
        style={({ pressed }) => [styles.close, { backgroundColor: theme.surfaceMuted }, pressed && styles.pressed]}>
        <MaterialCommunityIcons name="close" size={20} color={theme.mutedText} />
      </Pressable>
    </View>
    <ThemedText style={[styles.body, { color: theme.mutedText }]} numberOfLines={3}>{banner.body}</ThemedText>
    <Pressable accessibilityRole="button" accessibilityLabel="Ver notificación" onPress={() => void open()}
      style={({ pressed }) => [styles.action, { backgroundColor: appearance.colors.foreground }, pressed && styles.pressed]}>
      <ThemedText style={[styles.actionText, { color: theme.onPrimary }]}>Ver notificación</ThemedText>
      <MaterialCommunityIcons name="chevron-right" size={20} color={theme.onPrimary} />
    </Pressable>
  </View>;
}
const styles = StyleSheet.create({
  banner: { position: 'absolute', zIndex: 1000, elevation: 8, borderWidth: 1, borderLeftWidth: 4,
    borderRadius: 18, padding: 14, gap: 10, boxShadow: '0px 6px 24px rgba(15, 23, 42, 0.15)' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  eyebrow: { fontSize: 10, lineHeight: 14, letterSpacing: 0.7, fontWeight: '700' },
  title: { fontSize: 16, lineHeight: 21, fontWeight: '700' },
  body: { fontSize: 14, lineHeight: 20 },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  action: { minHeight: 44, alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: 6, paddingHorizontal: 14, borderRadius: 10 },
  actionText: { fontSize: 14, lineHeight: 20, fontWeight: '700' },
  pressed: { opacity: 0.75 },
});
