/* Datos de la pestaña «Mis subastas»: subastas a las que se va a pujar, comentarios firmados y archivos.
 *
 * Tablas y reglas en supabase/migrations/20261222090000_mis_subastas.sql. El autor y la fecha de cada comentario y archivo
 * los pone la base de datos según quién ha entrado; aquí no se envían.
 * En modo local (sin supabaseUrl) todo se guarda en el navegador y los archivos, solo hasta recargar la página.
 */
(function () {
  var A = window.SEMA_ALMACEN, BUCKET = 'mis-subastas';

  function rutaNueva(id, nombre) {
    var m = /\.([a-z0-9]{1,8})$/i.exec(nombre);
    return id + '/' + crypto.randomUUID() + (m ? '.' + m[1].toLowerCase() : '');
  }

  function supa(sb) {
    var avisos = [], canal = null;
    async function pedir(q, que) {
      var r = await q;
      if (r.error) { var e = new Error(que + ': ' + (r.error.message || r.error)); e.codigo = r.error.code; throw e; }
      return r.data;
    }
    function uid() { return window.SEMA_SESION && window.SEMA_SESION.id; }
    function conNombre(x) { return Object.assign({}, x, { nombre_autor: x.perfiles ? x.perfiles.nombre : '—' }); }
    function comprobar(filas, que) { if (!filas || !filas.length) throw new Error(que + ': no tienes permiso o ya no existe'); }
    return {
      yo: async function () {
        var p = await pedir(sb.from('perfiles').select('nombre').eq('user_id', uid()).maybeSingle(), 'No se ha podido leer tu nombre');
        return { id: uid(), nombre: p ? p.nombre : null };
      },
      ponerNombre: async function (nombre) {
        try {
          var r = await pedir(sb.from('perfiles').update({ nombre: nombre }).eq('user_id', uid()).select('user_id'), 'No se ha podido guardar tu nombre');
          if (!r.length) await pedir(sb.from('perfiles').insert({ nombre: nombre }), 'No se ha podido guardar tu nombre');
        } catch (e) { throw e.codigo === '23505' ? new Error('Ya hay otra persona que firma como «' + nombre + '»: pon también tu apellido') : e; }
      },
      lista: function () { return pedir(sb.from('mis_subastas_lista').select('*').order('id'), 'No se han podido leer tus subastas'); },
      ponerEstado: async function (s, estado) {
        var r = await pedir(sb.from('mis_subastas').update({ estado: estado }).eq('id', s.id).select('id'), 'No se ha podido guardar');
        if (!r.length) await pedir(sb.from('mis_subastas').insert({ id: s.id, sub: s.sub, lote: s.lote, estado: estado }), 'No se ha podido añadir');
      },
      /* Devuelve la versión nueva o null si otra persona ha guardado antes (no se pisa lo suyo) */
      guardarDatos: async function (id, datos, version) {
        var r = await pedir(sb.from('mis_subastas').update({ datos: datos, version: version + 1 }).eq('id', id).eq('version', version).select('version'), 'No se ha podido guardar');
        return r.length ? r[0].version : null;
      },
      comentarios: async function (id) {
        return (await pedir(sb.from('ms_comentarios').select('*,perfiles(nombre)').eq('subasta_id', id).order('creado', { ascending: false }), 'No se han podido leer los comentarios')).map(conNombre);
      },
      comentar: function (id, texto) { return pedir(sb.from('ms_comentarios').insert({ subasta_id: id, texto: texto }), 'No se ha podido guardar el comentario'); },
      cambiarComentario: async function (cid, cambios) { comprobar(await pedir(sb.from('ms_comentarios').update(cambios).eq('id', cid).select('id'), 'No se ha podido guardar'), 'No se ha podido guardar'); },
      borrarComentario: async function (cid) { comprobar(await pedir(sb.from('ms_comentarios').delete().eq('id', cid).select('id'), 'No se ha podido borrar'), 'No se ha podido borrar'); },
      archivos: async function (id) {
        return (await pedir(sb.from('ms_archivos').select('*,perfiles(nombre)').eq('subasta_id', id).order('creado', { ascending: false }), 'No se han podido leer los archivos')).map(conNombre);
      },
      subirArchivo: async function (id, f) {
        var ruta = rutaNueva(id, f.name);
        await pedir(sb.storage.from(BUCKET).upload(ruta, f, { contentType: f.type || 'application/octet-stream' }), 'No se ha podido subir ' + f.name);
        try { await pedir(sb.from('ms_archivos').insert({ subasta_id: id, nombre: f.name.slice(-255), ruta: ruta, tam: f.size }), 'No se ha podido registrar ' + f.name); }
        catch (e) { await sb.storage.from(BUCKET).remove([ruta]); throw e; }
      },
      bajarArchivo: function (a) { return pedir(sb.storage.from(BUCKET).download(a.ruta), 'No se ha podido abrir ' + a.nombre); },
      renombrarArchivo: async function (aid, nombre) { comprobar(await pedir(sb.from('ms_archivos').update({ nombre: nombre }).eq('id', aid).select('id'), 'No se ha podido cambiar el nombre'), 'No se ha podido cambiar el nombre'); },
      borrarArchivo: async function (a) {
        comprobar(await pedir(sb.from('ms_archivos').delete().eq('id', a.id).select('id'), 'No se ha podido borrar'), 'No se ha podido borrar');
        await pedir(sb.storage.from(BUCKET).remove([a.ruta]), 'Se ha quitado de la lista, pero no se ha podido borrar el archivo');
      },
      alCambiar: function (fn) {
        avisos.push(fn);
        if (canal) return;
        canal = sb.channel('mis-subastas-cambios');
        ['mis_subastas', 'ms_comentarios', 'ms_archivos'].forEach(function (t) {
          canal.on('postgres_changes', { event: '*', schema: 'public', table: t }, function () { avisos.forEach(function (f) { f(t); }); });
        });
        canal.subscribe();
      }
    };
  }

  function local() {
    var CLAVE = 'sema-web-equipo', blobs = new Map(), YO = window.SEMA_SESION_LOCAL || 'local';
    function leer() { return Object.assign({ perfiles: {}, subastas: {}, comentarios: [], archivos: [] }, JSON.parse(localStorage.getItem(CLAVE) || '{}')); }
    function cambiar(fn) { var d = leer(), r = fn(d); localStorage.setItem(CLAVE, JSON.stringify(d)); return r; }
    function de(que, id) {
      var d = leer();
      return d[que].filter(function (x) { return x.subasta_id === id; })
        .map(function (x) { return Object.assign({}, x, { nombre_autor: d.perfiles[x.autor] || '—' }); })
        .sort(function (a, b) { return a.creado < b.creado ? 1 : -1; });
    }
    function nuevo(id, o) { return Object.assign({ id: crypto.randomUUID(), subasta_id: id, autor: YO, creado: new Date().toISOString() }, o); }
    return {
      yo: async function () { return { id: YO, nombre: leer().perfiles[YO] || null }; },
      ponerNombre: async function (n) { cambiar(function (d) { d.perfiles[YO] = n; }); },
      lista: async function () {
        var d = leer();
        return Object.values(d.subastas).map(function (s) {
          var n = function (q) { return d[q].filter(function (x) { return x.subasta_id === s.id; }).length; };
          return Object.assign({}, s, { n_comentarios: n('comentarios'), n_archivos: n('archivos') });
        });
      },
      ponerEstado: async function (s, estado) {
        cambiar(function (d) { d.subastas[s.id] = Object.assign({ id: s.id, sub: s.sub, lote: s.lote, datos: {}, version: 0 }, d.subastas[s.id], { estado: estado }); });
      },
      guardarDatos: async function (id, datos, version) {
        return cambiar(function (d) {
          var s = d.subastas[id];
          if (!s || s.version !== version) return null;
          s.datos = datos; s.version++;
          return s.version;
        });
      },
      comentarios: async function (id) { return de('comentarios', id); },
      comentar: async function (id, texto) { cambiar(function (d) { d.comentarios.push(nuevo(id, { texto: texto, fijado: false, editado: null })); }); },
      cambiarComentario: async function (cid, c) {
        cambiar(function (d) { var x = d.comentarios.find(function (y) { return y.id === cid; }); if ('texto' in c) x.editado = new Date().toISOString(); Object.assign(x, c); });
      },
      borrarComentario: async function (cid) { cambiar(function (d) { d.comentarios = d.comentarios.filter(function (x) { return x.id !== cid; }); }); },
      archivos: async function (id) { return de('archivos', id); },
      subirArchivo: async function (id, f) {
        var ruta = rutaNueva(id, f.name); blobs.set(ruta, f);
        cambiar(function (d) { d.archivos.push(nuevo(id, { nombre: f.name, ruta: ruta, tam: f.size })); });
      },
      bajarArchivo: async function (a) { if (!blobs.has(a.ruta)) throw new Error('En modo local los archivos se pierden al recargar la página'); return blobs.get(a.ruta); },
      renombrarArchivo: async function (aid, nombre) { cambiar(function (d) { d.archivos.find(function (x) { return x.id === aid; }).nombre = nombre; }); },
      borrarArchivo: async function (a) { blobs.delete(a.ruta); cambiar(function (d) { d.archivos = d.archivos.filter(function (x) { return x.id !== a.id; }); }); },
      alCambiar: function () {}
    };
  }

  window.SEMA_EQUIPO = A.cliente ? supa(A.cliente) : local();
  /* «SUB-…_lote_bien» (clave de un inmueble en el panel) → «SUB-…_lote» */
  window.SEMA_EQUIPO.idDe = function (clave) { return String(clave || '').split('_').slice(0, 2).join('_'); };
})();
