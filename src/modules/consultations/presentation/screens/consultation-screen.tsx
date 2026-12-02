import { useLocalSearchParams } from 'expo-router';

import { useAuth } from '@/src/modules/identity/presentation/hooks/use-auth';
import { ConsultationDetail } from '@/src/modules/consultations/presentation/components/consultation-views';
import { ThemedView } from '@/src/shared/presentation/components/themed-view';

/** Detalle de una consulta: el paciente la ve solo si está finalizada. */
export default function ConsultaDetalleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();

  return (
    <ThemedView style={{ flex: 1 }}>
      {user && typeof id === 'string' && (
        <ConsultationDetail consultationId={id} actor={{ userId: user.id, role: 'PATIENT' }} />
      )}
    </ThemedView>
  );
}
