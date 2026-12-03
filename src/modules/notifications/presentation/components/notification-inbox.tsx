import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Action } from '@/src/shared/presentation/components/flow-ui';
import type { AppTheme } from '@/src/shared/presentation/theme';
import { useUnreadNotificationCount } from '../hooks/use-notification-polling';

export function NotificationBell({ theme, onPress }: { theme: AppTheme; onPress(): void }) {
  const count = useUnreadNotificationCount();
  return <Pressable accessibilityRole="button" accessibilityLabel={count === null ? 'Abrir notificaciones' : `Abrir notificaciones, ${count} no leídas`} onPress={onPress} style={styles.button}>
    <MaterialCommunityIcons name="bell-outline" size={23} color={theme.primary} />
    {count !== null && count > 0 && <View style={[styles.badge, { backgroundColor: theme.danger }]}><Text style={styles.number}>{count > 99 ? '99+' : count}</Text></View>}
  </Pressable>;
}

/** Bandeja propia, independiente del paciente seleccionado. */
export function NotificationInboxAction() {
  const router = useRouter();
  const count = useUnreadNotificationCount();
  return <Action secondary label={count === null ? 'Notificaciones' : `Notificaciones (${count} no leídas)`} onPress={() => router.push('/notificaciones')} />;
}
const styles = StyleSheet.create({
  button: { alignItems: 'center', height: 44, justifyContent: 'center', width: 40 },
  badge: { position: 'absolute', right: -3, top: 1, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  number: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
});
