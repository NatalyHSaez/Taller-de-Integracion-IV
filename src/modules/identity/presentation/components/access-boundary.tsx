import { Redirect, usePathname, useRouter, useSegments, type Href } from "expo-router";
import type { PropsWithChildren } from "react";

import { useAppState } from "@/src/core/presentation/session/use-app-state";

import { Action, Copy, FlowPage } from "../../../../shared/presentation/components/flow-ui";

export function AccessBoundary({ children }: PropsWithChildren) {
  const { user, selectedPatient, permissions, sessionMode } = useAppState();

  const path = usePathname();
  const segments = useSegments();
  const router = useRouter();

  const isAuthRoute = segments[0] === "(auth)";

  const isPublicPage = path === "/invitacion";

  const isSelectPatient = path === "/select-patient";
  const isOwnInbox = path === "/notificaciones" || path.startsWith("/notificacion/");
  // La bandeja pertenece al usuario autenticado, no a un vínculo clínico.
  if (user && sessionMode === "backend" && isOwnInbox) return children;

  // El médico no utiliza las pantallas de registro o administración del paciente.
  if (user?.role === "doctor") {
    if (isSelectPatient) return children;
    const hasPatient = Boolean(selectedPatient && permissions.profile);
    // Pantallas del médico que no dependen de un paciente elegido
    // (Mis pacientes, nueva consulta y medición en visita reciben el paciente por parámetro).
    if (["/", "/menu", "/perfil", "/configuracion", "/mis-pacientes"].includes(path) ||
        path.startsWith("/consulta/") || path.startsWith("/visita/")) return children;
    if (path === "/ficha-clinica" && hasPatient) return children;
    if ((path === "/alertas-medicas" || path.startsWith("/lectura/")) &&
        hasPatient && permissions.alerts && permissions.read) return children;
    // Atención médica, tratamiento y documentos del paciente elegido.
    if ((path === "/atencion" || path.startsWith("/atencion/") || path === "/tratamiento" ||
        path.startsWith("/documentos")) && hasPatient) return children;
    return <Redirect href={hasPatient ? "/ficha-clinica" : "/(auth)/select-patient"} />;
  }
  if ((path === "/ficha-clinica" || path === "/alertas-medicas") && user) return <Redirect href="/(tabs)" />;


  /*
   * La consulta domiciliaria y la medición en visita son solo del médico
   * (el médico ya fue atendido en el bloque anterior).
   */
  const isDoctorOnlyPage = path.startsWith("/consulta/nueva") || path.startsWith("/visita");

  if (user && isDoctorOnlyPage) {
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
  if (user && isAuthRoute && !isSelectPatient) {
    return <Redirect href={(
      selectedPatient || user.role === 'patient'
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

  const canAccessWithoutPatient =
    isRealPatient ||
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
  if (user?.role === "caregiver" && !isAuthRoute && !isPublicPage) {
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
