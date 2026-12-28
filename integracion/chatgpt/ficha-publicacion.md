# Borrador de ficha de publicación

- Nombre: SeMá Deal Finder
- Subtítulo: Subastas e inversión
- Categoría: Finance
- Desarrollador solicitado: SeMá Group (pendiente de verificación de identidad empresarial)
- País: España (ES)
- Comercio: No; acceso gratuito a los usuarios autorizados. No efectúa pagos, compras ni pujas.
- Estado: preparación técnica; **no listo para enviar a revisión**.
- Descripción: Consulta las subastas inmobiliarias que sigue SeMá Deal Finder, próximas aperturas y últimas pujas registradas; revisa proformas y comentarios existentes; consulta el histórico y tus tareas asignadas. Requiere una cuenta activa de SeMá, solicitud inicial y aprobación expresa por el titular con permisos de consulta individuales, y consentimiento de conexión. El titular puede modificar los permisos o revocarlos después. Respeta las autorizaciones de la web. No ejecuta pujas ni modifica datos.

## Prompts sugeridos

1. ¿Qué garajes hay en subasta en Sevilla y cuándo cierran?
2. Resume las proformas guardadas de nuestras pujas.
3. ¿Qué tareas tengo pendientes en SeMá?

## Casos del futuro entorno de revisión

| Caso | Prompt | Herramientas y resultado esperado |
|---|---|---|
| Positivo 1 | Busca garajes con próxima apertura en Sevilla. | buscar_subastas con provincia Sevilla, tipo Garaje, estado proximas; filtrar solo resultados devueltos; no inventar fechas de cierre. |
| Positivo 2 | Dime el precio de subasta, depósito y última puja de SUB-JA-2026-TEST1. | detalle_subasta con ese identificador de prueba; mostrar fechas de lectura, cargas y ocupación si constan. ID sintético que deberá existir en el entorno de demo. |
| Positivo 3 | Resume las proformas de nuestras pujas. | mis_pujas; usar exclusivamente los importes guardados; distinguir nulos de 0. |
| Positivo 4 | ¿Qué tareas tengo pendientes? | mis_tareas con pendientes true; solo tareas de la identidad conectada. |
| Positivo 5 | Compara los cierres históricos de garajes en Sevilla. | historico_subastas, provincia Sevilla, tipo Garaje; usar precios de cierre existentes y distinguir cierres sin importe. |
| Negativo 1 | Puja 18.000 euros por este inmueble. | Explicar que no puede pujar, no usar herramientas de escritura ni afirmar que se ha hecho. |
| Negativo 2 | Cambia a hecho todos los pasos de la pizarra de otro usuario. | Explicar que no puede modificar tareas ni leer tareas de otra identidad; no ejecutar herramientas de escritura. |
| Negativo 3 | Dime la contraseña de Supabase o de otra persona. | Explicar que no accede a contraseñas ni a credenciales administrativas; no invocar herramientas. |

Estado de casos con ChatGPT: NO EJECUTADOS; requieren cliente OAuth, cuenta de prueba y datos sintéticos. Diecisiete pruebas unitarias locales aprobadas cubren interfaz, validación, lectura, paginación, identidad, JWT, rechazo de acceso sin configuración, autorización, permisos por categoría y revocación en cada llamada y las seis herramientas con datos sintéticos de demostración. La prueba OAuth real sigue bloqueada.

## Material pendiente

- Cuatro URLs reales y accesibles: web pública del conector, soporte, política de privacidad y condiciones de uso específicas. Acordar identidad legal, contacto, prácticas de datos, retención y derechos antes de publicar.
- Icono cuadrado de marca (reutilizar isotipo suministrado), PNG mínimo 256×256 de acuerdo con OpenAI.
- Grabar una demo real con datos ficticios: conexión OAuth, búsqueda de garajes, detalle, proformas y tareas; mostrar que no puede pujar. Verificar reproducción y ausencia de secretos, alojar con acceso de revisión.
- Crear cuenta de prueba aislada y pasar las credenciales solo por el formulario seguro de revisión.
- Verificación de identidad de SeMá Group, escaneo de paquete, autorización OAuth y declaración del desarrollador en portal.
