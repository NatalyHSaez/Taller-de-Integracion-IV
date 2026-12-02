import { Redirect, usePathname, useRouter, useSegments, type Href } from "expo-router";
import type { PropsWithChildren } from "react";

import { useAppState } from "@/src/core/presentation/session/use-app-state";

import { Action, Copy, FlowPage } from "../../../../shared/presentation/components/flow-ui";

export function AccessBoundary({ children }: PropsWithChildren) {
  const { user, selectedPatient, permissions, sessionMode, linkedPatientsReady } = useAppState();

  const path = usePathname();
  const segments = useSegments();
  const router = useRouter();

  const isAuthRoute = segments[0] === "(auth)";

  const isPublicPage = path === "/invitacion";

  const isSelectPatient = path === "/select-patient";

  /*
   * La consulta domiciliaria la crea solo el médico.
   */
  const isDoctorOnlyPage = path.startsWith("/consulta/nueva") || path.startsWith("/visita");

  if (user && user.role !== "doctor" && isDoctorOnlyPage) {
    return <Redirect href="/(tabs)" />;
  }

  /*
   * Sin sesión solo pueden utilizarse:
   * - pantallas de autenticación;
   *
   * select-patient requiere usuario autenticado.
   */
  if (!user && (!isAuthRoute || isSelectPatient) && !isPublicPage) {
    return <Redirect href="/(auth)/login" />;
  }

  /*
   * Un usuario ya autenticado no debería volver
   * a Login/Registro.
   *
   * IMPORTANTE:
   * select-patient queda excluida porque un
   * cuidador autenticado puede necesitar pasar
   * por ella.
   */
  if (user?.role === "doctor" && user.doctorStatus !== "VERIFIED" && !isSelectPatient) return <Redirect href="/(auth)/select-patient" />;
  // Login publica la identidad antes de terminar GET /me/patients.
  // No redirigir al selector mientras se recupera la preferencia del médico.
  if (user?.role === 'doctor' && user.doctorStatus === 'VERIFIED' &&
      isAuthRoute && !isSelectPatient && !linkedPatientsReady) return children;
  if (user && isAuthRoute && !isSelectPatient) {
    return <Redirect href={(
      user.role === 'doctor'
        ? '/mis-pacientes'
        : selectedPatient
          ? '/(tabs)'
          : user.role === 'patient'
            ? '/(tabs)'
            : '/(auth)/select-patient'
    ) as Href} />;
  }

  /*
   * Para entrar al resto de la aplicación debe
   * existir un paciente seleccionado.
   *
   * Perfil se permite porque corresponde al
   * propio usuario.
   */
  const isRealPatient =
    sessionMode === "backend" && user?.role === "patient";

  const isRealCaregiver =
    sessionMode === "backend" && user?.role === "caregiver";

  const isRealDoctor =
    sessionMode === "backend" && user?.role === "doctor";

  const canAccessWithoutPatient =
    isRealPatient ||
    (isRealDoctor && (path === "/" || path === "/menu" || path === "/configuracion" || path === "/mis-pacientes" || isDoctorOnlyPage || path.startsWith("/consulta/"))) ||
    (isRealCaregiver &&
      (path === "/" ||
        path === "/menu" ||
        path === "/vinculos"));

  if (
    user &&
    !isAuthRoute &&
    !isPublicPage &&
    path !== "/perfil" &&
    !selectedPatient &&
    !canAccessWithoutPatient
  ) {
    return <Redirect href="/(auth)/select-patient" />;
  }

  /*
   * Permisos del cuidador.
   */
  if ((user?.role === "caregiver" || user?.role === "doctor") && !isAuthRoute && !isPublicPage) {
    const readPage =
      ["/historial", "/graficos", "/seguimiento"].includes(path) ||
      path.startsWith("/lectura/");

    const alertPage = path === "/alertas";

    const profilePage = path === '/paciente-vinculado';
    if (
      (readPage && !permissions.read) ||
      (path === "/registrar-medicion" && !permissions.write) ||
      (alertPage && !permissions.alerts) ||
      (profilePage && !permissions.profile)
    ) {
      return (
        <FlowPage title="Acceso limitado">
          <Copy>
            Esta sección no está incluida en los permisos de tu vínculo.
          </Copy>

          <Action
            label="Volver al inicio"
            onPress={() => router.replace("/(tabs)")}
          />
        </FlowPage>
      );
    }
  }

  return children;
}
