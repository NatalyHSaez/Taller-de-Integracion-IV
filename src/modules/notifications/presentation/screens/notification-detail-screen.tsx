import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useRef, useSyncExternalStore } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";

import {
  INTERNAL_NOTICE,
  NOTIFICATION_STATUS,
  formatDateTime,
  notificationAppearance,
} from "@/src/modules/notifications/presentation/components/notifications-view";
import { useNotifications } from "@/src/modules/notifications/presentation/hooks/use-notifications";
import { ThemedText } from "@/src/shared/presentation/components/themed-text";
import { ThemedView } from "@/src/shared/presentation/components/themed-view";
import { useColorScheme } from "@/src/shared/presentation/hooks/use-color-scheme";
import { useAppState } from '@/src/core/presentation/session/use-app-state';
import { appState } from '@/src/core/application/session/app-state';
import { notificationAlertDestination } from '../../application/use-cases/notification-destination';
import { Colors } from "@/src/shared/presentation/theme";

/**
 * Detalle de una notificación interna.
 * No hay GET /notifications/{id}: la información se consulta en el almacén
 * compartido con el listado, aislado por usuario autenticado.
 */
export default function NotificacionDetalleScreen() {
  const router = useRouter();
  const { id: rawId } = useLocalSearchParams<{ id: string | string[] }>();
  const id = (Array.isArray(rawId) ? rawId[0] : rawId) ?? "";
  const theme = Colors[useColorScheme() === "dark" ? "dark" : "light"];
  const { state, store, ownerId: expectedOwner, ownerReady, sessionRevision } = useNotifications();

  // No mostrar el contenido cacheado de otro usuario durante un cambio de sesión.
  const getNotification = useCallback(() =>
    ownerReady && id && store.isOwner(expectedOwner, sessionRevision) ? store.get(id) : null,
    [ownerReady, id, store, expectedOwner, sessionRevision],
  );
  const notification = useSyncExternalStore(store.subscribe, getNotification, getNotification);
  const marking = !!id && state.marking.includes(id);
  const listBusy = state.loading || state.refreshing || state.loadingMore;
  const markError =
    ownerReady && state.markError?.id === id ? state.markError.message : null;

  const goToList = useCallback(() => {
    router.navigate("/notificaciones");
  }, [router]);

  // Marcar al abrir; conservar el botón de reintento si el servidor falla.
  const markRead = useCallback(async () => {
    if (
      !notification ||
      !ownerReady ||
      !store.isOwner(expectedOwner, sessionRevision) ||
      marking || listBusy ||
      notification.status === "read"
    )
      return;
    const ownerAtStart = expectedOwner;
    await store.markRead(notification.id); // POST /notifications/{id}/read (HTTP 204).
    if (
      ownerAtStart !== null &&
      store.isOwner(ownerAtStart, sessionRevision) &&
      store.getState().markError?.id !== notification.id
    ) {
      // Confirma el estado desde el servidor sin inventar un GET individual.
      await store.refresh();
    }
  }, [expectedOwner, marking, listBusy, notification, ownerReady, sessionRevision, store]);

  const app = useAppState();
  const destination = notification ? notificationAlertDestination(notification, app) : null;
  const attempted = useRef<string | null>(null);
  useFocusEffect(useCallback(() => {
    if (!notification || !ownerReady || marking || listBusy || notification.status === 'read') return;
    const key = JSON.stringify([expectedOwner, sessionRevision, id]);
    if (attempted.current === key) return;
    attempted.current = key;
    void markRead();
  }, [notification, ownerReady, marking, listBusy, expectedOwner, sessionRevision, id, markRead]));

  const openAlerts = () => {
    if (!notification || !store.isOwner(expectedOwner, sessionRevision)) return;
    const route = notificationAlertDestination(notification, appState.snapshot());
    if (route === '/alertas-medicas' && notification.patientId) {
      router.push({ pathname: '/alertas-medicas', params: { patientId: notification.patientId } });
    } else if (route === '/(tabs)/alertas') router.push(route);
  };

  if (!expectedOwner) {
    return (
      <ThemedView style={styles.centered}>
        <ThemedText>
          Inicia sesión para consultar tus notificaciones.
        </ThemedText>
        <BackButton onPress={goToList} color={theme.primary} />
      </ThemedView>
    );
  }

  if (!ownerReady || (!state.loaded && state.loading)) {
    return (
      <ThemedView style={styles.centered}>
        <ActivityIndicator size="large" color={theme.primary} />
        <ThemedText>Cargando notificación…</ThemedText>
      </ThemedView>
    );
  }

  if (!notification) {
    const error = state.error;
    return (
      <ThemedView style={styles.centered}>
        <ThemedText accessibilityRole="header" style={styles.title}>
          {error
            ? "No se pudo cargar la notificación."
            : "Notificación no disponible."}
        </ThemedText>
        <ThemedText style={[styles.centerMessage, { color: theme.mutedText }]}>
          {error?.message ??
            (!id
              ? "No se recibió un identificador de notificación."
              : "No se encuentra entre las notificaciones cargadas. Puedes buscarla en la lista y sus páginas siguientes.")}
        </ThemedText>
        {error?.kind === "network" && (
          <Pressable
            accessibilityRole="button"
            onPress={() => void store.refresh()}
            style={[styles.button, { backgroundColor: theme.primary }]}
          >
            <ThemedText style={[styles.buttonText, { color: theme.onPrimary }]}>
              Reintentar
            </ThemedText>
          </Pressable>
        )}
        <BackButton onPress={goToList} color={theme.primary} />
      </ThemedView>
    );
  }

  const status = NOTIFICATION_STATUS[notification.status];
  const appearance = notificationAppearance(notification.type);
  const unread = notification.status !== "read";
  return (
    <ThemedView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderLeftColor: appearance.colors.foreground,
              borderLeftWidth: unread ? 5 : 1,
            },
          ]}
        >
          <View
            style={[
              styles.badge,
              { backgroundColor: unread ? appearance.colors.background : status.colors.background },
            ]}
          >
            <ThemedText
              style={[styles.badgeText, { color: unread ? appearance.colors.foreground : status.colors.foreground }]}
            >
              {status.label}
            </ThemedText>
          </View>
          <ThemedText accessibilityRole="header" style={styles.title}>
            {notification.title}
          </ThemedText>
          <ThemedText style={[styles.description, { color: theme.text }]}>
            {notification.body}
          </ThemedText>
          <DetailRow
            label="Tipo"
            value={notification.type || "General"}
            muted={theme.mutedText}
          />
          <DetailRow
            label="Recibida"
            value={formatDateTime(notification.createdAt)}
            muted={theme.mutedText}
          />
          {notification.readAt && (
            <DetailRow
              label="Leída"
              value={formatDateTime(notification.readAt)}
              muted={theme.mutedText}
            />
          )}
          {markError && (
            <ThemedText
              accessibilityRole="alert"
              style={{ color: theme.danger }}
            >
              {markError}
            </ThemedText>
          )}
          {notification.status !== "read" && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Marcar notificación como leída"
              accessibilityState={{ disabled: marking || listBusy, busy: marking }}
              disabled={marking || listBusy}
              onPress={() => void markRead()}
              style={[
                styles.button,
                { backgroundColor: appearance.colors.foreground },
                marking && styles.disabled,
              ]}
            >
              {marking ? (
                <ActivityIndicator size="small" color={theme.onPrimary} />
              ) : (
                <ThemedText
                  style={[styles.buttonText, { color: theme.onPrimary }]}
                >
                  Marcar como leída
                </ThemedText>
              )}
            </Pressable>
          )}
        </View>
        {notification.type === 'ALERT' && (
          <View style={styles.card}>
            <ThemedText>El servidor no identifica la alerta exacta asociada a este aviso.</ThemedText>
            {destination ? <Pressable accessibilityRole="button" onPress={openAlerts} style={[styles.button, { backgroundColor: appearance.colors.foreground }]}>
              <ThemedText style={[styles.buttonText, { color: theme.onPrimary }]}>Ver alertas del paciente</ThemedText>
            </Pressable> : <ThemedText style={{ color: theme.mutedText }}>Selecciona el paciente correspondiente con permisos vigentes para consultar sus alertas.</ThemedText>}
          </View>
        )}
        <ThemedText style={[styles.note, { color: theme.mutedText }]}>
          {INTERNAL_NOTICE}
        </ThemedText>
        <BackButton onPress={goToList} color={theme.primary} />
      </ScrollView>
    </ThemedView>
  );
}

