import { Action, Card, Copy, Field, FlowPage } from '@/src/shared/presentation/components/flow-ui';
import { useAppState } from '@/src/core/presentation/session/use-app-state';
import { useDemo } from '@/src/modules/demo/presentation/use-demo';
// Agregado: normaliza el código (espacios, guiones, minúsculas) y traduce los errores del backend.
import { consumeLinkCode } from '@/src/modules/relationships/application/use-cases/link-codes';
import { appState } from '@/src/core/application/session/app-state';
import { demo, type Invitation } from '@/src/modules/demo/infrastructure/demo-store';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

export default function InvitationScreen() {
  const router = useRouter(); const params = useLocalSearchParams<{ token?: string }>();
  const { user, selectedPatient, sessionMode } = useAppState();
  const { pendingToken, profiles, invitations } = useDemo();
  const [code, setCode] = useState(params.token ?? pendingToken ?? ''); const [preview, setPreview] = useState<Invitation>();
  const [error, setError] = useState(''); const [scanner, setScanner] = useState(false); const [install, setInstall] = useState(false);
  const [scanTime, setScanTime] = useState(() => Date.now());
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [realScannerOpen, setRealScannerOpen] = useState(false);
  const [linking, setLinking] = useState(false);
  const linkingRef = useRef(false);
  const scanHandled = useRef(false);

  function extractCode(value: string): string {
    const trimmed = value.trim();
    const match = trimmed.match(/[?&](?:token|code)=([^&#]+)/i);
    if (match) {
      try { return decodeURIComponent(match[1]).trim().toUpperCase(); }
      catch { return match[1].trim().toUpperCase(); }
    }
    return trimmed.toUpperCase();
  }

  async function openRealScanner() {
    setError('');
    const permission = cameraPermission?.granted
      ? cameraPermission
      : await requestCameraPermission();
    if (!permission.granted) {
      setError('Debes permitir el uso de la cámara para escanear el QR. También puedes escribir el código.');
      return;
    }
    scanHandled.current = false;
    setRealScannerOpen(true);
  }
  async function linkRealPatient(value: string = code) {
    if (linkingRef.current) return;
    linkingRef.current = true;
    setRealScannerOpen(false);
    setError('');
    setLinking(true);

    try {
      await consumeLinkCode(extractCode(value));

      // Actualizar la lista real desde /me/patients.
      // El código ya fue consumido: un fallo de recarga no invalida el vínculo.
      await appState.loadRealPatients().catch(() => { /* El selector reintenta y muestra el error. */ });

      // Ir al selector para visualizar los pacientes vinculados.
      router.replace('/(auth)/select-patient');
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'No fue posible vincular al paciente.'
      );
    } finally {
      linkingRef.current = false;
      setLinking(false);
    }
  }
  function inspect(value: string) { try { const token = value.includes('token=') ? decodeURIComponent(value.split('token=')[1].split('&')[0]) : value.trim(); const invitation = demo.invitation(token); setPreview(invitation); demo.remember(invitation.token); setError(''); } catch (e) { setPreview(undefined); setError((e as Error).message); } }
  return <FlowPage title="Invitación de cuidado" subtitle="Abrir una invitación no da acceso a los datos del paciente.">
    {sessionMode === 'backend' && (user?.role === 'caregiver' || (user?.role === 'doctor' && user.doctorStatus === 'VERIFIED')) ? (
      <>
        <Field
          label="Código de vinculación"
          value={code}
          onChangeText={setCode}
          autoCapitalize="characters"
        />

        <Action
          secondary
          disabled={linking}
          label={realScannerOpen ? 'Cerrar cámara' : 'Escanear QR real'}
          onPress={() => {
            if (realScannerOpen) setRealScannerOpen(false);
            else void openRealScanner();
          }}
        />
        {realScannerOpen && (
          <View style={{ height: 300, overflow: 'hidden', borderRadius: 12 }}>
            <CameraView
              style={{ flex: 1 }}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={({ data }) => {
                if (scanHandled.current || linkingRef.current) return;
                scanHandled.current = true;
                const scannedCode = extractCode(data);
                setCode(scannedCode);
                setRealScannerOpen(false);
                setError('');
                if (user?.role === 'doctor') void linkRealPatient(scannedCode);
              }}
            />
          </View>
        )}
        {!!error && <Copy>{error}</Copy>}

        <Action
          disabled={linking}
          label={linking ? 'Vinculando...' : 'Vincular paciente'}
          onPress={() => { if (!linking) void linkRealPatient(); }}
        />

        <Action
          secondary
          disabled={linking}
          label="Volver a mis pacientes"
          onPress={() => router.replace('/(auth)/select-patient')}
        />
      </>
    ) : (
      <>
    <Field label="Código o enlace de invitación" value={code} onChangeText={(v) => { setCode(v); setPreview(undefined); }} autoCapitalize="none" />
    <Action label="Revisar invitación" onPress={() => inspect(code)} />
    <Action secondary label="Escanear QR (simulación)" onPress={() => { setScanTime(Date.now()); setScanner(!scanner); }} />
    {scanner && <Card><Copy>Simula la lectura del QR mostrado por el paciente. Elige una invitación generada en esta sesión.</Copy>{invitations.filter((i) => i.expires > scanTime).map((i) => <Action key={i.token} secondary label={`Leer QR de ${profiles.find((p) => p.id === i.patientId)?.name}`} onPress={() => { setCode(i.token); inspect(i.token); setScanner(false); }} />)}{!invitations.some((i) => i.expires > scanTime) && <Copy>No hay invitaciones vigentes. Pide al paciente que genere una.</Copy>}</Card>}
    {!!error && <Copy>{error}</Copy>}
    {preview && <Card><Copy>{profiles.find((p) => p.id === preview.patientId)?.name} te invita a acompañarle.</Copy><Copy>Vence: {new Date(preview.expires).toLocaleString('es-CL')}</Copy>{!user ? <><Action label="Iniciar sesión para continuar" onPress={() => router.push('/(auth)/login')} /><Action secondary label="Crear cuenta de cuidador" onPress={() => router.push('/(auth)/register')} /><Action secondary label="Simular que no tengo la app" onPress={() => setInstall(true)} />{install && <><Copy>En producción, este enlace te orientará a instalar Domicilia. Aquí simulamos la instalación y conservamos la invitación.</Copy><Action label="Simular instalación y retomar invitación" onPress={() => { setInstall(false); router.push('/(auth)/register'); }} /></>}</> : user.role === 'caregiver' ? <Action label="Solicitar vínculo" onPress={() => { try { demo.request(preview.token); router.replace('/(auth)/select-patient'); } catch (e) { setError((e as Error).message); } }} /> : <Copy>Estás usando una cuenta de paciente. Cierra sesión para continuar como cuidador.</Copy>}</Card>}
    <Action secondary label={user ? 'Volver a mi cuenta' : 'Volver al acceso'} onPress={() => router.replace(user ? selectedPatient ? '/(tabs)' : '/(auth)/select-patient' : '/(auth)/login')} />
        </>
)}
  </FlowPage>;
}
