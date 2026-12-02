import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  canViewConsultation,
  patientVisibleConsultations,
  type Consultation,
  type ConsultationActor,
  type ConsultationDocument,
} from '@/src/modules/consultations/domain/consultation';
import { documentsGateway } from '@/src/modules/medical-care/application/ports/documents-port';
import { consultationsGateway } from '@/src/modules/consultations/application/ports/consultations-port';
import { getApiErrorMessage } from '@/src/core/domain/errors';
import { useColorScheme } from '@/src/shared/presentation/hooks/use-color-scheme';
import { Colors, StatusColors } from '@/src/shared/presentation/theme';

function formatDate(value: string | null): string {
  if (!value) return '';
  return new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value));
}

/** Atención médica del paciente: solo consultas finalizadas, más recientes primero. */
export function PatientConsultationsList({ actor }: { actor: ConsultationActor }) {
  const router = useRouter();
  const theme = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const [items, setItems] = useState<Consultation[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    consultationsGateway().listPatientConsultations(actor.userId, 'FINALIZED')
      .then((all) => setItems(patientVisibleConsultations(all, actor.userId)))
      .catch((cause) => setError(getApiErrorMessage(cause, 'No se pudieron cargar tus consultas.')));
  }, [actor.userId]);

  if (error) return <Notice text={error} />;
  if (!items) return <ActivityIndicator style={styles.loader} color={theme.primary} />;
  if (items.length === 0) return <Notice text="Aún no tienes consultas finalizadas." />;

  return (
    <View style={styles.list}>
      {items.map((consultation) => (
        <Pressable
          key={consultation.id}
          accessibilityRole="button"
          accessibilityLabel={`Ver consulta del ${formatDate(consultation.finalizedAt)}`}
          onPress={() => router.push({ pathname: '/consulta/[id]', params: { id: consultation.id } })}
          style={({ pressed }) => [styles.card, { backgroundColor: theme.surface, borderColor: theme.border }, pressed && styles.pressed]}>
          <View style={[styles.icon, { backgroundColor: theme.primarySoft }]}>
            <MaterialCommunityIcons name="stethoscope" size={22} color={theme.primary} />
          </View>
          <View style={styles.cardCopy}>
            <Text style={[styles.cardTitle, { color: theme.text }]} numberOfLines={1}>{consultation.reason || 'Consulta médica'}</Text>
            <Text style={{ color: theme.mutedText, fontSize: 13 }}>{formatDate(consultation.finalizedAt)}</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color={theme.primary} />
        </Pressable>
      ))}
    </View>
  );
}

/** Detalle de una consulta finalizada: impresión, diagnóstico, indicaciones, prescripciones y PDF. */
export function ConsultationDetail({ consultationId, actor }: { consultationId: string; actor: ConsultationActor }) {
  const theme = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const [consultation, setConsultation] = useState<Consultation | null>(null);
  const [documents, setDocuments] = useState<ConsultationDocument[]>([]);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const openDocument = async (document: ConsultationDocument) => {
    setOpeningId(document.id);
    try {
      const uri = await documentsGateway().fetchDocumentFile(document.id, document.fileName);
      await documentsGateway().shareDocumentFile(uri, document.mimeType, document.fileName);
    } catch (cause) {
      Alert.alert('No se pudo abrir el documento', getApiErrorMessage(cause, 'Intenta nuevamente.'));
    } finally {
      setOpeningId(null);
    }
  };
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const found = await consultationsGateway().getConsultation(consultationId);
        if (!active) return;
        setConsultation(found);
        if (found && canViewConsultation(found, actor)) {
          setDocuments(await consultationsGateway().listConsultationDocuments(consultationId));
        }
      } catch (cause) {
        if (active) setError(getApiErrorMessage(cause, 'No se pudo cargar la consulta.'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- actor se reconstruye en cada render; bastan sus campos
  }, [consultationId, actor.userId, actor.role]);

  if (loading) return <ActivityIndicator style={styles.loader} color={theme.primary} />;
  if (error) return <Notice text={error} />;
  if (!consultation || !canViewConsultation(consultation, actor)) {
    return <Notice text="Esta consulta no está disponible." />;
  }

  return (
    <ScrollView contentContainerStyle={styles.detail}>
      <Section title="Fecha" value={formatDate(consultation.finalizedAt)} />
      <Section title="Motivo" value={consultation.reason} />
      <Section title="Impresión clínica" value={consultation.clinicalImpression} />
      <Section title="Diagnóstico" value={consultation.diagnosis} />
      <Section title="Indicaciones" value={consultation.instructions} />

      <Text style={[styles.heading, { color: theme.text }]}>Prescripciones</Text>
      {consultation.prescriptions.length === 0 ? (
        <Notice text="Sin prescripciones registradas." />
      ) : (
        consultation.prescriptions.map((item, index) => (
          <View key={item.id ?? index} style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.cardCopy}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>{item.medication}</Text>
              <Text style={{ color: theme.mutedText }}>{item.dose} · {item.frequency} · {item.duration}</Text>
            </View>
          </View>
        ))
      )}

      <Text style={[styles.heading, { color: theme.text }]}>Documentos</Text>
      {documents.length === 0 ? (
        <Notice text="Sin documentos disponibles." />
      ) : (
        documents.map((document) => (
          <Pressable
            key={document.id}
            accessibilityRole="button"
            disabled={openingId !== null}
            accessibilityLabel={`Abrir ${document.fileName}`}
            onPress={() => void openDocument(document)}
            style={({ pressed }) => [styles.card, { backgroundColor: theme.surface, borderColor: theme.border, opacity: openingId === document.id ? 0.6 : 1 }, pressed && styles.pressed]}>
            <MaterialCommunityIcons
              name={document.mimeType === 'application/pdf' ? 'file-pdf-box' : 'file-image-outline'}
              size={24}
              color={StatusColors.danger.foreground}
            />
            <View style={styles.cardCopy}>
              <Text style={[styles.cardTitle, { color: theme.text }]} numberOfLines={1}>{document.fileName}</Text>
              <Text style={{ color: theme.mutedText, fontSize: 13 }}>{openingId === document.id ? 'Abriendo…' : 'Toca para abrir'}</Text>
            </View>
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}

function Section({ title, value }: { title: string; value: string }) {
  const theme = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  return (
    <View style={styles.section}>
      <Text style={[styles.label, { color: theme.mutedText }]}>{title}</Text>
      <Text style={[styles.value, { color: theme.text }]}>{value.trim() || '—'}</Text>
    </View>
  );
}

function Notice({ text }: { text: string }) {
  const theme = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  return <Text style={[styles.notice, { color: theme.mutedText }]}>{text}</Text>;
}

const styles = StyleSheet.create({
  loader: { marginTop: 32 },
  list: { gap: 12, padding: 20 },
  detail: { gap: 14, padding: 20, paddingBottom: 32 },
  card: { alignItems: 'center', borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 12, minHeight: 62, padding: 12 },
  cardCopy: { flex: 1, gap: 2 },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  icon: { alignItems: 'center', borderRadius: 12, height: 40, justifyContent: 'center', width: 40 },
  pressed: { opacity: 0.76 },
  section: { gap: 4 },
  label: { fontSize: 13, fontWeight: '700' },
  value: { fontSize: 15, lineHeight: 21 },
  heading: { fontSize: 17, fontWeight: '800', marginTop: 6 },
  notice: { fontSize: 14, padding: 20, textAlign: 'center' },
});