function DetailRow({
  label,
  value,
  muted,
}: {
  label: string;
  value: string;
  muted: string;
}) {
  return (
    <View style={styles.detailRow}>
      <ThemedText style={[styles.meta, { color: muted }]}>{label}</ThemedText>
      <ThemedText style={styles.detailValue}>{value}</ThemedText>
    </View>
  );
}

function BackButton({
  onPress,
  color,
}: {
  onPress: () => void;
  color: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Volver a notificaciones"
      onPress={onPress}
      style={styles.back}
    >
      <ThemedText style={[styles.backLabel, { color }]}>
        Volver a notificaciones
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { gap: 16, padding: 20, paddingBottom: 36 },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    padding: 24,
  },
  centerMessage: { textAlign: "center", fontSize: 14, lineHeight: 20 },
  card: { borderWidth: 1, borderRadius: 14, padding: 18, gap: 13 },
  badge: {
    alignSelf: "flex-start",
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  badgeText: { fontSize: 12, fontWeight: "700" },
  title: { fontSize: 23, fontWeight: "800", lineHeight: 30 },
  description: { fontSize: 16, lineHeight: 24, marginVertical: 4 },
  detailRow: { gap: 3 },
  meta: { fontSize: 13 },
  detailValue: { fontSize: 14, fontWeight: "600", lineHeight: 20 },
  note: { fontSize: 12, lineHeight: 18, textAlign: "center" },
  button: {
    alignItems: "center",
    borderRadius: 10,
    justifyContent: "center",
    minHeight: 45,
    padding: 12,
  },
  buttonText: { fontWeight: "700", fontSize: 14 },
  disabled: { opacity: 0.55 },
  back: { alignItems: "center", paddingVertical: 12 },
  backLabel: { fontWeight: "700" },
});
