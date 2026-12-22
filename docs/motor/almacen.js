/* Dónde están los datos y quién ha entrado.
 *
 * Dos modos, según docs/config.js:
 *  - «local» (sin supabaseUrl): para probar en el ordenador. Lee los archivos de docs/datos-local/ y guarda las marcas en
 *    el navegador. Entra directamente como titular.
 *  - «supabase»: la web publicada. Entrar con email y contraseña (Supabase Auth); los datos se leen del almacenamiento
 *    privado «panel» y las marcas de la tabla «docs». Solo quien está en la tabla «editores» puede guardar marcas: lo
 *    comprueba el propio Supabase (reglas RLS de supabase/esquema.sql), no solo esta página.
 */
(function () {
  var cfg = window.SEMA_CONFIG || {};
  var TITULAR = 'titular';            /* las marcas se guardan siempre a nombre del titular, para que todos las vean */
  var BUCKET = cfg.bucket || 'panel';

  function local() {
    var CLAVE = 'sema-web-docs';
    function leerDocs() { try { return JSON.parse(localStorage.getItem(CLAVE) || '{}'); } catch (e) { return {}; } }
    function guardarDocs(d) { localStorage.setItem(CLAVE, JSON.stringify(d)); }
    return {
      modo: 'local',
      titular: TITULAR,
      sesion: async function () { return { email: 'modo local', editor: true }; },
      entrar: async function () { return { email: 'modo local', editor: true }; },
      salir: async function () {},
      leerTexto: async function (nombre) {
        var r = await fetch('datos-local/' + encodeURIComponent(nombre), { cache: 'no-cache' });
        if (!r.ok) { var e = new Error('No está el archivo ' + nombre); e.noEsta = r.status === 404; throw e; }
        return r.text();
      },
      /* Archivos con subcarpetas (las descargas del BOE: boe/<SUB>/<archivo>), como Blob */
      leerBinario: async function (ruta) {
        var r = await fetch('datos-local/' + String(ruta).split('/').map(encodeURIComponent).join('/'), { cache: 'no-cache' });
        if (!r.ok) throw new Error('No está el archivo ' + ruta);
        return r.blob();
      },
      listarDocs: async function (prefijo) {
        var d = leerDocs();
        return Object.keys(d).filter(function (p) { return p.indexOf(prefijo) === 0; }).map(function (p) { return { path: p, data: d[p] }; });
      },
      ponerDoc: async function (path, data) { var d = leerDocs(); d[path] = data; guardarDocs(d); },
      borrarDoc: async function (path) { var d = leerDocs(); delete d[path]; guardarDocs(d); },
      leerResultados: async function () { return []; },     /* las tablas de subastas solo están en Supabase */
      alCambiarDocs: function () {}     /* en modo local no hay otros usuarios */
    };
  }

  function supa() {
    var sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true } });
    var editor = null;
    async function esEditor(uid) {
      if (editor !== null) return editor;
      var r = await sb.from('editores').select('user_id').eq('user_id', uid).maybeSingle();
      editor = !r.error && !!r.data;
      return editor;
    }
    async function info(user) { return user ? { id: user.id, email: user.email, editor: await esEditor(user.id) } : null; }
    function fallo(r, que) { if (r.error) throw new Error(que + ': ' + (r.error.message || r.error)); return r.data; }

    /* Realtime: cuando alguien pone o quita una marca, Supabase avisa a las demás pantallas abiertas.
     * Solo con sesión: el aviso respeta las mismas reglas RLS que la lectura de «docs». */
    var avisos = [], canal = null;
    function abrirCanal() {
      if (canal || !avisos.length) return;
      canal = sb.channel('docs-cambios')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'docs' }, function (p) {
          var path = (p.new && p.new.path) || (p.old && p.old.path);
          if (!path) return;
          avisos.forEach(function (fn) { try { fn(path); } catch (e) { console.error('[realtime]', e); } });
        })
        .subscribe();
    }
    function cerrarCanal() { if (canal) { sb.removeChannel(canal); canal = null; } }
    /* setTimeout: Supabase recomienda no llamar a su cliente dentro de este aviso, para no bloquear la sesión. */
    sb.auth.onAuthStateChange(function (evento, sesion) { setTimeout(function () { if (sesion) abrirCanal(); else cerrarCanal(); }, 0); });

    return {
      modo: 'supabase',
      cliente: sb,     /* lo usa equipo.js («Mis subastas») */
      titular: TITULAR,
      sesion: async function () { var r = await sb.auth.getSession(); return info(r.data && r.data.session ? r.data.session.user : null); },
      entrar: async function (email, clave) {
        editor = null;
        var r = await sb.auth.signInWithPassword({ email: email, password: clave });
        if (r.error) throw new Error(r.error.message);
        return info(r.data.user);
      },
      salir: async function () { editor = null; await sb.auth.signOut(); },
      leerTexto: async function (nombre) {
        var r = await sb.storage.from(BUCKET).download(nombre);
        if (r.error) { var e = new Error('No se ha podido leer ' + nombre + ': ' + (r.error.message || '')); e.noEsta = /not.?found|404/i.test(String(r.error.message || r.error.statusCode || '')); throw e; }
        return r.data.text();
      },
      /* Archivos de las descargas del BOE (boe/<SUB>/<archivo>), que sube tools/subir_boe.py, como Blob */
      leerBinario: async function (ruta) {
        var r = await sb.storage.from(BUCKET).download(ruta);
        if (r.error) throw new Error('No se ha podido leer ' + ruta + ': ' + (r.error.message || r.error.statusCode || ''));
        return r.data;
      },
      /* Funciones de Supabase (supabase/functions): de momento «lanzar-descarga», el botón de descarga del BOE */
      funcion: async function (nombre, cuerpo) {
        var r = await sb.functions.invoke(nombre, { body: cuerpo });
        if (!r.error) return r.data;
        var msg = r.error.message || String(r.error);
        try { var j = await r.error.context.json(); if (j && j.error) msg = j.error; } catch (e) {}
        throw new Error(msg);
      },
      /* Resultado de cada lote terminado del panel (vista_historico). Supabase da como mucho 1000 filas por petición. */
      leerResultados: async function () {
        var filas = [], N = 1000;
        for (;;) {
          var r = await sb.from('vista_historico')
            .select('id,sub,lote,resultado,precio_cierre,fecha_conclusion,resultado_fuente,resultado_fecha')
            .eq('en_panel', true).neq('resultado', 'sin_dato').order('id').range(filas.length, filas.length + N - 1);
          var d = fallo(r, 'No se han podido leer los resultados de las subastas');
          filas = filas.concat(d);
          if (d.length < N) return filas;
        }
      },
      listarDocs: async function (prefijo) {
        var r = await sb.from('docs').select('path,data').like('path', prefijo.replace(/[%_\\]/g, '\\$&') + '%').limit(5000);
        return fallo(r, 'No se han podido leer las marcas');
      },
      ponerDoc: async function (path, data) {
        var r = await sb.from('docs').upsert({ path: path, data: data, updated_at: new Date().toISOString() });
        fallo(r, 'No se ha podido guardar');
      },
      borrarDoc: async function (path) { var r = await sb.from('docs').delete().eq('path', path); fallo(r, 'No se ha podido borrar'); },
      alCambiarDocs: function (fn) {
        avisos.push(fn);
        sb.auth.getSession().then(function (r) { if (r.data && r.data.session) abrirCanal(); });
      }
    };
  }

  window.SEMA_ALMACEN = cfg.supabaseUrl ? supa() : local();
})();
