# SeMá Deal Finder · web propia

El panel «SeMá Deal Finder» como web independiente de Claude, para que lo vean personas sin cuenta de Claude.

- Se entra con **email y contraseña** (Supabase Auth). No hay registro: solo entran los usuarios que crea el titular.
- Los datos (tablas, mapas y contornos) están en un **almacenamiento privado** de Supabase. Sin sesión no se lee nada,
  aunque se conozca la dirección de la web.
- Las **marcas** «En revisión» y «Descartado», y las subastas archivadas del Histórico, las ven todos los usuarios.
  Solo los usuarios de la tabla `editores` pueden ponerlas o quitarlas. Lo impide el propio Supabase, no solo la página.
- Lo que no está en la web: la descarga con la sesión del BOE y el envío de la lista de revisión a Google Drive, que
  dependen del PC y de los conectores de Claude.

## Cómo está hecha

- `docs/pagina.html` y `docs/*.js|*.css` son la página del artefacto tal cual.
- `docs/motor/dash.js` hace lo que hacía el tipo «Dashboard» de Claude (`dash.data`, `dash.draw`, `dash.calc`, filtros…).
- `docs/satelite-directo.js` carga la vista satélite de cada inmueble en directo del Instituto Geográfico Nacional. Si no
  responde, la ficha enseña las imágenes guardadas en el almacenamiento. El botón «Catastro» dibuja encima las
  parcelas (WMS del Catastro) y resalta en azul la del inmueble.
- `docs/motor/fuentes.js` dice de dónde sale cada tabla y `docs/motor/almacen.js` lee de Supabase (o de `docs/datos-local/`
  en modo local).
- `tools/preparar_datos.py` junta en una carpeta lo que lee la web; `tools/subir_supabase.py` lo sube.
- `geo/`: contornos de municipios (IGN, vía es-atlas 0.6.0, con `tools/geo_limites.py`), barrios (OpenStreetMap),
  comunidades autónomas y calles de Sevilla, Madrid, Barcelona y Huelva (OpenStreetMap). Las calles se generan con
  `tools/calles_osm.py` a partir de los extractos de Geofabrik; si falta el archivo de una provincia, su mapa sale sin
  calles y sin avisar.

Si cambia la página del artefacto, hay que copiar aquí sus archivos (`pagina.html` es su `index.html`).

## Probarla en el ordenador

Con `docs/config.js` sin `supabaseUrl` funciona en modo local, sin login, con los datos de `docs/datos-local/`:

```
python tools/preparar_datos.py --panel <repo sema-subastas-boe>/datos/panel --geo geo --salida docs/datos-local --cierres <BOE HISTORICO>/datos/panel/sema-panel-sp_cierres.b64.txt
python -m http.server 8765 --directory docs
```

## Puesta en marcha

1. **Supabase**: crear un proyecto gratuito. En «SQL Editor», ejecutar `supabase/esquema.sql` y después
   `supabase/migrations/20261222090000_mis_subastas.sql`.
2. En «Authentication → Sign In / Providers», desactivar «Allow new users to sign up».
3. En «Authentication → Users → Add user», crear los usuarios con su email y contraseña («Auto Confirm User»).
4. Dar permiso para marcar al titular, en el «SQL Editor»:
   `insert into public.editores (user_id) select id from auth.users where email = 'TU_EMAIL';`
5. Copiar en `docs/config.js` la «Project URL» y la clave pública («anon» o «publishable»), en «Project Settings → API».
6. Subir los datos por primera vez (desde el PC, con la clave secreta solo en la variable de entorno):
   `python tools/subir_supabase.py docs/datos-local`
7. Publicar en GitHub Pages: repositorio `sema-web`, «Settings → Pages», rama `main`, carpeta `/docs`.
8. Actualización diaria: añadir `integracion/paso7-portal.yml` al flujo «Portal de Subastas» del repositorio
   `sema-subastas-boe` y crear allí los secretos `SUPABASE_URL` y `SUPABASE_SERVICE_KEY`.

## Archivadas

Una subasta «En revisión» pasa sola a la pestaña «Archivadas» cuando termina: ha pasado su fecha de conclusión y no sale en
la última búsqueda de «Celebrándose». La fecha sola no basta: las pujas de última hora la prorrogan y una subasta suspendida
y reanudada conserva en la ficha la antigua. Si se reanuda, vuelve sola a «En revisión».

- No se guarda nada: en Supabase la marca sigue siendo `revision` y `sp_marcas` (cálculo de `pagina.html`) la enseña como
  `archivada`. Las guardadas son `sp_marcas_guardadas`. La vista `vista_en_revision` de Supabase sigue contando las dos.
- La función `lanzar-descarga` aplica la misma regla (`SP.terminada`): el botón del BOE no descarga las archivadas. Si se
  cambia, hay que volver a desplegarla.
- No es lo mismo que «Archivar» en el Histórico, que saca una subasta de sus cifras. Estas siguen contando.
- Prueba: `node supabase/pruebas/prueba_archivadas.js`. Al copiar de nuevo la página del artefacto hay que volver a aplicar
  estos cambios de `pagina.html` (buscar `archivada`).

## Mis subastas

Pestaña para las subastas a las que se va a pujar (`docs/mis-subastas.js|css`, datos en `docs/motor/equipo.js`). Cada una es
un lote y tiene estado, proforma, tablas libres, comentarios y archivos; debajo sale la ficha completa del panel.

