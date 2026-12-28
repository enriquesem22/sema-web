# SeMá Deal Finder · Conector para ChatGPT (borrador 0.1.0)

Objetivo: permitir que usuarios de ChatGPT con cuentas independientes conecten la cuenta de SeMá que ya utilizan, mediante OAuth 2.1 / PKCE. No es un conector instalado o publicado aún. SeMá conserva las cuentas y permisos (RLS); el conector contiene herramientas de solo lectura y no debe exponer claves secretas.

## Contenido

- `supabase/functions/sema-chatgpt/index.ts` y `core.mjs`: endpoint MCP HTTP stateless; metadatos RFC 9728 y autorización por cliente y audiencia, identidad verificada por Supabase Auth y consultas GET bajo RLS del usuario. Hay seis herramientas: búsqueda, detalle de la subasta, proformas, comentarios, tareas propias e histórico.
- `docs/oauth/`: pantalla de acceso y consentimiento de SeMá. Se publica sin afectar a la página principal. Usa el SDK existente para entrar y los endpoints OAuth de Supabase para el consentimiento (contrastados con supabase-js v2.121.0). La configuración pública del cliente está vacía por defecto: la página deniega la conexión.
- `01-aislar-oauth.sql` y `02-hook-audiencia.sql`: propuestas, NO aplicadas; deben parametrizarse y validarse antes de activar OAuth. La primera separa la autorización de los JWT OAuth y las sesiones normales; la segunda añade audiencia específica solo al cliente registrado.
- `supabase/functions/lanzar-descarga/index.ts`: propuesta de defensa adicional de la función existente. Rechaza tokens OAuth antes de usar sus permisos privilegiados. No desplegar sin revisar y probar que sigue funcionando con la sesión web normal.
- `tests/sema-chatgpt.test.mjs`: pruebas sin datos privados (`node --test tests/sema-chatgpt.test.mjs`, desde la raíz).
- `ficha-publicacion.md`: datos confirmados y borrador de casos de revisión.

## Puertas de seguridad y puesta en marcha

1. Crear entorno de prueba aislado con los mismos esquemas y datos **ficticios**, no copiar datos familiares. Revisar la configuración actual del proyecto: registros deshabilitados, proveedores, Site URL, hooks existentes, credenciales y permisos de escritura. Nunca abrir registro público. No cambiar el Site URL de producción sin validar los demás flujos de autenticación.
2. En Supabase Auth, activar OAuth Server **primero en pruebas**. Configurar ruta de consentimiento `/oauth/` bajo la URL base existente de SeMá; verificar URL resultante exacta. Registrar un cliente estático solo para ChatGPT, con redirect URI exacto de la pantalla de gestión MCP de OpenAI (puede ser específico por callback). No habilitar DCR abierto a terceros. Mantener el secreto, si se precisa, exclusivamente en la gestión segura de OpenAI; el ID y callback no son secretos. Configurar esos dos valores en `docs/oauth/oauth-config.js`.
3. Configurar el ID en las propuestas SQL y aplicar protección RLS, incluyendo Storage. Confirmar que todas las vistas son `security_invoker` y que no hay RPC/Edge Functions de privilegios elevados accesibles con OAuth. Aplicar y verificar la defensa de `lanzar-descarga`; solo entonces aprobar el cliente. Ante la incorporación de nuevas tablas, funciones o buckets, repetir la auditoría. Verificar que la audiencia personalizada es compatible con `/auth/v1/user`, el Data API y la renovación de sesión; si no, detener y rediseñar (no relajar silenciosamente la verificación de audiencia).
4. Desplegar la función nueva con `verify_jwt=false` para que la ruta de metadatos sea visible; el propio código deniega todas las llamadas de consulta sin JWT verificado, audiencia válida y `SEMA_MCP_OAUTH_CLIENT_ID` correcto. **No usar una service role en este endpoint.** Configurar este ID como variable de entorno de la función.
5. En la instalación de desarrollo, probar MCP discovery, initialize, tools/list, llamadas y expiración/renovación. Replicar en entorno aislado las reglas: sesión normal de editor = acceso original; misma identidad con token OAuth = lectura sin escrituras; usuario no asignado = no puede ver pasos/pizarras ajenos; usuario revocado o cliente/audiencia equivocados = 401/403. Verificar que las acciones en otros endpoints tampoco se pueden ejecutar con OAuth. Probar una segunda identidad diferente y el caso de cancelar consentimiento. Se necesita acceso interactivo; no confundir estas pruebas con las pruebas unitarias.
6. Preparar ficha pública, identidad verificada, URLs de sitio/ayuda/privacidad/términos publicadas y verificadas, vídeo real de demostración, cuenta de revisión sin datos privados y pruebas en el portal de OpenAI. Presentar un ZIP portátil solo cuando la URL MCP real y sus metadatos sean funcionales. No publicar ninguna credencial en GitHub ni en el ZIP.
7. Solo tras la revisión y aprobación de OpenAI, instalar desde el directorio en una cuenta Plus independiente y probar el flujo de conexión. Disponibilidad sujeta a plan/región y aprobación. No publicar ni abrir la web privada al público.

## Endpoint previsto

`https://dcunqnyzqcabboajgdil.supabase.co/functions/v1/sema-chatgpt` (proyecto existente; acceso bloqueado hasta la configuración OAuth). No se considera conexión lista hasta verificar el flujo de autenticación completo.

## Límites deliberados

La versión inicial no edita estados, no añade comentarios, no cambia tareas, no ejecuta el BOE ni efectúa pujas. Solo enumera documentación asociada, no abre archivos privados ni envía contraseñas a ChatGPT. Las pujas son últimas lecturas fechadas, no valores en tiempo real; los importes de proformas son los guardados por el equipo, nunca estimados automáticamente por el conector. No se da acceso a un usuario que no tenga perfil de SeMá.

Fuentes técnicas: https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication · https://supabase.com/docs/guides/auth/oauth-server/token-security · https://developers.openai.com/plugins/build/auth
