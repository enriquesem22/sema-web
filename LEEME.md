# SeMá Deal Finder · web propia

El panel «SeMá Deal Finder» como web independiente de Claude, para que lo vean personas sin cuenta de Claude.

- Se entra con **email y contraseña** (Supabase Auth). No hay registro: solo entran los usuarios que crea el titular.
- Los datos (tablas, mapas y contornos) están en un **almacenamiento privado** de Supabase. Sin sesión no se lee nada,
  aunque se conozca la dirección de la web.
- Las **marcas** «En revisión» y «Descartado», y las subastas archivadas del Histórico, las ven todos los usuarios.
  Solo los usuarios de la tabla `editores` pueden ponerlas o quitarlas. Lo impide el propio Supabase, no solo la página.
- Los **gastos** de cada subasta los ve y los apunta cualquier usuario; los cambia quien los apuntó o los `editores`.
- Las **pizarras** (planes de acción) son la excepción: cada una la ven solo el titular y las personas que él añade.
- La descarga con la sesión del BOE se hace en el PC del titular; la web la lanza, sigue cómo va y enseña lo que baja.

## Cómo está hecha

Desde el 26-12-2026 hay dos páginas con los mismos datos y las mismas cuentas:

- `docs/index.html` y `docs/app/`: la web, con el rediseño de diciembre de 2026.
- `docs/anterior.html`: la de antes, copia del panel de Claude. Sigue funcionando y se abre desde el menú de la cuenta.
  Sus archivos son `docs/pagina.html`, los `docs/*.js|*.css` y `docs/motor/`.

**Para volver a la de antes**: copiar `docs/anterior.html` encima de `docs/index.html` y subirlo. Las marcas, las pujas y los
comentarios se guardan igual en las dos, así que no se pierde nada.

### La web nueva (`docs/app/`)

Sin compilar y sin dependencias que instalar: HTML, CSS y JavaScript tal cual, con D3 y supabase-js en `docs/vendor/`.
Al cambiar un archivo hay que subir el número de su `?v=` en `docs/index.html`, porque GitHub Pages los guarda unos minutos.

| Archivo de `app/js/` | Qué hace |
| --- | --- |
| `nucleo.js` | Textos, números, fechas en hora de Madrid, iconos y memoria del navegador (solo comodidades) |
| `direcciones.js` | Direcciones y municipios del portal, escritos de forma legible |
| `historia.js` | Subastas terminadas, lote a lote. Una que sigue en el portal no cuenta hasta leer cómo acabó |
| `datos.js` | Todo lo que se lee y se guarda en Supabase, y los avisos entre dispositivos |
| `ventanas.js` | Ventanas emergentes, formularios, avisos con «Deshacer», menús y direcciones (`#pagina`) |
| `mapa.js`, `visor.js` | Mapa propio (D3), también el que acompaña a las listas, y visor de fotos, satélite del IGN y PDF |
| `piezas.js`, `ficha.js` | Tarjetas, filas, clasificar y la ficha de cada subasta |
| `plan.js`, `pizarra.js` | La Pizarra: sus datos y cuentas, y la página |
| `gastos.js` | Los Gastos: datos, cuentas, la página y la lista que sale en la ficha y en cada puja |
| `hoy.js`, `subastas.js`, `revision.js`, `mis.js`, `calendario.js`, `historico.js` | Una por página (`revision.js` lleva también Descartadas) |
| `boe.js` | Ventana «Descargar del BOE» |
| `app.js` | Entrada con contraseña, menú, buscador, cuenta y arranque |

Qué sale en cada lista (`S.listas`, en `datos.js`; prueba: `node supabase/pruebas/prueba_listas.js`):

- **Subastas**: solo las que quedan por clasificar. Ni en revisión (basta con un lote), ni con puja en Mis pujas, ni descartadas, ni
  cerradas. Es la misma cuenta que el número del menú, la de Hoy y la de «Clasificar una a una».
- **Sin cerrar** (`S.viva`): en plazo o en «Próxima apertura», que son las ya anunciadas a las que el portal aún no ha puesto fechas.
- Subastas, En revisión y Mis pujas tienen el botón **Mapa**: al lado de la lista desde 1.100 px de ancho (cada página recuerda si se
  quitó) y en una ventana en pantallas más estrechas. En revisión y Mis pujas llevan al mapa solo lo que no ha cerrado.

