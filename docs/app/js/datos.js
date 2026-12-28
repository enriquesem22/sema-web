/* Datos. Todo sale de Supabase con la sesión de quien ha entrado (motor/almacen.js y motor/equipo.js, los mismos que usa la
   versión anterior); el resto de la página solo usa lo que expone S.*

   - Subastas, lotes, bienes y cierres: las tablas del almacenamiento privado que sube cada noche el flujo de GitHub.
   - Pujas y resultados: la vista «vista_lotes» y, encima, lo último que se haya leído con tu sesión del BOE (docs …/boe/<SUB>).
   - Marcas, archivadas y Mis pujas: se guardan al momento y se avisan entre dispositivos (Realtime).
   - Pizarra y Gastos: aparte, en plan.js y gastos.js.
   - Sin supabaseUrl en config.js funciona en modo local, con docs/datos-local/, para probar. */
(function (S) {
  'use strict';
  const A = window.SEMA_ALMACEN, E = window.SEMA_EQUIPO, sb = A.cliente || null;
  const RAIZ = 'data/users/' + A.titular + '/sema/', MARCAS = RAIZ + 'marcas/', BOE = RAIZ + 'boe/', ARCHIVO = RAIZ + 'archivo/';

  S.PROV = { '28': 'Madrid', '08': 'Barcelona', '41': 'Sevilla', '21': 'Huelva' };
  S.ORDEN_PROV = ['28', '08', '41', '21'];
  S.GRUPO = { J: 'Judicial', A: 'Agencia Tributaria', O: 'Notarial y otras' };
  const PLURAL = { 'Vivienda': 'viviendas', 'Garaje': 'garajes', 'Local comercial': 'locales', 'Solar': 'solares', 'Nave industrial': 'naves', 'Finca rústica': 'fincas rústicas', 'Trastero': 'trasteros', 'Otros': 'inmuebles' };
  const SINGULAR = { 'Local comercial': 'Local', 'Nave industrial': 'Nave', 'Otros': 'Inmueble' };
  S.TIPOS = ['Vivienda', 'Garaje', 'Local comercial', 'Nave industrial', 'Solar', 'Finca rústica', 'Trastero', 'Otros'];
  S.tipo = t => SINGULAR[t] || t || 'Inmueble';
  S.tipos = (t, n) => n === 1 ? S.minus(S.tipo(t)) : PLURAL[t] || 'inmuebles';
  S.OCUPACION = { sin: 'Sin ocupantes', conderecho: 'Ocupada, con derecho a quedarse', sinderecho: 'Ocupada, sin derecho a quedarse', desconocido: 'Ocupada, sin saber por quién', nc: 'No consta si está ocupada' };

  S.subs = []; S.sub = new Map(); S.lote = new Map(); S.inm = new Map(); S.hist = []; S.histDe = new Map(); S.mio = { generado: null, busquedas: [] };
  S.boe = new Map(); S.mis = new Map(); S.yo = { id: null, nombre: null }; S.equipo = []; S.editor = false; S.faltan = [];
  const marcas = new Map(), archivadas = new Map(); let crudo = null, indice = new Map(); S.indiceDe = null;

  /* ---------- leer ---------- */
  const espera = ms => new Promise(r => setTimeout(r, ms));
  /* Reintenta lo que falla por la red; si la base dice que no (permisos, datos no válidos), no insiste */
  const insistir = async (f, n) => { for (let i = 0; ; i++) { try { return await f(); } catch (e) { if (i >= (n == null ? 2 : n) || e.noEsta || /^(42|23|22|PGRST)/.test(e.codigo || '')) throw e; await espera(400 * (i + 1) * (i + 1)); } } };
  const pide = async q => { const r = await q; if (r.error) { const e = new Error(r.error.message || String(r.error)); e.codigo = r.error.code || ''; throw e; } return r.data; };
  /* Supabase da como mucho 1000 filas por petición */
  const todas = hacer => insistir(async () => { const xs = []; for (;;) { const d = await pide(hacer().range(xs.length, xs.length + 999)); xs.push(...d); if (d.length < 1000) return xs; } });
  const leerTexto = n => insistir(() => A.leerTexto(n));
  const inflar = async t => {
    if (typeof DecompressionStream === 'undefined') throw new Error('Este navegador es demasiado antiguo para abrir los datos. Actualízalo y vuelve a entrar.');
    const bin = atob(t.replace(/[^A-Za-z0-9+/=]/g, '')), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return new Response(new Blob([a]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  };
  const tabla = async n => { const d = JSON.parse(await inflar(await leerTexto('sema-panel-' + n + '.b64.txt'))), cs = d.columns.map(c => c.name || c); return d.rows.map(f => { const o = {}; cs.forEach((c, i) => { o[c] = f[i]; }); return o; }); };
  /* Mapas: contornos, barrios y calles. El navegador los guarda y solo vuelve a bajarlos si cambian */
  const cache = {}, DE_TABLA = { 'limites-41.json': 'sema-panel-limites.b64.txt', 'limites-21.json': 'sema-panel-limites-21.b64.txt' };
  const leerGeo = async r => { const n = r.replace(/^geo\//, ''), t = DE_TABLA[n]; return JSON.parse(t ? await inflar(await leerTexto(t)) : await leerTexto('geo-' + n)); };
  S.leer = r => cache[r] || (cache[r] = leerGeo(r).catch(e => { delete cache[r]; throw e; }));

  const DOCS = 'path,estado:data->>estado,fecha:data->>fecha,sub:data->>sub,lote:data->>lote,bien:data->>bien,en:data->>consultado_utc,n:data->>n_archivos,ses:data->>con_sesion,pujas:data->>pujas';
  const leerDocs = async rutas => {
    if (!sb) return (await A.listarDocs(RAIZ)).filter(d => !rutas || rutas.includes(d.path)).map(d => ({ path: d.path, estado: d.data.estado, fecha: d.data.fecha, sub: d.data.sub, lote: d.data.lote, bien: d.data.bien, en: d.data.consultado_utc, n: d.data.n_archivos, ses: d.data.con_sesion, pujas: d.data.pujas }));
    if (rutas) { const xs = []; for (let i = 0; i < rutas.length; i += 40) xs.push(...await insistir(() => pide(sb.from('docs').select(DOCS).in('path', rutas.slice(i, i + 40))))); return xs; }
    return todas(() => sb.from('docs').select(DOCS).like('path', RAIZ.replace(/[%_\\]/g, '\\$&') + '%').order('path'));
  };
  const leerVista = async () => sb ? todas(() => sb.from('vista_lotes').select('id,sub,lote,activa,pujas,pujas_leidas,ultima_puja,ultima_puja_leida,n_archivos,resultado,precio_cierre,fecha_conclusion').order('id')) : (await A.leerResultados());
  const leerFotos = async () => sb ? todas(() => sb.from('archivos').select('sub,lote,nombre,ruta').eq('tipo', 'foto').not('ruta', 'is', null).order('id')) : [];
  const leerIndice = async () => { const d = JSON.parse(await leerTexto('indice.json')); return { de: d.generado, m: new Map((d.archivos || []).map(a => [a.nombre, a.modificado])) }; };
  /* Lo que no es imprescindible para trabajar no bloquea la entrada: se apunta en S.faltan y la página lo dice */
  const siPuede = (p, que, si) => p.catch(e => { if (window.console) console.warn('[datos] ' + que, e); S.faltan.push(que); return si; });

  const bajarTablas = async () => {
    S.faltan = []; const [ind, subastas, lotes, bienes, capturas, cierres, vista, fotos] = await Promise.all([siPuede(leerIndice(), 'el índice de imágenes', { de: null, m: new Map() }), tabla('sp_subastas'), tabla('sp_lotes'), tabla('sp_bienes'), tabla('sp_capturas'), siPuede(tabla('sp_cierres'), 'los cierres antiguos', []), siPuede(leerVista(), 'las últimas pujas y los resultados', []), siPuede(leerFotos(), 'las fotos del BOE', [])]);
    return { ind, subastas, lotes, bienes, capturas, cierres, vista, fotos };
  };

  /* ---------- construir ---------- */
  const EST_PUJA = { sin_pujas: 'sin', con_pujas: 'con', secreta: 'secreta', no_abierta: 'noabierta', no_consta: 'nc' };
  const pos = v => { v = Number(v); return v > 0 ? Math.round(v * 100) / 100 : undefined; };
  const ocupacion = t => { const s = S.norm(t); return !s ? undefined : s.startsWith('sin ocup') ? 'sin' : s.startsWith('ocupantes con') ? 'conderecho' : s.startsWith('ocupantes sin') ? 'sinderecho' : s.startsWith('ocupante desc') ? 'desconocido' : 'nc'; };
  const estadoFicha = t => { const s = S.norm(t); return /secreta/.test(s) ? 'secreta' : /apertura de la subasta se producira/.test(s) ? 'noabierta' : /alguna puja|con puja/.test(s) ? 'con' : /no ha recibido pujas|sin puja/.test(s) ? 'sin' : 'nc'; };
  S.claveInm = b => (b.sub + '_' + (b.lote || 0) + '_' + b.bien).replace(/[^A-Za-z0-9_-]/g, '-');
  const ms = t => t ? Date.parse(t) : NaN;

  const construir = c => {
    const capt = new Map(c.capturas.map(x => [x.captura, x.fecha_captura])), leido = c.capturas.reduce((a, x) => !a || ms(x.fecha_captura) > ms(a) ? x.fecha_captura : a, null);
    const juntar = (xs, k) => { const m = new Map(); xs.forEach(x => { const g = m.get(x[k]); if (g) g.push(x); else m.set(x[k], [x]); }); return m; };
    const lm = juntar(c.lotes, 'sub'), bm = juntar(c.bienes, 'sub'), fm = juntar(c.fotos, 'sub'), vm = new Map(c.vista.map(v => [v.id, v]));
    const subs = [], sub = new Map(), lote = new Map(), inm = new Map(), num = x => parseInt(x, 10) || 0;
    c.subastas.forEach(r => {
      const vistas = String(r.vista_en || '').split(',').map(x => capt.get(x.trim())).filter(Boolean).sort((a, b) => ms(a) - ms(b));
      const s = { sub: r.sub, raw: r, g: r.grupo === 'Judicial' ? 'J' : r.grupo === 'Agencia Tributaria' ? 'A' : 'O', act: Number(r.activa) === 1 ? 1 : 0, fi: r.fecha_inicio, fc: r.fecha_conclusion, fcT: ms(r.fecha_conclusion), reg: vistas[0], pb: String(r.provincias_busqueda || '').split(',').map(x => x.trim()).filter(Boolean), aut: r.autoridad, cr: pos(r.cantidad_reclamada), fo: (fm.get(r.sub) || []).map(f => ({ n: f.nombre, l: f.lote || null, ruta: f.ruta })), inm: [] };
      const ls = (lm.get(r.sub) || [{ sub: r.sub, lote: '' }]).slice().sort((a, b) => num(a.lote) - num(b.lote)), uno = ls.length === 1, bs = bm.get(r.sub) || [];
      s.lotes = ls.map(l => {
        const val = k => pos(l[k] != null || !uno ? l[k] : r[k]), id = r.sub + '_' + (l.lote || 0), v = vm.get(id) || {}, L = { id, s, l: l.lote ? String(l.lote) : null, v: val('valor_subasta'), t: val('tasacion'), d: val('deposito'), m: val('puja_minima'), tr: val('tramos'), cr: val('cantidad_reclamada'), nd: v.n_archivos || 0 };
        /* pub: última lectura de si hay pujas; imp: última con importe (con la subasta abierta, solo sale con sesión) */
        L.pub = v.pujas ? { t: v.pujas_leidas, e: EST_PUJA[v.pujas] || 'nc', imp: null } : l.puja || (uno && r.pujas) ? { t: r.consultado_utc, e: estadoFicha(l.puja || r.pujas), imp: null } : null;
        L.imp = v.ultima_puja != null ? { t: v.ultima_puja_leida, e: 'con', imp: Number(v.ultima_puja), ses: s.act } : null; L.res = v.resultado || null; L.fin = v.activa === false;
        L.b = bs.filter(b => (b.lote || '') === (l.lote || '')).sort((a, b) => a.bien - b.bien).map(b => {
          const pv = S.provBien(b) || undefined, B = { id: S.claveInm(b), s, lt: L, raw: b, c: b.clase === 'Inmueble' ? undefined : b.clase || 'Bien', t: b.subtipo, dir: S.bonita(b.direccion), mun: String(b.municipio || S.sitio(b.localidad) || '').replace(/[. ]+$/, '') || null, cp: b.codigo_postal, ine: b.municipio_ine, pv, pvn: S.PROV[pv] ? null : S.sitio(b.provincia), pr: b.ubicacion_precision, dud: b.direccion_comprobacion === 'numero_distinto' || b.direccion_comprobacion === 'calle_distinta', vh: { 'Sí': 1, 'No': 0 }[b.vivienda_habitual], oc: ocupacion(b.situacion_posesoria), vi: /^S[ií]/.test(b.visitable || ''), rc: (b.referencia_catastral || '').trim() || null };
          B.lat = b.lat != null && b.lon != null ? Number(b.lat) : null; B.lon = B.lat != null ? Number(b.lon) : null; B.f = B.lat != null;
          if (!B.c) { s.inm.push(B); inm.set(B.id, B); } return B;
        });
        lote.set(id, L); return L;
      });
      if (s.act && s.fcT <= S.ahora() && s.lotes.every(l => l.fin)) s.act = 0;   // el portal aún la lista, pero ya se ha leído cómo acabó
      s.pv = (s.inm.find(b => S.PROV[b.pv]) || {}).pv || s.pb[0]; const fin = s.lotes.map(l => l.res), dada = fin.every(x => x === 'cancelada') ? 'Cancelada' : fin.every(x => x === 'cancelada' || x === 'suspendida') ? 'Suspendida' : null;
      s.ret = !s.act && (dada || (s.fcT > S.ahora() ? 'Retirada del portal' : null));   // no llegó a su hora
      sub.set(s.sub, s); subs.push(s);
    });
    subs.sort((a, b) => b.act - a.act || (a.fcT || 9e15) - (b.fcT || 9e15) || (a.sub < b.sub ? -1 : 1));
    const hist = S.calcularHist({ subastas: c.subastas, lotes: c.lotes, bienes: c.bienes, capturas: c.capturas, cierres: c.cierres, resultados: c.vista.filter(v => !v.activa && v.resultado && v.resultado !== 'sin_dato') }), histDe = new Map();
    hist.forEach(x => {
      x.id = x.sub + '_' + (x.l || 0); x.pvc = { Madrid: '28', Barcelona: '08', Sevilla: '41', Huelva: '21' }[x.pv] || null; x.pct = x.p != null && x.v ? x.p / x.v * 100 : null;
      const l = lote.get(x.id), ps = l ? [].concat(...(l.b.length ? l.b : l.s.lotes[0].b).map(b => b.pv || l.s.pb)) : []; x.pvs = ps.length ? ps : [x.pvc]; histDe.set(x.id, x);
    });
    S.subs = subs; S.sub = sub; S.lote = lote; S.inm = inm; S.hist = hist; S.histDe = histDe; S.mio = { generado: leido, busquedas: c.capturas.filter(x => Number(x.ultima) === 1).map(x => ({ pv: x.provincia, en: x.fecha_captura, n: x.total })) };
    indice = c.ind.m; S.indiceDe = c.ind.de; Object.keys(refs).forEach(k => delete refs[k]);
  };

  /* ---------- lo vuestro: marcas, archivadas y descargas con sesión ---------- */
  const unaPuja = t => { const m = /^(?:puja más alta:\s*)?([\d.]+(?:,\d+)?)\s*€/i.exec(t); if (m) return { e: 'con', imp: S.leerNum(m[1]) }; const s = S.norm(t); return /secreta/.test(s) ? { e: 'secreta' } : /sin pujas?/.test(s) ? { e: 'sin' } : /con pujas?|alguna puja/.test(s) ? { e: 'con' } : null; };
  /* «Puja más alta: 19.363,03 €» · «Lote 1: 4.297,00 € · Lote 2: Sin pujas» · «Sin pujas en los 4 lotes» · «Pujas secretas» */
  const pujasBoe = t => { const m = new Map(); String(t || '').split(' · ').forEach(p => { const q = /^Lote ([^:]+):\s*(.+)$/i.exec(p.trim()), u = unaPuja(q ? q[2] : p.trim()); if (u) m.set(q ? q[1].trim() : '*', u); }); return m; };
  const tomarDoc = d => {
    if (d.path.startsWith(MARCAS)) { const id = d.path.slice(MARCAS.length); if (d.estado !== 'revision' && d.estado !== 'descartada') { marcas.delete(id); return; } const x = { estado: d.estado, fecha: d.fecha }; if (d.sub) Object.assign(x, { sub: d.sub, lote: d.lote == null ? null : d.lote, bien: d.bien == null ? null : d.bien }); marcas.set(id, x); }
    else if (d.path.startsWith(BOE)) { const id = d.path.slice(BOE.length); S.boe.set(id, { sub: id, en: d.en, n: Number(d.n) || 0, ses: String(d.ses) === '1' || String(d.ses) === 'true', pujas: pujasBoe(d.pujas) }); }
    else if (d.path.startsWith(ARCHIVO)) archivadas.set(d.path.slice(ARCHIVO.length), { sub: d.sub || d.path.slice(ARCHIVO.length), fecha: d.fecha });
  };
  const tomarDocs = ds => { marcas.clear(); archivadas.clear(); S.boe.clear(); ds.forEach(tomarDoc); };
  const tomarMis = xs => { S.mis = new Map(xs.map(m => [m.id, { id: m.id, sub: m.sub, lote: m.lote, estado: m.estado, version: m.version || 0, creada: m.creada, proforma: (m.datos && m.datos.proforma) || null, tablas: (m.datos && m.datos.tablas) || [], nc: m.n_comentarios || 0, na: m.n_archivos || 0 }])); };
  /* Todas las cuentas. El nombre se pone en Supabase (tabla «perfiles») o cada uno el suyo, desde el menú; se vuelve a leer al abrir
     «Equipo» y al volver a la página, para que lo cambiado allí se vea sin recargar */
  S.leerEquipo = async () => {
    const xs = sb ? await pide(sb.from('perfiles').select('user_id,nombre').order('nombre')) : [], yo = xs.find(p => p.user_id === S.yo.id), otros = JSON.stringify(xs) !== JSON.stringify(S.equipo); S.equipo = xs; if (otros) { S.emitir('pizarra'); S.emitir('gastos'); }   // llevan los nombres
    if (yo && yo.nombre !== S.yo.nombre) { S.yo = Object.assign({}, S.yo, { nombre: yo.nombre }); S.emitir('yo'); }
  };

  S.cargar = async () => {
    const [c, docs, mis, yo] = await Promise.all([bajarTablas(), insistir(() => leerDocs()), siPuede(insistir(() => E.lista()), 'Mis pujas', []), siPuede(insistir(() => E.yo()), 'tu nombre', { id: null, nombre: null }), siPuede(insistir(() => S.leerPizarras()), 'la pizarra'), siPuede(insistir(() => S.leerGastos()), 'los gastos')]);
    crudo = c; construir(c); tomarDocs(docs); tomarMis(mis); S.yo = yo; firma = JSON.stringify([docs, mis]); S.leerEquipo().catch(() => { }); oir();
  };

  /* Al volver a la página después de un rato: marcas, pujas propias y, si ha habido carga nocturna, todo lo demás */
  let refrescando = null, firma = '';
  S.refrescar = () => refrescando || (refrescando = (async () => {
    S.leerEquipo().catch(() => { }); S.leerPizarras().catch(() => { }); S.leerGastos().catch(() => { });
    const [ind, docs, mis] = await Promise.all([leerIndice(), leerDocs(), E.lista()]), nuevo = ind.de !== S.indiceDe, f = JSON.stringify([docs, mis]);
    if (enVuelo.size || (!nuevo && f === firma)) return false; firma = f;   // hay marcas guardándose (ya se verá en la siguiente) o nada nuevo
    if (nuevo) crudo = await bajarTablas(); construir(crudo);
    tomarDocs(docs); tomarMis(mis); fichas.clear(); S.emitir('datos', nuevo); return nuevo;
  })().finally(() => { refrescando = null; }));

  /* ---------- marcas: la del inmueble manda; si no tiene, vale la de toda la subasta (las antiguas) ---------- */
  const EST = { revision: 'rev', descartada: 'des' }, GUARDA = { rev: 'revision', des: 'descartada' }, CLAVE = /^SUB-[A-Za-z0-9-]+_[A-Za-z0-9-]+_[A-Za-z0-9-]+$/;
  S.marca = b => { const x = marcas.get(b.id) || marcas.get(b.s.sub); return x ? EST[x.estado] || null : null; };
  let cola = Promise.resolve(); const enVuelo = new Map();
  const vuela = (ks, n) => ks.forEach(k => { const x = (enVuelo.get(k) || 0) + n; if (x > 0) enVuelo.set(k, x); else enVuelo.delete(k); });
  const escribir = (raiz, cambios) => insistir(async () => {
    const ahora = new Date().toISOString(), sube = [], quita = []; cambios.forEach((v, id) => { if (v) sube.push({ path: raiz + id, data: v, updated_at: ahora }); else quita.push(raiz + id); });
    if (!sb) { for (const x of sube) await A.ponerDoc(x.path, x.data); for (const p of quita) await A.borrarDoc(p); return; }
    for (let i = 0; i < sube.length; i += 200) await pide(sb.from('docs').upsert(sube.slice(i, i + 200)));
    for (let i = 0; i < quita.length; i += 40) await pide(sb.from('docs').delete().in('path', quita.slice(i, i + 40)));
  });
  /* Se ve al momento y se guarda detrás, en orden. Si no se puede guardar, vuelve a lo que hay en la base y lo dice */
  const guardar = (mapa, raiz, evento, cambios) => {
    const antes = new Map(), rutas = [...cambios.keys()].map(k => raiz + k); cambios.forEach((v, id) => { antes.set(id, mapa.get(id) || null); if (v) mapa.set(id, v); else mapa.delete(id); }); vuela(rutas, 1); S.emitir(evento);
    cola = cola.then(() => escribir(raiz, cambios)).then(() => vuela(rutas, -1), async e => {
      vuela(rutas, -1); if (window.console) console.error('[guardar]', e);
      try { const ds = await leerDocs(rutas); cambios.forEach((v, id) => mapa.delete(id)); ds.forEach(tomarDoc); } catch (x) { antes.forEach((v, id) => { if (v) mapa.set(id, v); else mapa.delete(id); }); }
      S.emitir(evento); S.aviso('No se ha podido guardar en la web', { icono: 'alerta', accion: 'Reintentar', ms: 12000, hacer: () => guardar(mapa, raiz, evento, cambios) });
    });
    return antes;
  };
  S.soloMira = () => { if (S.editor) return false; S.aviso('Tu usuario solo puede consultar'); return true; };
  /* Marca varios inmuebles a la vez y ofrece deshacerlo. Devuelve cómo volver atrás */
  S.marcar = (bs, estado, texto) => {
    if (S.soloMira()) return null; bs = bs.filter(b => S.marca(b) !== estado && CLAVE.test(b.id)); if (!bs.length) return null;
    const ahora = new Date().toISOString(), toca = new Set(bs), cambios = new Map(), datos = (b, e, f) => ({ estado: e, fecha: f, sub: b.s.sub, lote: b.lt.l, bien: b.raw.bien == null ? null : String(b.raw.bien) });
    bs.forEach(b => {
      const s = b.s, vieja = marcas.get(s.sub);
      if (vieja && !cambios.has(s.sub)) { s.lotes.forEach(l => l.b.forEach(o => { if (!toca.has(o) && !marcas.has(o.id) && CLAVE.test(o.id)) cambios.set(o.id, datos(o, vieja.estado, vieja.fecha || ahora)); })); cambios.set(s.sub, null); }   // una marca antigua de toda la subasta: sus demás bienes la conservan, cada uno con la suya
      cambios.set(b.id, estado ? datos(b, GUARDA[estado], ahora) : null);
    });
    const antes = guardar(marcas, MARCAS, 'marcas', cambios), volver = () => { guardar(marcas, MARCAS, 'marcas', antes); };
    if (texto !== false) S.aviso(texto || (bs.length === 1 ? S.titulo(bs[0].s, bs) : S.varios(bs.length, 'inmueble', 'inmuebles')) + (estado === 'rev' ? ' en revisión' : estado === 'des' ? ' a descartadas' : ' sin clasificar'), { accion: 'Deshacer', hacer: volver });
    return volver;
  };

  /* ---------- avisos de otros dispositivos ---------- */
  let oyendo = false; const cambiados = new Set(), igual = (a, b) => (a ? a.estado : '') === (b ? b.estado : '');
  const alDia = S.esperar(async () => {
    const rs = [...cambiados].filter(r => !enVuelo.has(r)); cambiados.clear(); if (!rs.length) return;
    try {
      const muchos = rs.length > 60, ds = await leerDocs(muchos ? null : rs), hay = new Set(); let m = false, b = false, a = false;
      if (muchos) { tomarDocs(ds); m = b = a = true; }
      else {
        ds.forEach(d => { hay.add(d.path); if (d.path.startsWith(MARCAS)) { const id = d.path.slice(MARCAS.length), v = marcas.get(id); tomarDoc(d); if (!igual(v, marcas.get(id))) m = true; } else { tomarDoc(d); if (d.path.startsWith(BOE)) { fichas.delete(d.path.slice(BOE.length)); b = true; } else if (d.path.startsWith(ARCHIVO)) a = true; } });
        rs.filter(r => !hay.has(r)).forEach(r => { if (r.startsWith(MARCAS)) m = marcas.delete(r.slice(MARCAS.length)) || m; else if (r.startsWith(ARCHIVO)) a = archivadas.delete(r.slice(ARCHIVO.length)) || a; });
      }
      if (a) { Object.keys(refs).forEach(k => delete refs[k]); S.emitir('archivo'); } if (b) S.emitir('boe'); if (m || b) S.emitir('marcas');
    } catch (e) { if (window.console) console.warn('[avisos]', e); }
  }, 400);
  const misAlDia = S.esperar(async () => { try { tomarMis(await E.lista()); S.emitir('pujas'); } catch (e) { } }, 400);
  S.releerMis = async () => { tomarMis(await insistir(() => E.lista())); S.emitir('pujas'); };
  S.releerBoe = async () => { const ds = await leerDocs(); ds.filter(d => d.path.startsWith(BOE)).forEach(d => { tomarDoc(d); fichas.delete(d.path.slice(BOE.length)); }); S.emitir('boe'); S.emitir('marcas'); };
  const oir = () => { if (oyendo) return; oyendo = true; A.alCambiarDocs(r => { if (r && r.startsWith(RAIZ)) { cambiados.add(r); alDia(); } }); E.alCambiar(t => { if (t !== 'mis_subastas') S.emitir(t); misAlDia(); }); };

  /* ---------- estado de una subasta a partir de sus inmuebles ---------- */
  S.estado = s => {
    if (!s.inm.length) return null; let rev = 0, des = 0;
    s.inm.forEach(b => { const m = S.marca(b); if (m === 'rev') rev++; else if (m === 'des') des++; });
    return rev ? 'rev' : des === s.inm.length ? 'des' : des ? 'parte' : 'sin';
  };
  S.vivos = s => { const v = s.inm.filter(b => S.marca(b) !== 'des'); return v.length ? v : s.inm; };
  S.enPlazo = s => s.act === 1 && s.fcT > S.ahora();
  S.pasada = s => s.act === 1 && s.fcT <= S.ahora();         // el portal la daba por abierta y ya ha llegado su hora
  S.viva = s => s.act === 1 && !S.pasada(s);                 // sin cerrar: en plazo o anunciada (el portal no le pone fechas hasta que se abre)
  S.sinClasificar = s => s.inm.some(b => !S.marca(b));
  S.listas = {
    /* Lo que sale en «Subastas» y en «Clasificar una a una»: ni cerradas, ni descartadas, ni en revisión, ni en Mis pujas */
    subastas: () => S.subs.filter(s => S.viva(s) && s.inm.length && S.sinClasificar(s) && !S.mia(s)),
    revision: () => S.subs.filter(s => s.inm.some(b => S.marca(b) === 'rev')),
    descartadas: () => S.subs.filter(s => s.inm.some(b => S.marca(b) === 'des')),
    otros: () => S.subs.filter(s => S.viva(s) && !s.inm.length),
    mis: () => S.misPujas()
  };
  S.porCierre = (a, b) => (a.fcT || 9e15) - (b.fcT || 9e15) || (a.sub < b.sub ? -1 : 1);

  /* ---------- textos ---------- */
  S.titulo = (s, bs) => {
    bs = bs || S.vivos(s); if (!bs.length) { const b = s.lotes[0] && s.lotes[0].b[0]; return b ? b.t || b.c || 'Bien' : 'Subasta'; }
    const tipos = [...new Set(bs.map(b => b.t))], muns = [...new Set(bs.map(b => b.mun).filter(Boolean))];
    const donde = muns.length === 1 ? ' en ' + muns[0] : muns.length > 1 ? ' en ' + muns.length + ' municipios' : '';
    if (bs.length === 1) return S.tipo(bs[0].t) + donde;
    if (tipos.length === 1) return bs.length + ' ' + S.tipos(tipos[0], bs.length) + donde;
    if (tipos.length === 2 && bs.length === 2) return S.tipo(tipos[0]) + ' y ' + S.tipos(tipos[1], 1) + donde;
    return bs.length + ' inmuebles' + donde;
  };
  S.direccion = (s, bs) => {
    bs = bs || S.vivos(s); const ds = [...new Set(bs.map(b => b.dir).filter(Boolean))];
    return !s.inm.length ? s.aut || '' : !ds.length ? 'Sin dirección en el anuncio' : ds.length === 1 ? ds[0] : ds[0] + ' y ' + (ds.length - 1) + ' más';
  };
  S.tituloLote = l => { const bs = l.b.filter(b => !b.c); return bs.length ? S.titulo(l.s, bs) : (l.b[0] || {}).t || 'Lote'; };
  S.lotesVivos = s => { if (!s.inm.length) return s.lotes; const v = new Set(S.vivos(s).map(b => b.lt)); return s.lotes.filter(l => v.has(l)); };
  /* Valor de la subasta: el de su lote, o de menor a mayor si se puja por lotes sueltos */
  S.valores = s => { const v = (s.inm.length ? S.lotesVivos(s) : s.lotes).map(l => l.v).filter(x => x != null); return v.length ? { min: Math.min(...v), max: Math.max(...v), n: v.length } : null; };
  S.textoValor = s => { const v = S.valores(s); return !v ? 'No consta' : v.min === v.max ? S.eur(v.min) : 'Desde ' + S.eur(v.min); };

  /* ---------- pujas: el importe solo sale con sesión del BOE; sin él, manda la lectura más reciente. Siempre con su fecha ---------- */
  S.puja = l => {
    let ses = l.imp; const r = S.boe.get(l.s.sub);
    if (r && r.ses && r.en && (!ses || !(ms(ses.t) > ms(r.en)))) { const u = r.pujas.get(l.l || '0') || (r.pujas.has('*') && (l.s.lotes.length === 1 || r.pujas.get('*').imp == null) ? r.pujas.get('*') : null); if (u && !(ses && u.imp == null && ses.imp != null)) ses = { t: r.en, e: u.e, imp: u.imp == null ? null : u.imp, ses: 1 }; }
    if (ses && (ses.imp != null || !l.pub || !(ms(l.pub.t) > ms(ses.t)))) return ses;
    return l.pub || ses || { e: 'nc', imp: null, t: null };
  };
  S.textoPuja = p => p.imp != null ? S.eur(p.imp) : { sin: 'Sin pujas', con: 'Con pujas, sin importe', secreta: 'Pujas secretas', noabierta: 'Aún sin abrir', nc: 'Sin dato' }[p.e];
  /* La mejor lectura entre los lotes que siguen vivos */
  S.pujaSub = s => S.lotesVivos(s).map(S.puja).sort((a, b) => (b.imp || 0) - (a.imp || 0) || (b.e === 'con') - (a.e === 'con') || (ms(a.t) < ms(b.t) ? 1 : -1))[0] || { e: 'nc' };
  S.resultado = l => {
    const x = S.histDe.get(l.id); if (!x) return null;
    return x.r === 'con' ? { r: 'con', p: x.p, pct: x.pct, txt: x.p != null ? S.eur(x.p) : 'Con pujas, sin importe' } : { r: x.r, txt: x.r === 'sus' ? (/^(Cancelada|Suspendida)$/.test(x.rt || '') ? x.rt : 'Retirada') : { des: 'Desierta', nc: 'Sin resultado' }[x.r] };
  };
  /* Apartadas del Histórico: subastas de muchos lotes que tuercen las cuentas */
  S.archivada = sub => archivadas.has(sub);
  S.archivar = (sub, si) => { if (S.soloMira()) return; Object.keys(refs).forEach(k => delete refs[k]); guardar(archivadas, ARCHIVO, 'archivo', new Map([[sub, si ? { sub, fecha: new Date().toISOString() } : null]])); };
  S.histVista = () => S.hist.filter(x => !archivadas.has(x.sub));
  /* Cómo han cerrado las parecidas: mismo tipo y misma provincia, con precio y valor conocidos */
  const refs = {};
  S.referencia = (tipo, pv) => {
    const k = tipo + pv; if (refs[k]) return refs[k];
    const xs = S.histVista().filter(x => x.i && x.t === tipo && x.pvc === pv && x.r !== 'sus' && x.r !== 'nc'), ps = xs.map(x => x.pct).filter(x => x != null);
    return (refs[k] = { n: xs.length, np: ps.length, med: S.mediana(ps), des: xs.length ? xs.filter(x => x.r === 'des').length / xs.length * 100 : null });
  };

  /* ---------- ficha completa: textos, campos y documentos, al abrirla ---------- */
  const fichas = new Map();
  S.fichaDe = sub => { if (!fichas.has(sub)) fichas.set(sub, bajarFicha(sub).catch(e => { fichas.delete(sub); throw e; })); return fichas.get(sub); };
  const camposDe = async sub => {
    if (sb) { const r = await insistir(() => pide(sb.from('subastas').select('ficha').eq('sub', sub).maybeSingle())); return ((r && r.ficha) || []).map(q => ({ lote: q[1] == null || q[1] === '' ? null : String(q[1]), sec: q[3], et: q[4], val: q[5] })); }
    const xs = cache.campos || (cache.campos = await tabla('sp_campos')); return xs.filter(q => q.sub === sub).map(q => ({ lote: q.lote || null, sec: q.seccion, et: q.etiqueta, val: q.valor }));
  };
  const archivosDe = async sub => sb ? insistir(() => pide(sb.from('archivos').select('lote,tipo,nombre,url,ruta,sha256,tipo_mime,bytes').eq('sub', sub).in('tipo', ['anuncio', 'documento', 'foto']).order('id'))) : (cache.docs || (cache.docs = await tabla('sp_documentos'))).filter(d => d.sub === sub).map(d => ({ lote: d.lote, tipo: d.tipo === 'Anuncio del BOE' ? 'anuncio' : 'documento', nombre: d.etiqueta, url: d.url, tipo_mime: d.tipo_mime, bytes: d.bytes }));
  const registroBoe = async sub => { if (!S.boe.has(sub)) return null; const r = sb ? await insistir(() => pide(sb.from('docs').select('archivos:data->>archivos_json,campos:data->>campos_json').eq('path', BOE + sub).maybeSingle())) : (await A.listarDocs(BOE + sub)).map(d => ({ archivos: d.data.archivos_json, campos: d.data.campos_json }))[0]; const j = t => { try { return JSON.parse(t || '[]'); } catch (e) { return []; } }; return r ? { archivos: j(r.archivos), campos: j(r.campos) } : null; };
  const corto = m => ({ jpeg: 'jpg', 'svg+xml': 'svg' })[String(m || '').split('/').pop()] || String(m || '').split('/').pop() || null;
  const bajarFicha = async sub => {
    const s = S.sub.get(sub), r = s.raw, [campos, arch, reg] = await Promise.all([camposDe(sub), archivosDe(sub), registroBoe(sub)]);
    const docs = arch.map(a => ({ n: a.nombre, t: a.tipo, l: a.lote && a.lote !== '0' ? String(a.lote) : null, u: a.url, ruta: a.ruta || null, sha: (a.sha256 || '').slice(0, 12), mime: a.tipo_mime, m: corto(a.tipo_mime), b: a.bytes }));
    /* Lo bajado con sesión: si ya está en la lista, le pone su copia y su enlace de Drive; si no, se añade */
    ((reg && reg.archivos) || []).forEach(a => {
      const h = /_([0-9a-f]{12})\.\w+$/.exec(a.nombre || ''), anun = /^BOE-B-\d{4}-\d+/.exec(a.nombre || ''); let d = docs.find(x => x.ruta && x.ruta === a.web_path) || (h && docs.find(x => x.sha && x.sha === h[1])) || (anun && docs.find(x => x.t === 'anuncio' && String(x.n).includes(anun[0])));
      if (!d) { d = { n: a.etiqueta || a.nombre, t: /^image\//.test(a.tipo_mime || '') ? 'foto' : 'documento', l: a.lote ? String(a.lote) : null, u: a.boe_url, mime: a.tipo_mime, m: corto(a.tipo_mime), b: a.bytes }; docs.push(d); }
      d.ruta = d.ruta || a.web_path || null; d.d = a.drive_url || null; d.s = 1; if (!d.u) d.u = a.boe_url;
    });
    const fo = docs.filter(d => d.t === 'foto' && d.ruta).map(d => ({ n: d.n, l: d.l, ruta: d.ruta })); if (fo.length) s.fo = fo; docs.forEach(d => { if (d.t === 'foto' && d.ruta) d.k = s.fo.findIndex(x => x.ruta === d.ruta) + 1; });
    const bienes = {}; s.lotes.forEach(l => l.b.forEach(b => { const q = b.raw; bienes[b.id] = { desc: q.descripcion, rc: q.referencia_catastral, idufir: q.idufir, pos: q.situacion_posesoria, vis: q.visitable, cargas: q.cargas, tit: q.titulo_juridico, ins: q.inscripcion_registral, info: q.informacion_adicional, veh: [q.marca, q.modelo].filter(Boolean).join(' '), mat: q.matricula, compd: q.direccion_comprobacion_detalle, gp: q.url_google_punto || q.url_google_direccion, cat: q.url_catastro }; }));
    const conSesion = reg && reg.campos.length && S.boe.get(sub);
    return { sub, tipo: r.tipo_subasta, leida: conSesion ? S.boe.get(sub).en : r.consultado_utc, sesion: !!conSesion, dirA: r.autoridad_direccion, tel: r.autoridad_telefono, mail: r.autoridad_email, exp: r.cuenta_expediente, forma: r.forma_adjudicacion, anuncio: r.anuncio_boe, bienes, docs, campos: conSesion ? reg.campos.map(q => { const m = / · lote (\S+)$/.exec(q.seccion || ''); return { lote: m ? m[1] : null, sec: String(q.seccion || '').replace(/ · lote \S+$/, ''), et: q.etiqueta, val: q.valor }; }) : campos };
  };
  /* Texto oficial del anuncio, en directo del BOE */
  const anuncios = new Map();
  S.leerAnuncio = id => { if (!anuncios.has(id)) anuncios.set(id, insistir(async () => {
    const r = await fetch('https://www.boe.es/diario_boe/xml.php?id=' + encodeURIComponent(id)); if (!r.ok) throw new Error('BOE ' + r.status);
    const x = new DOMParser().parseFromString(await r.text(), 'application/xml'), t = q => { const e = x.querySelector('metadatos > ' + q); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; }, ps = [...x.querySelectorAll('texto p')].map(p => p.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean); if (!t('identificador') || !ps.length) throw new Error('El BOE no ha dado el texto');
    const u = t('url_pdf'); return { id: t('identificador'), org: S.mayus(t('departamento').toLowerCase()), lugar: t('titulo'), fecha: t('fecha_publicacion'), num: t('diario_numero'), pag: t('pagina_inicial'), url: u ? new URL(u, 'https://www.boe.es').href : null, txt: ps };
  }, 1).catch(e => { anuncios.delete(id); throw e; })); return anuncios.get(id); };

  /* ---------- archivos e imágenes ---------- */
  /* Copia en memoria de lo que se va abriendo (hasta unos 80 MB), para no bajarlo dos veces */
  const blobs = new Map(); let peso = 0;
  S.bajar = ruta => {
    const y = blobs.get(ruta); if (y) { blobs.delete(ruta); blobs.set(ruta, y); return y.p; }
    const x = { p: insistir(() => A.leerBinario(ruta), 1), n: 0, u: null }; blobs.set(ruta, x); x.p.then(b => { x.n = b.size; peso += b.size; for (const [k, v] of blobs) { if (peso < 8e7 || k === ruta) break; if (v.u) URL.revokeObjectURL(v.u); peso -= v.n; blobs.delete(k); } }, () => blobs.delete(ruta)); return x.p;
  };
  S.urlDe = async ruta => { const b = await S.bajar(ruta), x = blobs.get(ruta); if (!x) return URL.createObjectURL(b); return x.u || (x.u = URL.createObjectURL(b)); };
  S.fotoBoe = async (s, i) => { const x = (s.fo || [])[i]; return x ? S.urlDe(x.ruta) : null; };

  /* Fotos aéreas y planos: la copia guardada (unos 300 m de ancho) y, si no la hay, en directo del IGN y del Catastro.
     aerea · plano · 2400 · 800 · 260 (metros que se ven de ancho) */
  const guardadas = new Map(), nombreMapa = (b, capa) => 'sema-mapa-' + b.id + '_' + (capa === 'plano' ? 'catastro' : 'orto') + '.b64.txt';
  const guardada = (b, capa) => { const n = nombreMapa(b, capa); if (!indice.has(n)) return null; if (!guardadas.has(n)) guardadas.set(n, leerTexto(n).then(t => { const bin = atob(t.replace(/[^A-Za-z0-9+/=]/g, '')), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return URL.createObjectURL(new Blob([a], { type: capa === 'plano' ? 'image/png' : 'image/jpeg' })); }).catch(e => { guardadas.delete(n); throw e; })); return guardadas.get(n); };
  const WMS = { orto: 'https://www.ign.es/wms-inspire/pnoa-ma?LAYERS=OI.OrthoimageCoverage&FORMAT=image/jpeg', nombres: 'https://www.ign.es/wms-inspire/ign-base?LAYERS=IGNBaseOrto&FORMAT=image/png&TRANSPARENT=TRUE', plano: 'https://ovc.catastro.meh.es/Cartografia/WMS/ServidorWMS.aspx?LAYERS=Catastro&FORMAT=image/png' };
  const enVivo = (b, que, metros, w, al) => { const la = metros * al / w / 2 / 111320, lo = metros / 2 / (111320 * Math.cos(b.lat * Math.PI / 180)); return WMS[que] + '&SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&STYLES=&SRS=EPSG:4326&WIDTH=' + w + '&HEIGHT=' + al + '&BBOX=' + [b.lon - lo, b.lat - la, b.lon + lo, b.lat + la].map(x => x.toFixed(7)).join(','); };
  S.fotoVivo = (b, capa, ancho) => { const w = ancho || 640, al = Math.round(w * .65625); return capa === 'plano' ? enVivo(b, 'plano', 300, w, al) : enVivo(b, 'orto', capa === 'aerea' ? 300 : +capa, w, al); };
  S.nombresVivo = (b, capa, ancho) => /^\d+$/.test(capa) ? enVivo(b, 'nombres', +capa, ancho || 640, Math.round((ancho || 640) * .65625)) : null;
  S.tieneFoto = b => !!(b && b.lat != null);
  S.foto = async (b, capa) => { capa = capa || 'aerea'; if (!S.tieneFoto(b)) return null; if (capa === 'aerea' || capa === 'plano') { const g = guardada(b, capa); if (g) { try { return await g; } catch (e) { } } } return S.fotoVivo(b, capa); };

  const ver = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { ver.unobserve(e.target); pedir(e.target); } }), { rootMargin: '400px 0px' }) : null;
  const pedir = async im => {
    const caja = im.closest('.foto'), capa = im.dataset.capa || 'aerea', mal = () => { im.onerror = im.onload = null; if (caja) caja.classList.add('sinfoto'); };
    try {
      const boe = capa === 'boe', b = boe ? null : S.inm.get(im.dataset.foto), u = boe ? await S.fotoBoe(S.sub.get(im.dataset.foto), 0) : await S.foto(b, capa); if (!u) return mal();
      let queda = boe ? 0 : capa === 'plano' ? 3 : 1;   // el Catastro corta a veces la conexión sin responder
      im.referrerPolicy = 'no-referrer'; im.onload = () => im.classList.add('lista'); im.onerror = () => { if (queda-- <= 0) return mal(); setTimeout(() => { if (im.isConnected) im.src = S.fotoVivo(b, capa) + '&r=' + queda; }, 1200); }; im.src = u;
      const n = !boe && S.nombresVivo(b, capa); if (n && caja && !S.$('.nombres', caja)) { const z = new Image(); z.className = 'nombres'; z.alt = ''; z.referrerPolicy = 'no-referrer'; z.onload = () => z.classList.add('lista'); z.onerror = () => z.remove(); z.src = n; im.after(z); }
    } catch (e) { mal(); }
  };
  S.cargarFotos = raiz => S.$$('img[data-foto]:not([src])', raiz).forEach(im => ver ? ver.observe(im) : pedir(im));
  /* Foto aérea con su chincheta: el inmueble está en el centro */
  S.fotoHtml = (b, o) => {
    o = o || {}; if (!S.tieneFoto(b)) return S.h`<span class="foto sinfoto ${o.cl || ''}"><span class="sin">${S.i('punto')}<span>Sin ubicación</span></span></span>`;
    return S.h`<span class="foto ${o.cl || ''}"><img data-foto="${b.id}" data-capa="${o.capa || 'aerea'}" alt="${o.alt == null ? 'Vista aérea de ' + (b.dir || b.mun || 'la zona') : o.alt}" width="576" height="378" decoding="async"><span class="chincheta${o.oro ? ' oro' : ''}" aria-hidden="true"></span><span class="sin">${S.i('foto')}<span>Sin imagen</span></span></span>`;
  };
  S.fotoSub = (s, o) => S.fotoHtml(S.vivos(s).find(b => b.f) || S.vivos(s)[0], o);

  /* ---------- Mis pujas: proforma, tablas, comentarios y archivos ---------- */
  S.misPujas = () => [...S.mis.values()].filter(p => S.lote.has(p.id)).sort((a, b) => S.porCierre(S.lote.get(a.id).s, S.lote.get(b.id).s));
  S.miPuja = id => S.mis.get(id) || null;
  /* Archivada no cuenta como «tuya» */
  S.pujaViva = id => { const p = S.mis.get(id); return p && p.estado !== 'archivada' ? p : null; };
  S.sesionBoe = sub => S.boe.get(sub) || null;
  /* Lo que se sigue: en revisión o con puja preparada */
  S.mia = s => S.inmRev(s).length > 0 || s.lotes.some(l => S.pujaViva(l.id));
  S.inmRev = s => s.inm.filter(b => S.marca(b) === 'rev');

  /* Mesa de trabajo de una puja: copia que se guarda sola al dejar de escribir y no pisa lo que haya guardado otra persona.
     Una puja nueva no entra en Mis pujas hasta que se escribe algo en ella (en la base no se pueden borrar, solo archivar) */
  const copia = x => JSON.parse(JSON.stringify(x));
  S.mesa = (id, alDecir) => {
    const l = S.lote.get(id), m = S.mis.get(id), D = { id, nueva: !m, version: m ? m.version : 0, estado: m ? m.estado : 'a_punto', proforma: copia((m && m.proforma) || S.proformaNueva()), tablas: copia((m && m.tablas) || []), sucio: false, conflicto: false, fase: '' };
    D.proforma.filas = D.proforma.filas || []; let t = null, ahora = null; const decir = (f, e) => { D.fase = f; D.error = e || null; if (alDecir) alDecir(D); };
    D.crear = async () => {
      if (!D.nueva) return; await insistir(() => E.ponerEstado({ id, sub: l.s.sub, lote: l.l }, D.estado)); D.nueva = false;
      if (!S.mis.has(id)) S.mis.set(id, { id, sub: l.s.sub, lote: l.l, estado: D.estado, version: 0, creada: new Date().toISOString(), proforma: null, tablas: [], nc: 0, na: 0 }); S.emitir('pujas', id);
      const bs = l.b.filter(b => !b.c && S.marca(b) !== 'rev'); if (bs.length) S.marcar(bs, 'rev', false); S.aviso('Guardada en Mis pujas');
    };
    D.guardar = async () => {
      clearTimeout(t); if (ahora) return ahora; if (!D.sucio || D.conflicto || !S.editor) return;
      ahora = (async () => {
        D.sucio = false; decir('guardando'); let fallo = null;
        try { await D.crear(); const datos = copia({ proforma: D.proforma, tablas: D.tablas }), v = await insistir(() => E.guardarDatos(id, datos, D.version)); if (v == null) { D.conflicto = D.sucio = true; } else { D.version = v; const x = S.mis.get(id); if (x) Object.assign(x, datos, { version: v }); S.emitir('pujas', id); } } catch (e) { D.sucio = true; fallo = e; }
        ahora = null; decir(D.conflicto ? 'conflicto' : fallo ? 'error' : D.sucio ? 'pendiente' : 'guardado', fallo); if (D.sucio && !D.conflicto) { clearTimeout(t); t = setTimeout(D.guardar, fallo ? 8000 : 300); }
      })(); return ahora;
    };
    D.cambio = () => { if (!S.editor) return; D.sucio = true; if (D.conflicto) return; decir('pendiente'); clearTimeout(t); t = setTimeout(D.guardar, 900); };
    D.ponerEstado = async e => { const antes = D.estado; D.estado = e; try { if (D.nueva) await D.crear(); else await insistir(() => E.ponerEstado({ id, sub: l.s.sub, lote: l.l }, e)); const x = S.mis.get(id); if (x) x.estado = e; S.emitir('pujas', id); return true; } catch (x) { D.estado = antes; S.aviso('No se ha podido guardar el estado', { icono: 'alerta' }); return false; } };
    /* ¿Ha guardado otra persona una versión más nueva? */
    D.vieja = () => { const x = S.mis.get(id); return !!x && x.version > D.version && !ahora; };
    return D;
  };
  S.E = E;
  S.firmar = async n => { n = String(n || '').trim().replace(/\s+/g, ' '); if (n.length < 2) throw new Error('Escribe tu nombre'); await E.ponerNombre(n); S.yo = Object.assign({}, S.yo, { nombre: n }); S.emitir('yo'); S.leerEquipo().catch(() => { }); };
})(window.S);
