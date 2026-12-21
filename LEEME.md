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
- `docs/motor/fuentes.js` dice de dónde sale cada tabla y `docs/motor/almacen.js` lee de Supabase (o de `docs/datos-local/`
  en modo local).
- `tools/preparar_datos.py` junta en una carpeta lo que lee la web; `tools/subir_supabase.py` lo sube.
- `geo/`: contornos de municipios (IGN, vía es-atlas 0.6.0, con `tools/geo_limites.py`), barrios (OpenStreetMap),
  comunidades autónomas y calles de Sevilla.

Si cambia la página del artefacto, hay que copiar aquí sus archivos (`pagina.html` es su `index.html`).

## Probarla en el ordenador

Con `docs/config.js` sin `supabaseUrl` funciona en modo local, sin login, con los datos de `docs/datos-local/`:

```
python tools/preparar_datos.py --panel <repo sema-subastas-boe>/datos/panel --geo geo --salida docs/datos-local --cierres <BOE HISTORICO>/datos/panel/sema-panel-sp_cierres.b64.txt
python -m http.server 8765 --directory docs
```

## Puesta en marcha

1. **Supabase**: crear un proyecto gratuito. En «SQL Editor», ejecutar `supabase/esquema.sql`.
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

La tabla de cierres (`sp_cierres`) sale de la app de cierres del PC, no del flujo de GitHub: la web conserva la última
que se subió. Para actualizarla, volver a preparar y subir los datos desde el PC (pasos de «Probarla» y 6).

Supabase pausa los proyectos gratuitos que pasan una semana sin actividad; la subida diaria debería evitarlo.