- Estilos en `app/css/`: `base.css` (colores y piezas), `paginas.css` y `web.css` (entrada, visor y lo propio de la web).
- Colores de SEMA GROUP: azul `#14213D` y dorado `#A8854F` (claro, `#D3B684`). El dorado marca siempre lo que se sigue.
- Letra: Raleway (licencia OFL, en `app/fuentes/`), con las cifras a la misma altura; por eso lleva otro nombre, «Sema Sans».
- Las fotos aéreas son las guardadas en el almacenamiento; donde no hay, se piden en directo al IGN y al Catastro. El
  anuncio oficial se lee en directo del BOE al abrirlo.
- Enlaces directos: `#ficha-SUB-…` abre una subasta y `#mis-SUB-…--0`, una puja. Los de la web anterior
  (`#sp_vista=…&sp_sel=…`) siguen valiendo.

### Lo que comparten

- `docs/motor/almacen.js` (sesión, marcas y archivos) y `docs/motor/equipo.js` (pujas, comentarios y archivos del equipo) leen
  y guardan en Supabase, o en `docs/datos-local/` y el navegador en modo local.
- `docs/satelite-directo.js`: vista satélite en directo del Instituto Geográfico Nacional, con las parcelas del Catastro.
- `tools/preparar_datos.py` junta en una carpeta lo que lee la web; `tools/subir_supabase.py` lo sube.
- `geo/`: contornos de municipios (IGN, vía es-atlas 0.6.0, con `tools/geo_limites.py`), barrios (OpenStreetMap),
  comunidades autónomas y calles de Sevilla, Madrid, Barcelona y Huelva (OpenStreetMap). Las calles se generan con
  `tools/calles_osm.py` a partir de los extractos de Geofabrik; si falta el archivo de una provincia, su mapa sale sin
  calles y sin avisar. Son dos archivos por provincia que se suman: `calles_red-*` (autovía a terciaria) y `calles-*` (el resto,
  solo de cerca).

En la web anterior, `docs/motor/dash.js` hace lo que hacía el tipo «Dashboard» de Claude (`dash.data`, `dash.draw`…) y
`docs/motor/fuentes.js` dice de dónde sale cada tabla.

## Probarla en el ordenador

Con `docs/config.js` sin `supabaseUrl` funciona en modo local, sin login, con los datos de `docs/datos-local/`:

```
python tools/preparar_datos.py --panel <repo sema-subastas-boe>/datos/panel --geo geo --salida docs/datos-local --cierres <BOE HISTORICO>/datos/panel/sema-panel-sp_cierres.b64.txt
python -m http.server 8765 --directory docs
```

## Puesta en marcha

1. **Supabase**: crear un proyecto gratuito. En «SQL Editor», ejecutar `supabase/esquema.sql` y después
   `supabase/migrations/20261222090000_mis_subastas.sql`, `20261227145455_nombres_desde_supabase.sql`,
   `20261227172304_pizarra.sql`, `20261228211320_gastos.sql` y `20261230081232_nombre_de_archivos.sql`.
2. En «Authentication → Sign In / Providers», desactivar «Allow new users to sign up».
3. En «Authentication → Users → Add user», crear los usuarios con su email y contraseña («Auto Confirm User»).
   Salen solos en la ventana «Equipo» de la web, con la primera parte de su correo. El nombre se les pone en «Table Editor →
   perfiles», columna `nombre`, y la web lo enseña al abrir «Equipo». Al borrar un usuario desaparece también de la web, salvo que
   haya firmado comentarios o archivos o haya pagado o apuntado algún gasto. Lo hacen los disparadores de `20261227145455_nombres_desde_supabase.sql`.
4. Dar permiso para marcar al titular, en el «SQL Editor»:
   `insert into public.editores (user_id) select id from auth.users where email = 'TU_EMAIL';`
5. Copiar en `docs/config.js` la «Project URL» y la clave pública («anon» o «publishable»), en «Project Settings → API».
6. Subir los datos por primera vez (desde el PC, con la clave secreta solo en la variable de entorno):
   `python tools/subir_supabase.py docs/datos-local`
