import { Redirect } from 'expo-router';

/** El mismo acceso real consulta /me y valida la verificación profesional. */
export default function ProfessionalLoginScreen() {
  return <Redirect href="/(auth)/login" />;
}
