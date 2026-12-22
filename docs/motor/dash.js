/* Motor de la web: hace lo que hacía el tipo «Dashboard» de Claude para el panel SeMá Deal Finder.
 *
 * La página del panel (pagina.html y sus .js) se usa tal cual. Llama a:
 *   dash.data(id)            → {status: 'loading'|'ok'|'error', data, columns, meta, error}
 *   dash.calc(id, {inputs, fn}), dash.loader(id, {fn}), dash.draw(nombre, fn | {mount, update, unmount}),
 *   dash.onData(fn), dash.params(), dash.setParams(obj), dash.refresh(id), dash.colors
 *   claude.use('db' | 'user' | …)
 * y este archivo las implementa sobre SEMA_ALMACEN (almacen.js) y SEMA_FUENTES (fuentes.js).
 */
(function () {
  var F = window.SEMA_FUENTES, A = window.SEMA_ALMACEN;
  var loaders = {}, calcs = {}, draws = {}, onDataFns = [];
  var version = 1, ultimaOnData = 0, pendiente = false, forzados = new Set();
  var cache = new Map();         /* clave dataset|params → resultado */
  var estadoEl = new WeakMap();  /* elemento → {v, made, nombre, ancho} */
  var calcCache = new Map();     /* id → {v, res} */
  var params = leerParamsUrl();
  var raiz = null, solicitudes = 0;

  var LOADING = Object.freeze({ status: 'loading', data: null });

  /* ---------- parámetros ---------- */
  function leerParamsUrl() {
    var p = Object.assign({}, F.defaults);
    try {
      new URLSearchParams(location.hash.replace(/^#/, '')).forEach(function (v, k) { if (k in F.defaults) p[k] = v; });
    } catch (e) {}
    return p;
  }
  function escribirParamsUrl() {
    var u = new URLSearchParams();
    Object.keys(params).forEach(function (k) { if (params[k] !== '' && params[k] != null && params[k] !== F.defaults[k]) u.set(k, String(params[k])); });
    var h = u.toString();
    history.replaceState(null, '', location.pathname + location.search + (h ? '#' + h : ''));
  }

  /* ---------- búsqueda tipo Drive sobre el índice ---------- */
  var indicePromesa = null;
  function indice() {
    if (!indicePromesa) {
      indicePromesa = A.leerTexto('indice.json').then(function (t) {
        var d = JSON.parse(t);
        return (d.archivos || []).map(function (a, i) { return { id: a.nombre, title: a.nombre, modifiedTime: a.modificado || d.generado || null }; });
      });
      indicePromesa.catch(function () { indicePromesa = null; });
    }
    return indicePromesa;
  }
  /* Evalúa las búsquedas de fuentes.js: title =/!=/contains '…', and, or, not y paréntesis. */
  function predicado(q) {
    var toks = [], re = /\s*(\(|\)|and\b|or\b|not\b|title\s*(=|!=|contains)\s*'((?:[^'\\]|\\.)*)')/gy, m, pos = 0;
    while (pos < q.length) {
      re.lastIndex = pos; m = re.exec(q);
      if (!m) { if (/^\s*$/.test(q.slice(pos))) break; throw new Error('Búsqueda no válida: ' + q); }
      toks.push(m[2] ? { op: m[2], v: m[3].replace(/\\(.)/g, '$1') } : m[1]);
      pos = re.lastIndex;
    }
    var i = 0;
    function expr() { var a = term(); while (toks[i] === 'or') { i++; var b = term(), x = a; a = (function (x, b) { return function (t) { return x(t) || b(t); }; })(x, b); } return a; }
    function term() { var a = fact(); while (toks[i] === 'and') { i++; var b = fact(), x = a; a = (function (x, b) { return function (t) { return x(t) && b(t); }; })(x, b); } return a; }
    function fact() {
      var t = toks[i++];
      if (t === 'not') { var f = fact(); return function (s) { return !f(s); }; }
      if (t === '(') { var e = expr(); if (toks[i++] !== ')') throw new Error('Falta un paréntesis'); return e; }
      if (t && t.op === '=') return function (s) { return s === t.v; };
      if (t && t.op === '!=') return function (s) { return s !== t.v; };
      if (t && t.op === 'contains') return function (s) { return s.indexOf(t.v) >= 0; };
      throw new Error('Búsqueda no válida');
    }
    var p = expr();
    if (i !== toks.length) throw new Error('Búsqueda no válida');
    return p;
  }
  function blancos(q) { var s = new Set(), m, re = /\{\{(\w+)\}\}/g; while ((m = re.exec(q))) s.add(m[1]); return Array.from(s); }
  function rellenar(q, p) { return q.replace(/\{\{(\w+)\}\}/g, function (_, k) { return String(p[k] == null ? '' : p[k]); }); }

  function normalizar(r) {
    if (Array.isArray(r)) return { status: 'ok', data: r };
    if (r && typeof r === 'object' && Array.isArray(r.rows)) return { status: 'ok', data: r.rows, columns: r.columns, meta: r.meta, truncated: !!r.truncated };
    if (r && typeof r === 'object' && 'data' in r && Object.keys(r).every(function (k) { return ['data', 'columns', 'meta', 'truncated'].indexOf(k) >= 0; }))
      return { status: 'ok', data: r.data, columns: r.columns, meta: r.meta, truncated: !!r.truncated };
    if (r && typeof r === 'object') { for (var k of ['rows', 'data', 'results']) if (Array.isArray(r[k])) return { status: 'ok', data: r[k] }; }
    return { status: 'ok', data: r };
  }
  function error(e) { var msg = (e && e.message) || String(e); return { status: 'error', data: null, error: { message: msg }, message: msg }; }

  async function cargarDrive(id, def, p) {
    for (var b of blancos(def.query)) {
      var regla = F.reglas[b];
      if (regla && !regla.test(String(p[b] == null ? '' : p[b]))) throw new Error('Valor no permitido para ' + b);
    }
    var q = rellenar(def.query, p), pred = predicado(q);
    var files = (await indice()).filter(function (f) { return pred(f.title); });
    files.sort(function (a, b) { return String(b.modifiedTime || '').localeCompare(String(a.modifiedTime || '')); });
    if (def.max) files = files.slice(0, def.max);
    var answer = { files: files };
    var call = async function (tool, args) {
      if (tool === 'read_file_content' || tool === 'download_file_content') return { fileContent: await A.leerTexto(args.fileId) };
      throw new Error('Llamada no disponible en la web: ' + tool);
    };
    var L = loaders[id];
    if (!L) return normalizar(answer);
    return normalizar(await L.fn({ answer: answer, items: [answer], call: call, args: { query: q }, read: {} }));
  }
  async function cargarArchivo(id, def) {
    var texto;
    try { texto = await A.leerTexto(def.archivo); }
    catch (e) { if (def.opcional) return { status: 'ok', data: { origen: [0, 0], escala: 1e5, tipos: [], nombres: [], vias: [] } }; throw e; }
    var answer = JSON.parse(texto), L = loaders[id];
    return normalizar(L ? await L.fn({ answer: answer, items: [answer], call: null, args: {}, read: {} }) : answer);
  }
  function rutaStore(def) { return def.path.replace('data/users/me/', 'data/users/' + A.titular + '/'); }
  async function cargarStore(def) {
    var base = rutaStore(def) + '/';
    var docs = await A.listarDocs(base);
    var rows = docs.filter(function (d) { return d.path.slice(base.length).indexOf('/') < 0; })
      .map(function (d) { return Object.assign({ id: d.path.slice(base.length) }, d.data); })
      .sort(function (a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; });
    return { status: 'ok', data: rows };
  }

  /* Si las tablas de resultados fallan, el Histórico sigue con lo demás y lo avisa (meta.fallo) */
  async function cargarResultados() {
    try { return { status: 'ok', data: await A.leerResultados() }; }
    catch (e) { console.error('[datos] resultados', e); return { status: 'ok', data: [], meta: { fallo: true } }; }
  }

  function claveDe(id, def) {
    if (def.tipo === 'equipo') return def.porSubasta ? id + '|' + SEMA_EQUIPO.idDe(params.sp_inm) : id;
    if (def.tipo !== 'drive') return id;
    var p = params;
    return id + '|' + blancos(def.query).map(function (b) { return b + '=' + (p[b] == null ? '' : p[b]); }).join('&');
  }
  function cargar(id, def, clave) {
    cache.set(clave, LOADING);
    solicitudes++;
    var p = Object.assign({}, params);
    var prom = def.tipo === 'drive' ? cargarDrive(id, def, p) : def.tipo === 'resultados' ? cargarResultados() : def.tipo === 'archivo' ? cargarArchivo(id, def)
      : def.tipo === 'equipo' ? SEMA_EQUIPO[def.leer](SEMA_EQUIPO.idDe(p.sp_inm)).then(normalizar) : cargarStore(def);
    prom.then(function (r) { cache.set(clave, r); }, function (e) { console.error('[datos] ' + id, e); cache.set(clave, error(e)); })
      .finally(function () { solicitudes--; version++; programar(); });
  }

  /* ---------- API dash ---------- */
  function data(id) {
    if (calcs[id]) return calcular(id);
    var def = F.datasets[id];
    if (!def) return error(new Error('No hay ninguna tabla «' + id + '»'));
    var clave = claveDe(id, def);
    if (!cache.has(clave)) cargar(id, def, clave);
    return cache.get(clave);
  }
  var pilaCalc = [];
  function calcular(id) {
    var c = calcCache.get(id);
    if (c && c.v === version) return c.res;
    if (pilaCalc.indexOf(id) >= 0) return error(new Error('Cálculo circular: ' + id));
    pilaCalc.push(id);
    var res;
    try {
      var def = calcs[id], ins = (def.inputs || []).map(data);
      if (ins.some(function (x) { return x.status === 'error'; })) res = error(new Error((ins.find(function (x) { return x.status === 'error'; }).error || {}).message || 'Falló una tabla de origen'));
      else if (ins.some(function (x) { return x.status !== 'ok'; })) res = LOADING;
      else res = { status: 'ok', data: def.fn.apply(null, ins.map(function (x) { return x.data; })) };
    } catch (e) { console.error('[cálculo] ' + id, e); res = error(e); }
    pilaCalc.pop();
    calcCache.set(id, { v: version, res: res });
    return res;
  }

  function oculto(el) { return !el.isConnected || !!el.closest('[hidden]'); }
  function dibujar(el, nombre) {
    var d = draws[nombre], st = estadoEl.get(el);
    try {
      if (typeof d === 'function') d(el);
      else {
        if (!st || !st.montado) { el.replaceChildren(); st = st || {}; st.made = d.mount ? d.mount(el) : undefined; st.montado = true; }
        if (d.update) d.update(el, st.made);
      }
    } catch (e) {
      console.error('[dibujo] ' + nombre, e);
      if (st && st.montado && typeof d === 'object') { try { d.unmount && d.unmount(el, st.made); } catch (x) {} st.montado = false; }
    }
    st = st || {};
    st.v = version; st.ancho = el.clientWidth;
    estadoEl.set(el, st);
    observarAncho(el);
  }
  var ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(function (ents) {
    var cambio = false;
    ents.forEach(function (en) {
      var st = estadoEl.get(en.target);
      if (st && Math.round(en.contentRect.width) !== Math.round(st.ancho || 0)) { st.v = 0; cambio = true; }
    });
    if (cambio) programar();
  }) : null;
  var observados = new WeakSet();
  function observarAncho(el) { if (ro && !observados.has(el)) { observados.add(el); ro.observe(el); } }

  function pasada() {
    pendiente = false;
    if (!raiz) return;
    if (ultimaOnData !== version) {
      ultimaOnData = version;
      onDataFns.forEach(function (fn) { try { fn(); } catch (e) { console.error('[onData]', e); } });
    }
    var vista = version;
    Object.keys(draws).forEach(function (nombre) {
      var forzar = forzados.has(nombre);
      raiz.querySelectorAll('[data-draw="' + nombre + '"]').forEach(function (el) {
        if (oculto(el)) return;
        var st = estadoEl.get(el);
        if (!forzar && st && st.v === vista) return;
        dibujar(el, nombre);
      });
    });
    forzados.clear();
    /* Un dibujo puede haber pedido datos o cambiado parámetros: si la versión ha cambiado, otra pasada. */
    if (version !== vista) programar();
  }
  function programar() { if (!pendiente) { pendiente = true; setTimeout(pasada, 0); } }

  window.dash = {
    data: data,
    calc: function (id, def) { calcs[id] = def; },
    loader: function (id, def) { loaders[id] = def; },
    draw: function (nombre, fn) {
      if (fn === undefined) { forzados.add(nombre); programar(); return; }
      draws[nombre] = fn; programar();
    },
    onData: function (fn) { onDataFns.push(fn); programar(); },
    params: function () { return Object.assign({}, params); },
    setParams: function (o) {
      var cambio = false;
      Object.keys(o || {}).forEach(function (k) {
        var v = o[k] == null ? (k in F.defaults ? F.defaults[k] : '') : o[k];
        if (params[k] !== v) { params[k] = v; cambio = true; }
      });
      if (!cambio) return;
      escribirParamsUrl(); version++; programar();
    },
    resetParams: function () { params = Object.assign({}, F.defaults); escribirParamsUrl(); version++; programar(); },
    refresh: function (id) {
      Array.from(cache.keys()).forEach(function (k) { if (k === id || k.indexOf(id + '|') === 0) cache.delete(k); });
      version++; programar();
    },
    setLink: function () {},
    colors: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']
  };

  /* ---------- claude.use ---------- */
  function refrescarStores(path) {
    Object.keys(F.datasets).forEach(function (id) {
      var def = F.datasets[id];
      if (def.tipo === 'store' && path.indexOf(rutaStore(def) + '/') === 0) cache.delete(id);
    });
    version++; programar();
  }
  /* Marcas que pone otro usuario (Supabase Realtime): se recargan solas. */
  if (A.alCambiarDocs) A.alCambiarDocs(refrescarStores);
  var db = {
    doc: function (path) {
      return {
        set: async function (d) { await A.ponerDoc(path, d); refrescarStores(path); },
        update: async function (d) { await A.ponerDoc(path, d); refrescarStores(path); },
        delete: async function () { await A.borrarDoc(path); refrescarStores(path); },
        get: async function () { var r = await A.listarDocs(path); var x = r.find(function (d) { return d.path === path; }); return x ? x.data : null; }
      };
    }
  };
  var user = { id: async function () { return A.titular; } };
  window.claude = {
    use: async function (nombre) {
      if (nombre === 'db') return window.SEMA_SESION && window.SEMA_SESION.editor ? db : null;
      if (nombre === 'user') return user;
      return null;
    }
  };

  /* ---------- arranque: monta la página del panel ---------- */
  window.SEMA_MOTOR = {
    montar: async function (contenedor) {
      var html = await (await fetch('pagina.html', { cache: 'no-cache' })).text();
      contenedor.innerHTML = html;
      var scripts = Array.from(contenedor.querySelectorAll('script'));
      for (var s of scripts) {
        var codigo = s.src ? await (await fetch(s.getAttribute('src'), { cache: 'no-cache' })).text() : s.textContent;
        var n = document.createElement('script');
        n.textContent = '(function(){\n' + codigo + '\n})();\n//# sourceURL=' + (s.getAttribute('src') || 'pagina-' + scripts.indexOf(s) + '.js');
        s.replaceWith(n);
      }
      raiz = contenedor;
      new MutationObserver(function () { programar(); })
        .observe(contenedor, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
      version++; programar();
    },
    cargando: function () { return solicitudes; }
  };
})();