7. Publicar en GitHub Pages: repositorio `sema-web`, «Settings → Pages», rama `main`, carpeta `/docs`.
8. Actualización diaria: añadir `integracion/paso7-portal.yml` al flujo «Portal de Subastas» del repositorio
   `sema-subastas-boe` y crear allí los secretos `SUPABASE_URL` y `SUPABASE_SERVICE_KEY`.

## Mis pujas

Subastas a las que se va a pujar (`docs/app/js/mis.js`; en la web anterior, pestaña «Mis subastas», `docs/mis-subastas.js|css`).
Cada una es un lote y tiene estado, números, tablas libres, comentarios y archivos. Una nueva no se guarda hasta que se
escribe algo en ella o se pulsa «Guardar en Mis pujas».

- Los datos están en las tablas `mis_subastas`, `ms_comentarios`, `ms_archivos` y `perfiles` y en el almacenamiento privado
  `mis-subastas` (`supabase/migrations/20261222090000_mis_subastas.sql`; en un proyecto nuevo se ejecuta después de
  `esquema.sql`). La migración va antes que la web: sin ella la pestaña da error.
- Comentar y subir archivos: cualquier usuario con sesión, firmado con su nombre de la tabla `perfiles` (lo pone el titular en
  Supabase o cada uno desde el menú de la cuenta). El autor lo pone la base de datos: nadie puede firmar como otro. Añadir subastas, cambiar su estado, la proforma y las tablas: `editores`.
- Cambiar el nombre de un archivo subido (en sus tres puntos o en el aviso al subirlo): quien lo subió o `editores`, los mismos que
  pueden borrarlo. La terminación (.pdf, .jpg…) no se toca: por ella sabe la web cómo abrirlo. Prueba de los permisos, en un
  Postgres local: `supabase/pruebas/prueba_archivos.sql`.
- Puja máxima recomendada: la más alta con la que se cumplen los objetivos puestos en la proforma (rentabilidad si se vende,
  rentabilidad neta anual si se alquila; con los dos, manda el más exigente), menos el margen de seguridad. Sale solo de las
  cifras escritas: no hay valores por defecto, y avisa de los conceptos sin rellenar.
- ITP: se escribe el tipo que se aplica, en %. El importe sale de la puja prevista, y la puja máxima ya descuenta el suyo. Uno que se
  guardó en euros pasa, al pulsar su «€», al % que representa sobre la puja; en % ya no se puede volver a euros. No se compara con el
  valor de referencia del Catastro: si es mayor que la puja, el impuesto se paga sobre él y sale más alto que aquí.
- Última puja registrada: «Puja más alta» de la descarga con la sesión del BOE, con su fecha. La ficha pública no trae el
  importe; solo se usa si no hay descarga, o si es más reciente y la descarga no tenía importe. No es en tiempo real.
- Panel de arriba: subastas a punto de pujar o pujando; dejan de contar 24 h después del cierre (la prórroga máxima).
- Una subasta no se borra desde la web: se archiva, con todo lo que tiene.

## Gastos

Lo que se va pagando de cada subasta y quién lo ha pagado (`docs/app/js/gastos.js`; tabla `gastos`, en
`supabase/migrations/20261228211320_gastos.sql`). Se apunta en la pestaña «Gastos» de la ficha o de la puja, o en la página
«Gastos», que los reúne todos con el total de cada persona.

- Cada gasto es de toda la subasta, de un lote o de un inmueble. Si la subasta solo tiene uno, no se pregunta. En la puja de un lote
  salen los suyos y los de toda la subasta.
- Quién lo ha pagado: una cuenta de la web o el nombre de alguien sin cuenta. Siempre uno de los dos.
- Verlos y apuntarlos: cualquier usuario con sesión. Cambiarlos o borrarlos: quien los apuntó o `editores`. Quién lo apuntó y cuándo lo
  pone la base de datos.
- Son pagos ya hechos: van aparte y no cambian los números de la puja ni la puja máxima.
- Este repositorio es público: los gastos están solo en Supabase y no deben copiarse aquí, ni en pruebas.
- Pruebas: `node supabase/pruebas/prueba_gastos.js` (cuentas) y `supabase/pruebas/prueba_gastos.sql` (permisos, en un Postgres local).

## Pizarra

