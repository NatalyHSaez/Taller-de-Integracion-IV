import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  doctorPatients,
  filterPatientsByName,
  paginate,
  DOCTOR_PAGE_SIZE,
} from '@/src/modules/relationships/application/use-cases/doctor-patients';
import { relationshipsRepository } from '@/src/modules/relationships/application/ports/relationships-port';
import type { MyPatientResponse } from '@/src/modules/relationships/domain/relationships';
import { getApiErrorMessage } from '@/src/core/domain/errors';
import { useColorScheme } from '@/src/shared/presentation/hooks/use-color-scheme';
import { Colors } from '@/src/shared/presentation/theme';

/** Inicio del médico: sus pacientes vinculados, con filtro por nombre y paginación. */
export function DoctorPatientsView() {
  const router = useRouter();
  const theme = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];

  const [patients, setPatients] = useState<MyPatientResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const load = () => {
    setLoading(true);
    setError('');
    relationshipsRepository().getMePatients()
      .then((items) => setPatients(doctorPatients(items)))
      .catch((cause) => setError(getApiErrorMessage(cause, 'No se pudieron cargar tus pacientes.')))
      .finally(() => setLoading(false));
  };

  // Carga inicial: el estado solo cambia cuando llega la respuesta.
  useEffect(() => {
    relationshipsRepository().getMePatients()
      .then((items) => setPatients(doctorPatients(items)))
      .catch((cause) => setError(getApiErrorMessage(cause, 'No se pudieron cargar tus pacientes.')))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => filterPatientsByName(patients, query), [patients, query]);
  const current = paginate(filtered, page, DOCTOR_PAGE_SIZE);

  return (
    <FlatList
      data={current.items}
      keyExtractor={(item) => item.patientId}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      style={{ backgroundColor: theme.background }}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Mis pacientes</Text>
          <View style={[styles.search, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <MaterialCommunityIcons name="magnify" size={20} color={theme.mutedText} />
            <TextInput
              accessibilityLabel="Buscar paciente por nombre"
              placeholder="Buscar por nombre"
              placeholderTextColor={theme.mutedText}
              value={query}
              onChangeText={(value) => {
                setQuery(value);
                setPage(1);
              }}
              style={[styles.searchInput, { color: theme.text }]}
            />
          </View>
          {loading && <ActivityIndicator color={theme.primary} />}
          {!!error && (
            <Pressable accessibilityRole="button" onPress={load} style={styles.retry}>
              <Text style={{ color: theme.primary }}>{error} Toca para reintentar.</Text>
            </Pressable>
          )}
        </View>
      }
      ListEmptyComponent={
        loading || error ? null : (
          <Text style={[styles.empty, { color: theme.mutedText }]}>
            {patients.length === 0 ? 'Aún no tienes pacientes vinculados.' : 'Ningún paciente coincide con la búsqueda.'}
          </Text>
        )
      }
      renderItem={({ item }) => (
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.cardHeader}>
            <View style={[styles.avatar, { backgroundColor: theme.primarySoft }]}>
              <MaterialCommunityIcons name="account-outline" size={22} color={theme.primary} />
            </View>
            <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>{item.fullName}</Text>
          </View>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Iniciar consulta con ${item.fullName}`}
              onPress={() => router.push({ pathname: '/consulta/nueva', params: { patientId: item.patientId } })}
              style={({ pressed }) => [styles.actionButton, { backgroundColor: theme.primary }, pressed && styles.pressed]}>
              <MaterialCommunityIcons name="stethoscope" size={18} color="#fff" />
              <Text style={[styles.actionText, { color: '#fff' }]}>Consulta</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Registrar medición de ${item.fullName}`}
              onPress={() => router.push({ pathname: '/visita/medicion', params: { patientId: item.patientId, patientName: item.fullName } })}
              style={({ pressed }) => [styles.actionButton, { borderColor: theme.primary, borderWidth: 1 }, pressed && styles.pressed]}>
              <MaterialCommunityIcons name="heart-pulse" size={18} color={theme.primary} />
              <Text style={[styles.actionText, { color: theme.primary }]}>Medición</Text>
            </Pressable>
          </View>
        </View>
      )}
      ListFooterComponent={
        current.totalPages > 1 ? (
          <View style={styles.pager}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Página anterior"
              disabled={current.page <= 1}
              onPress={() => setPage(current.page - 1)}
              style={[styles.pagerButton, { borderColor: theme.border, opacity: current.page <= 1 ? 0.4 : 1 }]}>
              <MaterialCommunityIcons name="chevron-left" size={22} color={theme.primary} />
            </Pressable>
            <Text style={[styles.pagerText, { color: theme.text }]}>
              Página {current.page} de {current.totalPages}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Página siguiente"
              disabled={current.page >= current.totalPages}
              onPress={() => setPage(current.page + 1)}
              style={[styles.pagerButton, { borderColor: theme.border, opacity: current.page >= current.totalPages ? 0.4 : 1 }]}>
              <MaterialCommunityIcons name="chevron-right" size={22} color={theme.primary} />
            </Pressable>
          </View>
        ) : null
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { gap: 12, padding: 20, paddingBottom: 32 },
  header: { gap: 14 },
  title: { fontSize: 22, fontWeight: '800' },
  search: { alignItems: 'center', borderRadius: 12, borderWidth: 1, flexDirection: 'row', gap: 8, paddingHorizontal: 12 },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 11 },
  retry: { paddingVertical: 6 },
  empty: { fontSize: 14, paddingVertical: 24, textAlign: 'center' },
  card: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, gap: 12, padding: 12 },
  cardHeader: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  actions: { flexDirection: 'row', gap: 10 },
  actionButton: { alignItems: 'center', borderRadius: 10, flex: 1, flexDirection: 'row', gap: 6, justifyContent: 'center', minHeight: 42 },
  actionText: { fontSize: 14, fontWeight: '700' },
  avatar: { alignItems: 'center', borderRadius: 12, height: 40, justifyContent: 'center', width: 40 },
  name: { flex: 1, fontSize: 16, fontWeight: '700' },
  pressed: { opacity: 0.76 },
  pager: { alignItems: 'center', flexDirection: 'row', gap: 12, justifyContent: 'center', paddingVertical: 8 },
  pagerButton: { alignItems: 'center', borderRadius: 10, borderWidth: 1, height: 38, justifyContent: 'center', width: 38 },
  pagerText: { fontSize: 14, fontWeight: '600' },
});
