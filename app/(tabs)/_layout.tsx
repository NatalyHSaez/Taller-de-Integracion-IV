import Feather from "@expo/vector-icons/Feather";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Tabs, useFocusEffect, usePathname, useRouter } from "expo-router";
import { useCallback, type ComponentProps } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type ColorValue,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAppState } from "@/src/core/presentation/session/use-app-state";
import { useSharedPatientAlerts } from "@/src/modules/evaluation/presentation/hooks/patient-alerts-context";
import { HapticTab } from "@/src/shared/presentation/components/haptic-tab";
import { useColorScheme } from "@/src/shared/presentation/hooks/use-color-scheme";
import { BrandColors, Colors } from "@/src/shared/presentation/theme";

type TabIconName = ComponentProps<typeof Feather>["name"];

function TabBarIcon({
  color,
  focused,
  name,
}: {
  color: ColorValue;
  focused: boolean;
  name: TabIconName;
}) {
  return (
    <View style={styles.tabIconContainer}>
      <Feather color={color} name={name} size={22} />
      {focused && (
        <View style={[styles.activeIndicator, { backgroundColor: color }]} />
      )}
    </View>
  );
}

function TabBarLabel({
  color,
  focused,
  label,
}: {
  color: ColorValue;
  focused: boolean;
  label: string;
}) {
  return (
    <Text
      style={[styles.tabLabel, focused && styles.tabLabelFocused, { color }]}
    >
      {label}
    </Text>
  );
}

function SharedHeader() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { user, selectedPatient, sessionMode } = useAppState();
  const isRealSession = sessionMode === "backend";
  const patientName = selectedPatient?.name;
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme === "dark" ? "dark" : "light"];

  const date = new Intl.DateTimeFormat("es-CL", {
    day: "numeric",
    month: "long",
  }).format(new Date());
  const isCaregiver = user?.role === "caregiver";

  let heading = `Hola, ${user?.name.split(" ")[0] ?? ""}`;

  let subtitle =
    isCaregiver && patientName
      ? `Acompañas a ${patientName}`
      : isRealSession && isCaregiver
        ? "Sin paciente seleccionado"
        : "Resumen de salud";
  if (pathname === "/seguimiento") {
    heading = "Seguimiento";
    subtitle =
      isCaregiver && patientName
        ? `Mediciones de ${patientName}`
        : "Tus mediciones";
  } else if (pathname === "/alertas") {
    heading = "Alertas";
    subtitle =
      isCaregiver && patientName
        ? `Avisos de ${patientName}`
        : "Avisos importantes";
  } else if (pathname === "/menu") {
    heading = "Menú";
    subtitle = "Opciones de tu cuenta";
  }

  return (
    <View
      style={[
        styles.sharedHeader,
        { backgroundColor: theme.background, paddingTop: insets.top + 12 },
      ]}
    >
      <View style={styles.headerCopy}>
        <Text style={[styles.headerDate, { color: theme.primary }]}>
          {date}
        </Text>
        <Text style={[styles.headerGreeting, { color: theme.text }]}>
          {heading}
        </Text>
        <Text
          style={[styles.headerSubtitle, { color: theme.mutedText }]}
          numberOfLines={1}
        >
          {subtitle}
        </Text>
      </View>
      <View style={styles.headerActions}>
        <Pressable
          accessibilityLabel="Abrir notificaciones"
          accessibilityRole="button"
          onPress={() => router.push("/notificaciones")}
          style={styles.notificationButton}
        >
          <MaterialCommunityIcons
            name="bell-outline"
            size={23}
            color={theme.primary}
          />
        </Pressable>
        <Pressable
          accessibilityLabel="Abrir perfil"
          accessibilityRole="button"
          onPress={() => router.push("/perfil")}
          style={[
            styles.avatar,
            { backgroundColor: theme.primarySoft, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.avatarText, { color: theme.primary }]}>
            {user?.name.slice(0, 2).toUpperCase()}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function GraphicsHeader() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme === "dark" ? "dark" : "light"];

  return (
    <View
      style={[
        styles.graphicsHeader,
        {
          backgroundColor: theme.background,
          paddingTop: insets.top,
          borderBottomColor: theme.border,
        },
      ]}
    >
      <Pressable
        accessibilityLabel="Volver"
        accessibilityRole="button"
        onPress={() => router.replace("/seguimiento")}
        hitSlop={10}
        style={({ pressed }) => [
          styles.graphicsBackButton,
          pressed && { opacity: 0.5 },
        ]}
      >
        <MaterialCommunityIcons
          name="arrow-left"
          size={26}
          color={theme.text}
        />
      </Pressable>

      <Text style={[styles.graphicsHeaderTitle, { color: theme.text }]}>
        Gráficos
      </Text>
    </View>
  );
}