Planes de acción dibujados por fases (`docs/app/js/pizarra.js`; las cuentas, en `plan.js`). Cada paso tiene quién lo hace, para
cuándo, cómo va (por hacer, en marcha, esperando o hecho) y una nota.

- **Fases.** Cada una empieza cuando acaban las que se le digan; dos que esperan a la misma van en paralelo. Una fase acaba
  cuando están hechos todos sus pasos.
- **Ahora toca**: el primer paso sin hacer de cada fase abierta, lo que ya esté empezado y las bajadas de precio que han llegado.
  Sale arriba de la pizarra y en Hoy: quien edita lo ve todo; los demás, lo suyo.
- **Parado**: un paso que ya toca y al que se le ha pasado la fecha, o que lleva 7 días sin moverse (`S.DIAS_PARADO`). Cuenta
  como movimiento cambiar cómo va, la nota, la persona o la fecha; ordenar la lista, no. Lo apunta la base de datos.
- **Plan de precios** de una fase: precio de entrada, fecha de salida, cada cuántos días se cambia, cuánto baja (en % sobre el
  precio anterior o en euros) y precio mínimo. De ahí sale el calendario; no hay valores por defecto. Cuando llega una bajada la
  avisa hasta que se pulsa «Ya está cambiado». Al cambiar las cifras, el calendario vuelve a empezar.
- **Quién puede qué** (`supabase/migrations/20261227172304_pizarra.sql`): crear y cambiar, `editores`; ver, ellos y las personas
  añadidas con «Quién la ve»; marcar cómo va un paso y escribir su nota, también quien lo tiene asignado. Al dar un paso a alguien
  que no la veía, pasa a verla, y la página lo avisa antes.
- Una pizarra no se borra desde la web: se archiva. Fases y pasos sí se borran, sin vuelta atrás.
- Este repositorio es público: lo que se escribe en las pizarras está solo en Supabase y no debe copiarse aquí, ni en pruebas.
- Pruebas: `node supabase/pruebas/prueba_pizarra.js` (cuentas) y `supabase/pruebas/prueba_pizarra.sql` (permisos, en un Postgres local).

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
- Botón «Descargar del BOE» de En revisión (`docs/app/js/boe.js`; en la anterior, `docs/motor/boe-web.js`): llama a la función de Supabase
  `supabase/functions/lanzar-descarga`, que comprueba que quien pulsa es editor y lanza ese flujo con las subastas
  «En revisión» de la web. La web sigue su progreso. Necesita el PC encendido con la sesión de Windows abierta (el runner
  arranca al iniciarla) y, si la sesión del BOE ha caducado, identificarse en Edge en el PC.
  Puesta en marcha: crear en GitHub un token «fine-grained» solo para `sema-subastas-boe` con permiso «Actions: Read and
  write»; guardarlo en Supabase como secreto `GITHUB_TOKEN_SEMA` («Edge Functions → Secrets»); y desplegar la función
  con «Verify JWT» desactivado (la sesión la comprueba la propia función).
- Los PDF los dibuja PDF.js 5.6.205 (Mozilla, Apache-2.0), en `docs/vendor/pdfjs/`.

La tabla de cierres (`sp_cierres`) sale de la app de cierres del PC, no del flujo de GitHub: la web conserva la última
que se subió. Para actualizarla, volver a preparar y subir los datos desde el PC (pasos de «Probarla» y 6).

Las tablas nuevas (`subastas`, `lotes`, `bienes`, `lecturas`, `cierres`, `archivos` y sus vistas) las llena cada día el
flujo de `sema-subastas-boe` con `tools/cargar_tablas.py`; antes, `tools/leer_cierres.py` vuelve a leer en el Portal, sin
sesión, cómo acabaron las subastas que ya han cerrado. El Histórico toma de ellas el resultado y el precio de los lotes del
panel (`sp_resultados`, de `vista_historico`); las subastas que nunca estuvieron en el panel siguen saliendo de `sp_cierres`.
Prueba: `node supabase/pruebas/prueba_historico.js`.

La descarga diaria de las 09:17 no lee las marcas de la web, sino la última lista guardada en Google Drive desde el panel de
Claude. El botón de la web sí usa las marcas de la web.

Supabase pausa los proyectos gratuitos que pasan una semana sin actividad; la subida diaria debería evitarlo.
