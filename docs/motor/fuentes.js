/* De dónde lee la web cada tabla del panel.
 *
 * Copia de los «datasets» del artefacto SeMá Deal Finder, traducidos a esta web:
 *  - tipo «drive»: en el artefacto era una búsqueda en la carpeta del panel en Google Drive. Aquí la misma búsqueda se
 *    hace sobre el índice de archivos publicados (indice.json) y el contenido se lee del almacenamiento de la web.
 *    Así los «loaders» de la página funcionan sin cambios.
 *  - tipo «archivo»: un archivo JSON fijo (contornos, calles).
 *  - tipo «store»: filas guardadas por el titular (marcas y archivadas).
 *  - tipo «resultados»: cómo acabó cada lote del panel, de las tablas de Supabase (vista_historico).
 *  - tipo «equipo»: pestaña «Mis subastas» (equipo.js); porSubasta: solo las filas de la subasta abierta.
 */
window.SEMA_FUENTES = {
  defaults: {
    prov: '', sp_bien: '', sp_cal_rev: '', sp_grupo: '', sp_h_barrio: '', sp_h_base: '', sp_h_eje: '', sp_h_grupo: '',
    sp_h_por: '', sp_h_tipo: '', sp_inm: '', sp_mun: '', sp_orden: '', sp_q: '', sp_sel: '', sp_vista: ''
  },
  reglas: {
    sp_sel: /^(|SUB-[A-Z0-9]{2,8}-[0-9]{4}-[A-Z0-9]+)$/,
    sp_inm: /^(|SUB-[A-Z0-9]{2,8}-[0-9]{4}-[A-Z0-9]+_[A-Za-z0-9-]+_[0-9]+)$/
  },
  datasets: {
    sp_subastas: { tipo: 'drive', query: "title = 'sema-panel-sp_subastas.b64.txt'" },
    sp_lotes: { tipo: 'drive', query: "title = 'sema-panel-sp_lotes.b64.txt'" },
    sp_bienes: { tipo: 'drive', query: "title = 'sema-panel-sp_bienes.b64.txt'" },
    sp_campos: { tipo: 'drive', query: "title = 'sema-panel-sp_campos.b64.txt'" },
    sp_documentos: { tipo: 'drive', query: "title = 'sema-panel-sp_documentos.b64.txt'" },
    sp_pendientes: { tipo: 'drive', query: "title = 'sema-panel-sp_pendientes.b64.txt'" },
    sp_capturas: { tipo: 'drive', query: "title = 'sema-panel-sp_capturas.b64.txt'" },
    sp_cierres: { tipo: 'drive', query: "title = 'sema-panel-sp_cierres.b64.txt'" },
    sp_resultados: { tipo: 'resultados' },
    limites: { tipo: 'drive', query: "title = 'sema-panel-limites.b64.txt'" },
    limites_21: { tipo: 'drive', query: "title = 'sema-panel-limites-21.b64.txt'" },
    sp_mapa: { tipo: 'drive', query: "title contains 'sema-mapa-{{sp_sel}}_' and not title contains 'sema-mapa-sat'", max: 40 },
    sp_sat: {
      tipo: 'drive',
      query: "(title = 'sema-mapa-sat-{{sp_inm}}_2400.b64.txt' or title = 'sema-mapa-sat-{{sp_inm}}_800.b64.txt' or title = 'sema-mapa-sat-{{sp_inm}}_260.b64.txt')",
      max: 12
    },
    sp_gh: { tipo: 'drive', query: "title = 'resultados.txt'", max: 5 },
    sp_gh_det: { tipo: 'drive', query: "title = '{{sp_sel}}.txt'" },

    barrios: { tipo: 'archivo', archivo: 'geo-barrios.json' },
    limites_08: { tipo: 'archivo', archivo: 'geo-limites-08.json' },
    limites_28: { tipo: 'archivo', archivo: 'geo-limites-28.json' },
    limites_ccaa: { tipo: 'archivo', archivo: 'geo-comunidades-autonomas.json' },
    calles: { tipo: 'archivo', archivo: 'geo-calles-41.json', opcional: true },
    calles_red: { tipo: 'archivo', archivo: 'geo-calles_red-41.json', opcional: true },
    calles_08: { tipo: 'archivo', archivo: 'geo-calles-08.json', opcional: true },
    calles_red_08: { tipo: 'archivo', archivo: 'geo-calles_red-08.json', opcional: true },
    calles_21: { tipo: 'archivo', archivo: 'geo-calles-21.json', opcional: true },
    calles_red_21: { tipo: 'archivo', archivo: 'geo-calles_red-21.json', opcional: true },
    calles_28: { tipo: 'archivo', archivo: 'geo-calles-28.json', opcional: true },
    calles_red_28: { tipo: 'archivo', archivo: 'geo-calles_red-28.json', opcional: true },

    /* sp_marcas es un cálculo de pagina.html: estas marcas, con las «En revisión» ya terminadas como «archivada» */
    sp_marcas_guardadas: { tipo: 'store', path: 'data/users/me/sema/marcas' },
    sp_archivo: { tipo: 'store', path: 'data/users/me/sema/archivo' },
    sp_boe: { tipo: 'store', path: 'data/users/me/sema/boe' },

    ms_subastas: { tipo: 'equipo', leer: 'lista' },
    ms_yo: { tipo: 'equipo', leer: 'yo' },
    ms_comentarios: { tipo: 'equipo', leer: 'comentarios', porSubasta: true },
    ms_archivos: { tipo: 'equipo', leer: 'archivos', porSubasta: true }
  }
};
