# Notificaciones de la app

## Son notificaciones internas, no push

Las notificaciones que muestra la app (`app/notificaciones.tsx` y
`app/notificacion/[id].tsx`) son **internas**: el servicio `notificaciones` del
backend las guarda y la app las **consulta** mediante polling mientras está activa, al abrir la pantalla,
deslizar para actualizar o volver a ella.

**Todavía no existe envío push.** Desde el Grupo 9 la app prepara Expo Notifications y permite consultar o solicitar el permiso del dispositivo desde Notificaciones. También permite comprobar explícitamente la obtención de un token Expo, sin persistirlo ni registrarlo. No hay entrega remota, FCM ni APNs configurados. Las notificaciones internas siguen funcionando de forma independiente.

Ver [preparación de push](push-notificaciones.md) para instalación, compilación y límites.

## Endpoints

| Método | Ruta | Uso |
|---|---|---|
| GET | `/api/v1/notifications?page=&size=&status=` | Lista paginada del usuario autenticado. `status`: `pending`, `sent` o `read`. Respuesta `{ total, page, size, items }`, de la más reciente a la más antigua. |
| POST | `/api/v1/notifications/{notificationId}/read` | Marca como leída. Responde **204** sin cuerpo, también si ya estaba leída. 404 `NOTIFICATION_NOT_FOUND` si no existe o no es del usuario. |

No hay `GET` de una notificación individual: el detalle usa los datos ya
recibidos en la lista (caché en memoria de `src/modules/notifications/application/use-cases/notifications.ts`). Si la
app se abre directamente en el detalle, primero se carga la primera página.

## Comportamiento en la app

- **Del usuario, no del paciente:** al cambiar de usuario (cerrar sesión, entrar
  con otra cuenta) se descartan la lista y la caché. Cambiar de paciente no las
  afecta.
- **Sin datos simulados en producción:** si el servidor falla se muestra el
  error (sesión expirada, sin permiso, no encontrada o error de red, este último
  con «Reintentar»). Los ejemplos existen únicamente en las fixtures de pruebas.
- **Paginación sin duplicados:** se descartan ids repetidos; si se marca como
  leída una notificación mientras está activo el filtro interno de estado
  `pending` o `sent`, la siguiente página se pide desde una posición anterior para no
  saltarse ninguna.
- **Filtros visibles:** «No leídas» reúne los estados `pending` y `sent`; «Leídas» utiliza `read`.
- **Leída:** se marca mediante la acción «Marcar como leída»; abrir el detalle por sí solo no modifica el estado. Tras el 204
  se actualizan la lista y el detalle sin recargar; al volver a consultar, el
  backend la devuelve como leída.

## TI4-90: alternativa de polling y contador global

- `notification-polling.ts` (aplicación) usa el repositorio configurado, un reloj y el ciclo de vida inyectados. La raíz monta una sola suscripción mediante `use-notification-polling.ts` (presentación).
- Al autenticar, volver a primer plano o terminar un marcado, se recalcula el total no leído. Cada ciclo programado se ejecuta 30 segundos después del anterior. En web se consulta solo con la pestaña visible.
- Se consultan los totales de las páginas de tamaño 1 para `pending` y `sent`. No se usa `status=unread` ni se cuenta la cantidad de elementos cargados. Como el servidor no dispone de un contador atómico, los totales pueden variar entre las dos consultas; se reconcilian en el siguiente ciclo. Un fallo deja el contador desconocido, no cero.
- El listado ya vinculado se actualiza cuando cambian los totales o el primer identificador de alguno de los dos filtros, y al volver a primer plano. El refresco vuelve a la primera página; cambios que no alteren esas señales requieren actualización manual o un nuevo cambio detectado. La paginación y el marcado en curso no son interrumpidos por el polling.
- El contador se comparte en las campanas, bandeja y entrada médica. Las notificaciones son de la cuenta, no del paciente activo. No hay persistencia de los avisos ni consultas de polling sin sesión o en segundo plano. Se descartan respuestas tardías y se elimina la caché al cambiar de sesión o ante errores de autorización. Un HTTP ya iniciado puede finalizar, pero no publica datos ni continúa el ciclo al perder su ámbito.
- El flujo explícito de permisos y comprobación del token Expo se conserva. No hay endpoint de dispositivos ni servicio de envío en la versión de Integra II revisada. Se deja sin configurar el puerto de dispositivos, sin almacenar tokens push, sin registrar ni desregistrar instalaciones y sin declarar éxito. Para completarlo se necesita acordar registro/desregistro autenticados, rotación, revocación al cerrar sesión, entrega Expo/FCM/APNs y pruebas nativas.
- TI4-91 se encargará del banner y la navegación relacionada. El polling no entrega notificaciones con la app cerrada ni sustituye un sistema de emergencia.
