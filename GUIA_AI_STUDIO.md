# Gestión Agrícola Pro + Fichajes — guía de puesta en marcha en Google AI Studio

## Qué cambia
- Todo se guarda en Firestore **a través del servidor**. El navegador ya no lee ni escribe en Firestore.
- El servidor no responde "OK" hasta que Firestore ha confirmado. Si la nube no responde, avisa (503) y no pierde nada en silencio.
- 3 roles: administrador, operario (fichaje + parte sencillo) y operario de maquinaria (fichaje + parte completo de siempre).
- Sesión firmada (no se puede falsificar) y permisos comprobados en el servidor en cada petición.
- Contraseñas con scrypt; las antiguas se convierten solas la primera vez que el usuario entra.
- Fichaje con hora del servidor (Europe/Madrid), sin entradas ni salidas seguidas.
- Correcciones de partes, historial de auditoría y alta masiva de usuarios por Excel.

## Pasos (en este orden)
1. **Copia de seguridad.** En la app actual: Seguridad y Backups → descargar JSON. Descargue también el ZIP del proyecto desde AI Studio.
2. **Subir los archivos nuevos.** En AI Studio abra la pestaña **Code** (o sincronice con GitHub) y copie/sustituya:
   - Carpeta nueva `server-lib/` (completa).
   - `server.ts`, `package.json`, `firestore.rules`, `firestore.rules.cerradas`.
   - `src/App.tsx`, `src/main.tsx`, `src/types.ts`, `src/lib/firebase.ts`.
   - `src/components/`: LoginForm, Navbar, UsersManagement, MasterDataManagement, PartesSupervisionView, BackupsAndSecurityView, FichajeView, FichajesAdminView, DashboardView, ShareWorkersModal y los nuevos SolicitudesView, AuditoriaView, BulkUsersImport, ParteSencilloForm.
3. **Clave de sesión.** En AI Studio → Settings/Secrets añada `SESSION_SECRET` con un texto largo y aleatorio (40+ caracteres). Sin ella la app funciona pero las sesiones se invalidan en cada reinicio.
4. **Reglas de Firestore.** Firebase Console → Firestore → Reglas → pegue el contenido de `firestore.rules` y publique (modo compatible).
5. **Arrancar y esperar el primer inicio.** La primera vez el servidor carga los datos de Firestore y los guarda de nuevo con la estructura nueva. Entre con el administrador; las contraseñas en texto plano pasan a hash al entrar cada usuario.
6. **(Recomendado) Cerrar Firestore.** Firebase Console → Configuración del proyecto → Cuentas de servicio → Generar nueva clave privada. Pegue el JSON completo en un secreto `FIREBASE_SERVICE_ACCOUNT`, reinicie y compruebe en el log que dice modo "admin". Solo entonces publique `firestore.rules.cerradas`.
7. **Pruebas** con tres perfiles (admin, operario, operario de maquinaria): las 10 pruebas de aceptación de abajo.

## Alta masiva de usuarios
Operarios y Accesos → **Alta masiva (Excel)** → descargar plantilla → rellenar Nombre, Usuario, Contraseña, Rol (`operario` u `operario maquinaria`) → subir → revisar → Crear. Las filas con error se listan con su motivo; las correctas se crean igualmente.

## Pruebas de aceptación
1. Operario ficha entrada: queda con hora del servidor. Una segunda entrada seguida se rechaza.
2. Ficha salida; otra salida seguida se rechaza.
3. Operario crea parte (fecha, labor, observaciones); queda bloqueado (sin editar ni borrar).
4. Operario de maquinaria usa el formulario completo de siempre.
5. Un operario no ve datos de otro (partes, fichajes, solicitudes).
6. Operario pide una corrección; el admin la acepta/rechaza con respuesta.
7. El admin edita un parte y un fichaje: exige motivo y queda en Auditoría con antes/después.
8. Labor desactivada: desaparece del desplegable, los partes antiguos la conservan.
9. Cambiar usuario/contraseña o asignar una finca a otro cliente: tras cerrar y reabrir sigue igual; la finca conserva los clientes anteriores.
10. Con un token de operario, llamar a `/api/users` o `/api/auditoria` devuelve 403.

## Avisos honestos
- No he podido ejecutar la app completa aquí (sin red ni dependencias): el servidor y las 20 pruebas de la lógica pasan, y el código compila sin errores reales, pero la primera prueba real será en AI Studio. Si algo falla, envíeme el mensaje de error del log.
- Sin conexión no se puede fichar: el servidor tiene que validar la hora.
- El acceso con Google solo vale para el administrador y se verifica en el servidor.
- Los datos de FichaPro (264 trabajadores, PIN 1234) no se migran solos; cárguelos con el Excel de alta masiva si quiere esos usuarios.
- En modo compatible (sin cuenta de servicio) Firestore sigue abierto a quien conozca la clave pública del proyecto: use el paso 6.