- Los datos están en las tablas `mis_subastas`, `ms_comentarios`, `ms_archivos` y `perfiles` y en el almacenamiento privado
  `mis-subastas` (`supabase/migrations/20261222090000_mis_subastas.sql`; en un proyecto nuevo se ejecuta después de
  `esquema.sql`). La migración va antes que la web: sin ella la pestaña da error.
- Comentar y subir archivos: cualquier usuario con sesión, firmado con el nombre que elige la primera vez. El autor lo pone
  la base de datos: nadie puede firmar como otro. Añadir subastas, cambiar su estado, la proforma y las tablas: `editores`.
- Puja máxima recomendada: la más alta con la que se cumplen los objetivos puestos en la proforma (rentabilidad si se vende,
  rentabilidad neta anual si se alquila; con los dos, manda el más exigente), menos el margen de seguridad. Sale solo de las
  cifras escritas: no hay valores por defecto, y avisa de los conceptos sin rellenar.
- Última puja registrada: «Puja más alta» de la descarga con la sesión del BOE, con su fecha. La ficha pública no trae el
  importe; solo se usa si no hay descarga, o si es más reciente y la descarga no tenía importe. No es en tiempo real.
- Panel de arriba: subastas a punto de pujar o pujando; dejan de contar 24 h después del cierre (la prórroga máxima).
- Una subasta no se borra desde la web: se archiva, con todo lo que tiene.
- Al copiar de nuevo `pagina.html` del artefacto hay que volver a poner la hoja `mis-subastas.css`, el script
  `mis-subastas.js` (el último) y la línea «Web propia» de `SP.pintarMiSubasta`.

## Descargas con la sesión del BOE

La descarga se hace en el PC (ayudante SeMá BOE y tarea diaria de Claude), pero la web muestra su resultado:
`tools/subir_boe.py` sube a Supabase el último registro de cada subasta (tabla `docs`, `data/users/titular/sema/boe/<SUB>`)
y sus PDF y fotos (almacenamiento `panel`, `boe/<SUB>/<archivo>`). Cada archivo del registro lleva su ruta en `web_path` y
el visor de la página la lee con la sesión de quien ha entrado. Las ven todos los usuarios de la web, como las marcas.

- Una vez, guardar la clave secreta en el Administrador de credenciales de Windows: `python tools/subir_boe.py --guardar-clave`.
- La tarea «semaboe-descarga-con-sesion» lo ejecuta después de cada descarga (paso 5b). A mano: `python tools/subir_boe.py`
  (`--probar` dice qué subiría; `--local docs/datos-local` copia los archivos para probar en modo local).
- El flujo «SeMá BOE» de `sema-subastas-boe` (runner del PC) también lo ejecuta al terminar cada descarga, la diaria de
  las 09:17 y las lanzadas a mano.
- Botón «Descargar con mi sesión del BOE» de la web (`docs/motor/boe-web.js`): llama a la función de Supabase
  `supabase/functions/lanzar-descarga`, que comprueba que quien pulsa es editor y lanza ese flujo con las subastas
  «En revisión» de la web. La web sigue su progreso. Necesita el PC encendido con la sesión de Windows abierta (el runner
  arranca al iniciarla) y, si la sesión del BOE ha caducado, identificarse en Edge en el PC.
  Puesta en marcha: crear en GitHub un token «fine-grained» solo para `sema-subastas-boe` con permiso «Actions: Read and
  write»; guardarlo en Supabase como secreto `GITHUB_TOKEN_SEMA` («Edge Functions → Secrets»); y desplegar la función
  con «Verify JWT» desactivado (la sesión la comprueba la propia función).
- Las vistas previas de los PDF las dibuja PDF.js 5.6.205 (Mozilla, Apache-2.0), en `docs/vendor/pdfjs/`. En la página
  del artefacto eran archivos `/_blob/…` del panel de Claude, que no existen en GitHub Pages: al copiar de nuevo la página
  del artefacto hay que volver a aplicar los cambios marcados «Web propia» y «PDF.js 5.6.205» de `pagina.html`.

La tabla de cierres (`sp_cierres`) sale de la app de cierres del PC, no del flujo de GitHub: la web conserva la última
que se subió. Para actualizarla, volver a preparar y subir los datos desde el PC (pasos de «Probarla» y 6).

Las tablas nuevas (`subastas`, `lotes`, `bienes`, `lecturas`, `cierres`, `archivos` y sus vistas) las llena cada día el
flujo de `sema-subastas-boe` con `tools/cargar_tablas.py`; antes, `tools/leer_cierres.py` vuelve a leer en el Portal, sin
sesión, cómo acabaron las subastas que ya han cerrado. El Histórico toma de ellas el resultado y el precio de los lotes del
panel (`sp_resultados`, de `vista_historico`); las subastas que nunca estuvieron en el panel siguen saliendo de `sp_cierres`.
Prueba: `node supabase/pruebas/prueba_historico.js`. Al copiar de nuevo la página del artefacto hay que volver a aplicar
los cambios de `sp_resultados` en `historico.js`, `historico-mapa.js` y `pagina.html`.

La descarga diaria de las 09:17 no lee las marcas de la web, sino la última lista guardada en Google Drive desde el panel de
Claude. El botón de la web sí usa las marcas de la web.

Supabase pausa los proyectos gratuitos que pasan una semana sin actividad; la subida diaria debería evitarlo.
