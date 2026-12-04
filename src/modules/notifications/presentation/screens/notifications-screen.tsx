import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useRef } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";

import type {
  AppNotification,
  NotificationFilter,
} from "@/src/modules/notifications/domain/notification";
import {
  INTERNAL_NOTICE,
  formatDateTime,
} from "@/src/modules/notifications/presentation/components/notifications-view";
import { PushPermissionPanel } from "@/src/modules/notifications/presentation/components/push-permission-panel";
import { useUnreadNotificationCount } from "../hooks/use-notification-polling";
import { useNotifications } from "@/src/modules/notifications/presentation/hooks/use-notifications";
import { ThemedText } from "@/src/shared/presentation/components/themed-text";
import { ThemedView } from "@/src/shared/presentation/components/themed-view";
import { useColorScheme } from "@/src/shared/presentation/hooks/use-color-scheme";
import { BrandColors, Colors } from "@/src/shared/presentation/theme";

const FILTERS: readonly { key: NotificationFilter; label: string }[] = [
  { key: "unread", label: "No leídas" },
  { key: "read", label: "Leídas" },
];

const STATUS_LABELS: Record<AppNotification["status"], string> = {
  pending: "No leída",
  sent: "No leída",
  read: "Leída",
};

export default function NotificacionesScreen() {
  const router = useRouter();
  const unreadCount = useUnreadNotificationCount();
  const theme = Colors[useColorScheme() === "dark" ? "dark" : "light"];
  const { state, store, ownerId, ownerReady, sessionRevision } = useNotifications();

  // No presentar avisos de la cuenta anterior mientras cambia la sesión.
  const items = ownerReady && state.loaded ? state.items : [];
  const loading =
    ownerId !== null && (!ownerReady || (state.loading && !state.loaded));

  // La primera carga corresponde al hook; al regresar desde el detalle, actualizar.
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      if (ownerReady) void store.refresh();
    }, [ownerReady, store]),
  );

  const markRead = useCallback(
    async (notificationId: string) => {
      if (!store.isOwner(ownerId, sessionRevision)) return;
      const previousOwner = ownerId;
      await store.markRead(notificationId); // POST /notifications/{id}/read (204).
      // Cristian: verificar el estado consultando nuevamente al servidor.
      if (
        previousOwner !== null &&
        store.isOwner(previousOwner, sessionRevision) &&
        store.getState().markError?.id !== notificationId
      ) {
        await store.refresh();
      }
    },
    [store, ownerId, sessionRevision],
  );

  const refresh = useCallback(() => {
    if (ownerReady) void store.refresh();
  }, [ownerReady, store]);

  const listBusy = state.loading || state.refreshing || state.loadingMore;
  const renderItem = ({ item }: { item: AppNotification }) => {
    const unread = item.status !== "read";
    const marking = state.marking.includes(item.id);
    return (
      <View
        style={[
          styles.row,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Abrir ${item.title}`}
          onPress={() =>
            router.push({
              pathname: "/notificacion/[id]",
              params: { id: item.id },
            })
          }
          style={({ pressed }) => [
            styles.rowContent,
            pressed && styles.pressed,
          ]}
        >
          <View style={[styles.iconBox, { backgroundColor: unread ? theme.primarySoft : theme.surfaceMuted }]}>
            <MaterialCommunityIcons
              name={unread ? "bell-ring-outline" : "bell-check-outline"}
              size={25}
              color={unread ? theme.primary : theme.mutedText}
            />
          </View>
          <View style={styles.textGroup}>
            <View style={styles.titleRow}>
              <ThemedText numberOfLines={2} style={[styles.title, unread && styles.unreadTitle]}>
                {item.title}
              </ThemedText>
              <View style={[styles.statusPill, { backgroundColor: unread ? theme.primarySoft : theme.surfaceMuted }]}>
                {unread && <View style={[styles.statusDot, { backgroundColor: theme.primary }]} />}
                <ThemedText style={[styles.statusText, { color: unread ? theme.primary : theme.mutedText }]}>
                  {STATUS_LABELS[item.status]}
                </ThemedText>
              </View>
            </View>
            <ThemedText
              numberOfLines={2}
              style={[styles.body, { color: theme.mutedText }]}
            >
              {item.body}
            </ThemedText>
            <View style={styles.metaRow}>
              <MaterialCommunityIcons name="clock-outline" size={15} color={theme.mutedText} />
              <ThemedText style={[styles.meta, { color: theme.mutedText }]}>
                {formatDateTime(item.createdAt)}
              </ThemedText>
            </View>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color={theme.primary} style={styles.chevron} />
        </Pressable>
        {unread && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Marcar notificación como leída"
            accessibilityState={{ disabled: marking || listBusy, busy: marking }}
            disabled={marking || listBusy}
            onPress={() => void markRead(item.id)}
            style={({ pressed }) => [
              styles.markButton,
              { borderTopColor: theme.border },
              marking && styles.disabled,
              pressed && styles.pressed,
            ]}
          >
            {marking ? (
              <ActivityIndicator size="small" color={theme.primary} />
            ) : (
              <>
                <MaterialCommunityIcons name="check-circle-outline" size={19} color={theme.primary} />
                <ThemedText style={[styles.markText, { color: theme.primary }]}>Marcar como leída</ThemedText>
              </>
            )}
          </Pressable>
        )}
      </View>
    );
  };

  const error = ownerReady ? state.error : null;
  const canRetry = error?.kind === "network";

  return (
    <ThemedView style={styles.container}>
      <View style={styles.heroWrap}>
        <View style={styles.hero}>
          <View style={styles.heroDecorationTop} />
          <View style={styles.heroDecorationBottom} />
          <View style={styles.heroTopRow}>
            <View style={styles.heroCopy}>
              <ThemedText lightColor={BrandColors.onPrimaryEyebrow} darkColor={BrandColors.onPrimaryEyebrow} style={styles.eyebrow}>
                CENTRO DE AVISOS
              </ThemedText>
              <ThemedText lightColor={BrandColors.onPrimary} darkColor={BrandColors.onPrimary} style={styles.heroTitle}>
                Tus notificaciones
              </ThemedText>
            </View>
            <View style={styles.heroIcon}>
              <MaterialCommunityIcons
                name={unreadCount && unreadCount > 0 ? "bell-ring-outline" : "bell-check-outline"}
                size={30}
                color={BrandColors.onPrimary}
              />
            </View>
          </View>
          <ThemedText lightColor={BrandColors.onPrimaryMuted} darkColor={BrandColors.onPrimaryMuted} style={styles.heroDescription}>
            {unreadCount === null
              ? "Revisa aquí las novedades importantes de tu cuenta."
              : unreadCount === 0
                ? "Estás al día. No tienes avisos pendientes por revisar."
                : `Tienes ${unreadCount === 1 ? "1 aviso pendiente" : `${unreadCount} avisos pendientes`} por revisar.`}
          </ThemedText>
          <View
            style={styles.filters}
            accessibilityRole="tablist"
            accessibilityLabel="Filtrar notificaciones"
          >
            {FILTERS.map((filter) => {
              const selected = state.filter === filter.key;
              return (
                <Pressable
                  key={filter.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected, disabled: !ownerReady || state.marking.length > 0 }}
                  accessibilityLabel={`Filtrar: ${filter.label}`}
                  disabled={!ownerReady || state.marking.length > 0}
                  onPress={() => void store.setFilter(filter.key)}
                  style={({ pressed }) => [
                    styles.filter,
                    selected && styles.filterSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  <MaterialCommunityIcons
                    name={filter.key === "unread" ? "bell-ring-outline" : "check-all"}
                    size={18}
                    color={selected ? BrandColors.primary : BrandColors.onPrimary}
                  />
                  <ThemedText
                    lightColor={selected ? BrandColors.primary : BrandColors.onPrimary}
                    darkColor={selected ? BrandColors.primary : BrandColors.onPrimary}
                    style={styles.filterLabel}
                  >
                    {filter.label}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
      {loading || !ownerId ? (
        <View style={styles.center}>
          {loading && <ActivityIndicator color={theme.primary} />}
          <ThemedText style={styles.message}>
            {loading
              ? "Cargando notificaciones…"
              : "Inicia sesión para ver notificaciones."}
          </ThemedText>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={ownerReady && state.refreshing}
              onRefresh={refresh}
              tintColor={theme.primary}
              colors={[theme.primary]}
            />
          }
          ListHeaderComponent={
            <View style={styles.header}>
              <View style={[styles.notice, { backgroundColor: theme.primarySoft }]}>
                <View style={[styles.noticeIcon, { backgroundColor: theme.surface }]}>
                  <MaterialCommunityIcons name="information-outline" size={21} color={theme.primary} />
                </View>
                <ThemedText style={[styles.noticeText, { color: theme.mutedText }]}>{INTERNAL_NOTICE}</ThemedText>
              </View>
              {ownerReady && <PushPermissionPanel key={`${ownerId}:${sessionRevision}`} theme={theme} />}
              {(unreadCount !== null || (ownerReady && state.loaded && !error)) && (
                <View style={[styles.summary, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <View style={[styles.summaryIcon, { backgroundColor: theme.primarySoft }]}>
                    <MaterialCommunityIcons name="inbox-outline" size={22} color={theme.primary} />
                  </View>
                  <View style={styles.summaryCopy}>
                    {unreadCount !== null && (
                      <ThemedText style={styles.summaryTitle}>{unreadCount} notificaciones no leídas en total</ThemedText>
                    )}
                    {ownerReady && state.loaded && !error && (
                      <ThemedText style={[styles.small, { color: theme.mutedText }]}>
                        {state.filter === 'unread'
                          ? `${items.length} notificaciones sin leer cargadas`
                          : `${items.length} de ${state.total} notificaciones leídas cargadas`}
                      </ThemedText>
                    )}
                  </View>
                </View>
              )}
              {error && (
                <View style={[styles.errorNotice, { backgroundColor: theme.dangerBackground, borderColor: theme.dangerBorder }]}>
                  <MaterialCommunityIcons name="alert-circle-outline" size={20} color={theme.danger} />
                  <ThemedText accessibilityRole="alert" style={[styles.errorText, { color: theme.danger }]}>{error.message}</ThemedText>
                </View>
              )}
              {ownerReady && state.markError && (
                <View style={[styles.errorNotice, { backgroundColor: theme.dangerBackground, borderColor: theme.dangerBorder }]}>
                  <MaterialCommunityIcons name="alert-circle-outline" size={20} color={theme.danger} />
                  <ThemedText accessibilityRole="alert" style={[styles.errorText, { color: theme.danger }]}>{state.markError.message}</ThemedText>
                </View>
              )}
            </View>
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <ThemedText style={styles.message}>
                {error
                  ? "No se pudieron consultar las notificaciones."
                  : state.hasMore
                    ? "No hay notificaciones sin leer en las páginas consultadas. Puedes cargar más."
                    : "No hay notificaciones para este filtro."}
              </ThemedText>
              {canRetry && (
                <Pressable
                  accessibilityRole="button"
                  onPress={refresh}
                  style={styles.retry}
                >
                  <ThemedText style={{ color: theme.primary }}>
                    Reintentar
                  </ThemedText>
                </Pressable>
              )}
            </View>
          }
          ListFooterComponent={
            !ownerReady ||
            !state.loaded ? null : state.loadingMore ? (
              <ActivityIndicator style={styles.footer} color={theme.primary} />
            ) : state.loadMoreError ? (
              <View style={styles.footer}>
                <ThemedText
                  accessibilityRole="alert"
                  style={{ color: theme.danger }}
                >
                  {state.loadMoreError}
                </ThemedText>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void store.loadMore()}
                >
                  <ThemedText style={{ color: theme.primary }}>
                    Reintentar carga
                  </ThemedText>
                </Pressable>
              </View>
            ) : state.hasMore ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => void store.loadMore()}
                style={[styles.more, { borderColor: theme.border }]}
              >
                <ThemedText style={{ color: theme.primary }}>
                  {state.filter === 'unread' ? 'Cargar más notificaciones' : `Cargar más (${items.length} de ${state.total})`}
                </ThemedText>
              </Pressable>
            ) : null
          }
        />
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  heroWrap: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16 },
  hero: { backgroundColor: BrandColors.primary, borderRadius: 22, overflow: "hidden", padding: 20, position: "relative" },
  heroDecorationTop: {
    backgroundColor: BrandColors.heroHighlight, borderRadius: 80, height: 150, opacity: 0.5,
    position: "absolute", right: -55, top: -65, width: 150,
  },
  heroDecorationBottom: {
    backgroundColor: BrandColors.heroAccent, borderRadius: 65, bottom: -70, height: 130, left: -45,
    opacity: 0.3, position: "absolute", width: 130,
  },
  heroTopRow: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  heroCopy: { flex: 1, paddingRight: 12 },
  eyebrow: { fontSize: 13, fontWeight: "700", letterSpacing: 0.7, lineHeight: 18 },
  heroTitle: { fontSize: 27, fontWeight: "800", lineHeight: 33, marginTop: 4 },
  heroIcon: {
    alignItems: "center", backgroundColor: BrandColors.overlay, borderColor: BrandColors.overlayBorder,
    borderRadius: 30, borderWidth: StyleSheet.hairlineWidth, height: 60, justifyContent: "center", width: 60,
  },
  heroDescription: { fontSize: 16, lineHeight: 23, marginTop: 14, maxWidth: 320 },
  filters: {
    flexDirection: "row",
    gap: 8,
    marginTop: 20,
  },
  filter: {
    alignItems: "center",
    backgroundColor: BrandColors.overlaySubtle,
    borderColor: BrandColors.overlay,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    flex: 1,
    flexDirection: "row",
    gap: 7,
    justifyContent: "center",
    minHeight: 48,
    paddingHorizontal: 10,
  },
  filterSelected: { backgroundColor: BrandColors.onPrimary, borderColor: BrandColors.onPrimary },
  filterLabel: { fontSize: 14, fontWeight: "700", lineHeight: 19 },
  center: {
    flex: 1,
    minHeight: 180,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 20,
  },
  list: { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 32, gap: 12 },
  header: { gap: 12, paddingBottom: 4 },
  notice: { alignItems: "flex-start", borderRadius: 16, flexDirection: "row", gap: 11, padding: 14 },
  noticeIcon: { alignItems: "center", borderRadius: 11, height: 38, justifyContent: "center", width: 38 },
  noticeText: { flex: 1, fontSize: 13, lineHeight: 19 },
  summary: {
    alignItems: "center", borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, flexDirection: "row", gap: 12,
    padding: 14, shadowColor: BrandColors.shadow, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08,
    shadowRadius: 10, elevation: 1,
  },
  summaryIcon: { alignItems: "center", borderRadius: 12, height: 44, justifyContent: "center", width: 44 },
  summaryCopy: { flex: 1, gap: 2 },
  summaryTitle: { fontSize: 15, fontWeight: "700", lineHeight: 21 },
  errorNotice: { alignItems: "flex-start", borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, flexDirection: "row", gap: 9, padding: 12 },
  errorText: { flex: 1, fontSize: 13, lineHeight: 19 },
  row: {
    borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden",
    shadowColor: BrandColors.shadow, shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.12, shadowRadius: 12, elevation: 2,
  },
  rowContent: { alignItems: "flex-start", flexDirection: "row", gap: 12, padding: 14 },
  iconBox: { alignItems: "center", borderRadius: 12, height: 52, justifyContent: "center", width: 52 },
  textGroup: { flex: 1, gap: 5 },
  titleRow: { alignItems: "flex-start", flexDirection: "row", gap: 8, justifyContent: "space-between" },
  title: { flex: 1, fontSize: 17, lineHeight: 23 },
  unreadTitle: { fontWeight: "700" },
  statusPill: { alignItems: "center", borderRadius: 999, flexDirection: "row", gap: 5, paddingHorizontal: 9, paddingVertical: 3 },
  statusDot: { borderRadius: 4, height: 7, width: 7 },
  statusText: { fontSize: 12, fontWeight: "700", lineHeight: 17 },
  body: { fontSize: 15, lineHeight: 21 },
  metaRow: { alignItems: "center", flexDirection: "row", gap: 5, marginTop: 2 },
  meta: { fontSize: 13, lineHeight: 18 },
  chevron: { alignSelf: "center" },
  markButton: {
    alignItems: "center",
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    gap: 6,
    justifyContent: "center",
    minHeight: 46,
  },
  markText: { fontWeight: "700", fontSize: 15 },
  more: { alignItems: "center", minHeight: 48, justifyContent: "center", padding: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: 14 },
  footer: { alignItems: "center", gap: 8, paddingVertical: 16 },
  retry: { padding: 10 },
  message: { textAlign: "center" },
  small: { fontSize: 13, lineHeight: 18 },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.5 },
});
