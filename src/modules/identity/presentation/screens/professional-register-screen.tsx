import { useState, useRef } from 'react';
import { useRouter } from 'expo-router';
import { Action, Copy, Field, FlowPage } from '@/src/shared/presentation/components/flow-ui';
import { authService } from '@/src/modules/identity/application/use-cases/auth-service';
import { professionalRegistration, professionalError } from '@/src/modules/identity/application/use-cases/professional-registration';
export default function ProfessionalRegister() {
 const router = useRouter();
 const [fullName, setName] = useState(''), [email, setEmail] = useState(''), [password, setPassword] = useState(''), [rut, setRut] = useState(''), [profession, setProfession] = useState('');
 const [busy, setBusy] = useState(false), [error, setError] = useState(''), [done, setDone] = useState(false);
 const lock = useRef(false);
 async function submit() { if(lock.current || done) return; lock.current=true; setBusy(true); setError(''); try { await authService.register(professionalRegistration({fullName,email,password,rut,profession})); setPassword(''); setDone(true); } catch(e) { setError(professionalError(e)); } finally { lock.current=false; setBusy(false); } }
 return <FlowPage title="Registro profesional">{done ? <Copy>Cuenta creada. Inicia sesión para consultar tu estado de verificación.</Copy> : <><Field label="Nombre completo" value={fullName} onChangeText={setName}/><Field label="Correo" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address"/><Field label="Contraseña" value={password} onChangeText={setPassword} secureTextEntry/><Field label="RUT" value={rut} onChangeText={setRut}/><Field label="Profesión" value={profession} onChangeText={setProfession}/><Copy>{error}</Copy><Action disabled={busy} label={busy?'Registrando…':'Crear cuenta'} onPress={()=>void submit()}/></>}<Action secondary label="Volver al inicio de sesión" onPress={()=>router.replace('/(auth)/login')}/></FlowPage>;
}
