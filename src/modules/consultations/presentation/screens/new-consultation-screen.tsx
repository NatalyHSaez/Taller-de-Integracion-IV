import { useLocalSearchParams } from 'expo-router';

import { ConsultationWizard } from '@/src/modules/consultations/presentation/components/consultation-wizard';
import { ThemedView } from '@/src/shared/presentation/components/themed-view';

/** Consulta domiciliaria: asistente de 5 pasos (solo médicos; el acceso se controla en AccessBoundary). */
export default function NuevaConsultaScreen() {
  const { patientId, consultationId } = useLocalSearchParams<{ patientId?: string; consultationId?: string }>();

  return (
    <ThemedView style={{ flex: 1 }}>
      <ConsultationWizard
        initialPatientId={typeof patientId === 'string' ? patientId : undefined}
        initialConsultationId={typeof consultationId === 'string' ? consultationId : undefined}
      />
    </ThemedView>
  );
}
