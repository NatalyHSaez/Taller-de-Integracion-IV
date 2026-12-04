import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { getPushPermission, requestPushPermission } from '../../application/use-cases/push-permissions';
import { preparePushToken } from '../../application/use-cases/push-token';
import type { PushTokenResult } from '../../domain/push-token';
import { canRequestPushPermission, type PushPermission } from '../../domain/push-permission';
import { ThemedText } from '@/src/shared/presentation/components/themed-text';
import { type AppTheme, BrandColors } from '@/src/shared/presentation/theme';

function describe(permission: PushPermission): string {
  switch (permission.status) {
    case 'unsupported': return permission.reason === 'expo-go'
      ? 'La prueba de permisos push requiere una compilación propia de desarrollo, no Expo Go.'
      : 'Las notificaciones push móviles no están disponibles en esta plataforma.';
    case 'granted': return 'Permiso del sistema concedido.';
    case 'provisional': return 'Permiso provisional: el sistema puede entregar avisos silenciosamente.';
    case 'ephemeral': return 'Permiso temporal del sistema.';
    case 'undetermined': return 'Todavía no se ha solicitado el permiso.';
    case 'denied': return permission.canAskAgain
      ? 'Permiso no concedido. Puedes volver a solicitarlo.'
      : 'Permiso bloqueado. Puedes modificarlo en los ajustes del sistema.';
  }
}

export function PushPermissionPanel({ theme }: { theme: AppTheme }) {
  const [permission, setPermission] = useState<PushPermission | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [tokenStatus, setTokenStatus] = useState<PushTokenResult['status'] | null>(null);
  const mounted = useRef(false);
  const inFlight = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  async function run(request: boolean) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(false);
    setTokenStatus(null);
    try {
      const result = await (request ? requestPushPermission() : getPushPermission());
      if (mounted.current) setPermission(result);
    } catch {
      if (mounted.current) { setPermission(null); setError(true); }
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function prepare() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(false);
    setTokenStatus(null);
    try {
      const status = await preparePushToken();
      if (mounted.current) {
        setTokenStatus(status);
        if (status === 'permission-required' || status === 'unsupported') setPermission(null);
      }
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const tokenMessages: Record<PushTokenResult['status'], string> = {
    ready: 'Token obtenido en esta comprobación. El dispositivo aún no está registrado en el servidor.',
    unsupported: 'No disponible en esta plataforma.',
    'permission-required': 'Consulta nuevamente el permiso del sistema.',
    'project-not-configured': 'Falta configurar el proyecto Expo del equipo.',
    'session-changed': 'La sesión cambió. Vuelve a iniciar la comprobación.',
    unavailable: 'No se pudo obtener el token. Revisa la conexión y la configuración nativa e inténtalo nuevamente.',
  };
  return (
    <View style={[styles.panel, { borderColor: theme.border, backgroundColor: theme.surface }]}>
      <View style={styles.heading}>
        <View style={[styles.iconBox, { backgroundColor: theme.primarySoft }]}>
          <MaterialCommunityIcons name="bell-outline" size={24} color={theme.primary} />
        </View>
        <View style={styles.headingCopy}>
          <ThemedText style={styles.title}>Permisos de avisos del teléfono</ThemedText>
          <ThemedText style={[styles.small, { color: theme.mutedText }]}>Preparación de push: todavía no se registran dispositivos ni se envían avisos remotos.</ThemedText>
        </View>
      </View>
      <View style={[styles.status, { backgroundColor: theme.surfaceMuted, borderColor: theme.border }]}>
        <MaterialCommunityIcons name="shield-check-outline" size={20} color={theme.primary} />
        <ThemedText style={[styles.statusText, { color: theme.text }]}>
          {permission ? describe(permission) : 'Consulta el permiso de este dispositivo.'}
        </ThemedText>
      </View>
      {error && (
        <View style={[styles.feedback, { backgroundColor: theme.dangerBackground, borderColor: theme.dangerBorder }]}>
          <MaterialCommunityIcons name="alert-circle-outline" size={19} color={theme.danger} />
          <ThemedText accessibilityRole="alert" style={[styles.feedbackText, { color: theme.danger }]}>No se pudo consultar o solicitar el permiso. Comprueba la compilación de la app y vuelve a intentar.</ThemedText>
        </View>
      )}
      {busy && <ActivityIndicator color={theme.primary} />}
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={() => void run(false)}
          style={({ pressed }) => [styles.action, { backgroundColor: theme.primarySoft }, busy && styles.disabled, pressed && styles.pressed]}>
          <MaterialCommunityIcons name="magnify" size={18} color={theme.primary} />
          <ThemedText style={[styles.actionText, { color: theme.primary }]}>Consultar permiso</ThemedText>
        </Pressable>
        {permission && ['granted', 'provisional', 'ephemeral'].includes(permission.status) && (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => void prepare()}
            style={({ pressed }) => [styles.action, { backgroundColor: theme.primarySoft }, busy && styles.disabled, pressed && styles.pressed]}>
            <MaterialCommunityIcons name="key-outline" size={18} color={theme.primary} />
            <ThemedText style={[styles.actionText, { color: theme.primary }]}>Comprobar token push</ThemedText>
          </Pressable>
        )}
        {permission && canRequestPushPermission(permission) && (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => void run(true)}
            style={({ pressed }) => [styles.action, { backgroundColor: theme.primarySoft }, busy && styles.disabled, pressed && styles.pressed]}>
            <MaterialCommunityIcons name="bell-plus-outline" size={18} color={theme.primary} />
            <ThemedText style={[styles.actionText, { color: theme.primary }]}>Solicitar permiso</ThemedText>
          </Pressable>
        )}
      </View>
      {tokenStatus && (
        <View style={[styles.feedback, { backgroundColor: theme.surfaceMuted, borderColor: theme.border }]}>
          <MaterialCommunityIcons name="information-outline" size={19} color={theme.primary} />
          <ThemedText style={[styles.feedbackText, { color: theme.mutedText }]}>{tokenMessages[tokenStatus]}</ThemedText>
        </View>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  panel: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 18,
    padding: 16,
    gap: 14,
    shadowColor: BrandColors.shadow,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 2,
  },
  heading: { alignItems: 'flex-start', flexDirection: 'row', gap: 12 },
  iconBox: { alignItems: 'center', borderRadius: 13, height: 48, justifyContent: 'center', width: 48 },
  headingCopy: { flex: 1, gap: 3 },
  title: { fontSize: 17, fontWeight: '700', lineHeight: 23 },
  small: { fontSize: 13, lineHeight: 19 },
  status: { alignItems: 'flex-start', borderRadius: 13, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 9, padding: 12 },
  statusText: { flex: 1, fontSize: 14, lineHeight: 20 },
  feedback: { alignItems: 'flex-start', borderRadius: 13, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 8, padding: 11 },
  feedbackText: { flex: 1, fontSize: 13, lineHeight: 19 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { alignItems: 'center', borderRadius: 11, flexDirection: 'row', gap: 6, minHeight: 42, paddingHorizontal: 12 },
  actionText: { fontSize: 13, fontWeight: '700', lineHeight: 18 },
  pressed: { opacity: 0.78 },
  disabled: { opacity: 0.5 },
});
