import { normalizeApiError } from '@/src/core/domain/errors';
import type { RegisterRequest } from '../../domain/account-requests';
export function professionalRegistration(input: {fullName:string;email:string;password:string;rut:string;profession:string}): RegisterRequest {
 const clean = input.rut.replace(/[.\s-]/g,'').toUpperCase();
 if (!/^\d{7,8}[0-9K]$/.test(clean)) throw new Error('RUT chileno inválido');
 const body=clean.slice(0,-1); let sum=0, factor=2;
 for(let i=body.length-1;i>=0;i--){sum+=Number(body[i])*factor; factor=factor===7?2:factor+1;}
 const n=11-sum%11; if(clean.slice(-1)!==(n===11?'0':n===10?'K':String(n))) throw new Error('RUT chileno inválido');
 const fullName=input.fullName.trim(), email=input.email.trim().toLowerCase(), profession=input.profession.trim();
 if(fullName.length<2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || input.password.length<8 || profession.length<2 || profession.length>150) throw new Error('Revisa nombre, correo, contraseña (mínimo 8 caracteres) y profesión (2–150 caracteres).');
 return {role:'DOCTOR',fullName,email,password:input.password,rut:body+'-'+clean.slice(-1),profession};
}
export function professionalError(cause:unknown):string {
 const e=normalizeApiError(cause); const messages:Record<string,string>={DUPLICATE_EMAIL:'Este correo ya está registrado',DUPLICATE_RUT:'Este RUT ya está registrado en el sistema',INVALID_RUT:'RUT chileno inválido',DOCTOR_NOT_VERIFIED:'Su cuenta profesional está pendiente de verificación',TOO_MANY_ATTEMPTS:'Demasiados intentos. Espera 5 minutos'};
 return messages[e.code] ?? (cause instanceof Error ? cause.message : e.message);
}