export default function TabLayout() {
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme === "dark" ? "dark" : "light"];
  const tint = theme.primary;
  const { controller, state } = useSharedPatientAlerts();
  const { selectedPatient, permissions, sessionMode } = useAppState();
  const count = sessionMode === 'backend' && permissions.alerts &&
    selectedPatient?.id === state.patientId && !state.error ? state.counts?.open : undefined;
  useFocusEffect(useCallback(() => { void controller.refresh(); }, [controller]));

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: tint,
        tabBarInactiveTintColor: theme.tabIconDefault,
        tabBarHideOnKeyboard: true,
        headerShown: true,
        header: () => <SharedHeader />,
        tabBarButton: HapticTab,
        tabBarItemStyle: styles.tabBarItem,
        tabBarStyle: {
          backgroundColor: theme.tabBarBackground,
          borderTopColor: theme.tabBarBorder,
          borderTopWidth: StyleSheet.hairlineWidth,
          elevation: 2,
          paddingTop: 7,
          shadowColor: BrandColors.neutralShadow,
          shadowOffset: { width: 0, height: -1 },
          shadowOpacity: colorScheme === "dark" ? 0.12 : 0.04,
          shadowRadius: 4,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Inicio",
          tabBarAccessibilityLabel: "Ir a Inicio",
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon color={color} focused={focused} name="home" />
          ),
          tabBarLabel: ({ color, focused }) => (
            <TabBarLabel color={color} focused={focused} label="Inicio" />
          ),
        }}
      />
      <Tabs.Screen
        name="seguimiento"
        options={{
          title: "Seguimiento",
          tabBarAccessibilityLabel: "Ir a Seguimiento",
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon color={color} focused={focused} name="activity" />
          ),
          tabBarLabel: ({ color, focused }) => (
            <TabBarLabel color={color} focused={focused} label="Seguimiento" />
          ),
        }}
      />
      <Tabs.Screen
        name="alertas"
        options={{
          title: "Alertas",
          tabBarAccessibilityLabel: count === undefined ? "Ir a Alertas" : `Ir a Alertas, ${count} abiertas`,
          tabBarBadge: count && count > 0 ? (count > 99 ? "99+" : count) : undefined,
          tabBarBadgeStyle: { backgroundColor: theme.danger, color: theme.onPrimary },
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon color={color} focused={focused} name="alert-triangle" />
          ),
          tabBarLabel: ({ color, focused }) => (
            <TabBarLabel color={color} focused={focused} label="Alertas" />
          ),
        }}
      />
      <Tabs.Screen
        name="menu"
        options={{
          title: "Menú",
          tabBarAccessibilityLabel: "Ir al Menú",
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon color={color} focused={focused} name="menu" />
          ),
          tabBarLabel: ({ color, focused }) => (
            <TabBarLabel color={color} focused={focused} label="Menú" />
          ),
        }}
      />
      <Tabs.Screen
        name="vinculos"
        options={{
          href: null,
          headerShown: false,
          tabBarStyle: { display: "none" },
          title: "Vínculos",
        }}
      />
      <Tabs.Screen name="atencion" options={{ href: null }} />
      <Tabs.Screen
        name="graficos"
        options={{
          href: null,
          title: "Gráficos",
          headerShown: true,
          header: () => <GraphicsHeader />,
          tabBarStyle: { display: "none" },
        }}
      />
      <Tabs.Screen
        name="documentos"
        options={{ href: null, headerShown: false }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  sharedHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    paddingBottom: 16,
    paddingHorizontal: 20,
  },
  headerCopy: { flex: 1, paddingRight: 8 },
  headerDate: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.8,
    marginBottom: 4,
    textTransform: "uppercase",
  },
  headerGreeting: {
    fontSize: 29,
    fontWeight: "800",
    letterSpacing: -0.6,
    lineHeight: 36,
  },
  headerSubtitle: { fontSize: 14, lineHeight: 20 },
  headerActions: { alignItems: "center", flexDirection: "row", gap: 12 },
  notificationButton: {
    alignItems: "center",
    height: 44,
    justifyContent: "center",
    width: 40,
  },
  notificationDot: {
    borderRadius: 5,
    height: 8,
    position: "absolute",
    right: 5,
    top: 7,
    width: 8,
  },
  avatar: {
    alignItems: "center",
    borderRadius: 23,
    borderWidth: StyleSheet.hairlineWidth,
    height: 46,
    justifyContent: "center",
    width: 46,
  },
  avatarText: { fontSize: 14, fontWeight: "800" },
  tabBarItem: {
    paddingVertical: 1,
  },
  tabIconContainer: {
    alignItems: "center",
    height: 29,
    justifyContent: "flex-start",
    paddingTop: 1,
    position: "relative",
    width: 32,
  },
  activeIndicator: {
    borderRadius: 2,
    bottom: 0,
    height: 2,
    position: "absolute",
    width: 18,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: "500",
    lineHeight: 14,
  },
  tabLabelFocused: {
    fontWeight: "600",
  },
  graphicsHeader: {
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    minHeight: 56,
    paddingHorizontal: 12,
  },

  graphicsBackButton: {
    alignItems: "center",
    height: 44,
    justifyContent: "center",
    width: 44,
  },

  graphicsHeaderTitle: {
    fontSize: 17,
    fontWeight: "600",
    marginLeft: 4,
  },
});
