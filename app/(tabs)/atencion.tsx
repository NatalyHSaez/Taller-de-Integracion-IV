import { useAuth } from '@/src/modules/identity/presentation/hooks/use-auth';
import { PatientConsultationsList } from '@/src/modules/consultations/presentation/components/consultation-views';
import { ThemedView } from '@/src/shared/presentation/components/themed-view';

/** Atención médica: el paciente ve sus consultas finalizadas. */
export default function AtencionScreen() {
  const { user } = useAuth();

  return (
    <ThemedView style={{ flex: 1 }}>
      {user && <PatientConsultationsList actor={{ userId: user.id, role: 'PATIENT' }} />}
    </ThemedView>
  );
}
