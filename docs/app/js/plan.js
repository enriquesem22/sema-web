/* Datos y cuentas de la Pizarra: planes por fases, con quién hace cada paso y para cuándo.
   Tablas y reglas en supabase/migrations/…_pizarra.sql. Cada pizarra la ven solo sus personas y quien edita.
   Sin supabaseUrl (modo local) se guarda en el navegador, para probar. */
(function (S) {
  'use strict';
  const A = window.SEMA_ALMACEN, sb = A.cliente || null;
  const TABLAS = { pizarras: 'pizarras', personas: 'pizarra_personas', fases: 'pizarra_fases', pasos: 'pizarra_pasos' };
  /* Días sin moverse a partir de los que un paso que ya toca sale como parado */
  S.DIAS_PARADO = 7;
  S.ESTADOS_PASO = [['pendiente', 'Por hacer'], ['en_marcha', 'En marcha'], ['esperando', 'Esperando'], ['hecho', 'Hecho']];

  /* ---------- leer y guardar ---------- */
  const enNavegador = () => {
    const CLAVE = 'sema-web-pizarra', leer = () => Object.assign({ pizarras: [], personas: [], fases: [], pasos: [] }, JSON.parse(localStorage.getItem(CLAVE) || '{}'));
    const con = f => { const d = leer(), r = f(d); localStorage.setItem(CLAVE, JSON.stringify(d)); return r; }, ahora = () => new Date().toISOString();
    const NUEVO = { pizarras: { objetivo: '', archivada: false }, personas: {}, fases: { tras: [], precios: null }, pasos: { nota: '', estado: 'pendiente', responsable: null, responsable_texto: null, fecha: null, hecho_en: null, hecho_por: null } };
    const firma = (x, c) => { if (c.estado) Object.assign(x, c.estado === 'hecho' ? { hecho_en: ahora(), hecho_por: S.yo.id } : { hecho_en: null, hecho_por: null }); return x; };
    return {
      leer: async () => leer(),
      crear: async (t, f) => con(d => { const x = firma(Object.assign({ id: crypto.randomUUID(), creada: ahora(), movido: ahora() }, NUEVO[t], f), f); d[t].push(x); return x; }),
      cambiar: async (t, id, c) => con(d => { const x = d[t].find(y => y.id === id); Object.assign(x, c); if ('orden' in c === false) x.movido = ahora(); return firma(x, c); }),
      borrar: async (t, q) => con(d => {
        d[t] = d[t].filter(x => !Object.keys(q).every(k => x[k] === q[k])); if (t !== 'fases') return;
        d.pasos = d.pasos.filter(x => x.fase_id !== q.id); d.fases.forEach(f => { f.tras = f.tras.filter(x => x !== q.id); });
      }),
      oir: () => { }
    };
  };
  const enSupabase = () => {
    const pide = async q => { const r = await q; if (r.error) { const e = new Error(r.error.message || String(r.error)); e.codigo = r.error.code || ''; throw e; } return r.data; };
    const una = xs => { if (!xs || !xs.length) throw new Error('no tienes permiso o ya no existe'); return xs[0]; };
    return {
      leer: async () => { const ks = Object.keys(TABLAS), ds = await Promise.all(ks.map(k => pide(sb.from(TABLAS[k]).select('*')))); return Object.fromEntries(ks.map((k, i) => [k, ds[i]])); },
      crear: async (t, f) => una(await pide(sb.from(TABLAS[t]).insert(f).select())),
      cambiar: async (t, id, c) => una(await pide(sb.from(TABLAS[t]).update(c).eq('id', id).select())),
      borrar: async (t, q) => una(await pide(sb.from(TABLAS[t]).delete().match(q).select())),
      oir: f => { const c = sb.channel('pizarra-cambios'); Object.values(TABLAS).forEach(t => c.on('postgres_changes', { event: '*', schema: 'public', table: t }, f)); c.subscribe(); }
    };
  };
  const P = sb ? enSupabase() : enNavegador();
  let D = { pizarras: [], personas: [], fases: [], pasos: [] }, oyendo = false, guardando = 0, pedida = 0, saltada = false;

  /* Vuelve a leer y avisa solo si algo ha cambiado. Lo que se lee mientras se guarda, o llega tarde, no pisa lo de la pantalla */
  S.leerPizarras = async () => {
    const n = ++pedida, d = await P.leer(); if (!oyendo) { oyendo = true; P.oir(S.esperar(() => S.leerPizarras().catch(() => { }), 400)); }
    if (guardando) { saltada = true; return; } if (n !== pedida) return; const orden = x => JSON.stringify(Object.values(x).map(t => t.map(f => JSON.stringify(f)).sort()));
    const nuevo = orden(d) !== orden(D); D = d; if (nuevo) S.emitir('pizarra');
  };
  const guardar = async (que, hacer) => {
    guardando++; let mal = null; try { return await hacer(); } catch (e) { mal = e; if (window.console) console.error('[pizarra]', e); return null; }
    finally { guardando--; if (mal) S.aviso('No se ha podido ' + que + ': ' + mal.message, { icono: 'alerta', ms: 9000 }); if (mal || (saltada && !guardando)) { saltada = false; S.leerPizarras().catch(() => { }); } S.emitir('pizarra'); }
  };
  /* Se ve al momento y se guarda detrás; si no se puede guardar, vuelve a lo que hay en la base y lo dice */
  S.pizarraCrear = (t, f) => guardar('añadir', async () => { const x = await P.crear(t, f); D[t].push(x); return x; });
  S.pizarraCambiar = (t, id, c) => { const x = D[t].find(y => y.id === id); if (!x) return Promise.resolve(null); Object.assign(x, c); S.emitir('pizarra'); return guardar('guardar', async () => Object.assign(x, await P.cambiar(t, id, c))).then(r => { if (r && c.responsable) S.leerPizarras().catch(() => { }); return r; }); };   // al dar un paso, la base añade a esa persona a la pizarra
  S.pizarraBorrar = (t, q) => guardar('borrar', async () => { await P.borrar(t, q); const d = await P.leer(); D = d; return true; });

  /* ---------- cuentas ---------- */
  const DIA = 864e5, medio = d => d + 'T12:00:00', porOrden = (a, b) => a.orden - b.orden || (a.creada || a.creado || '').localeCompare(b.creada || b.creado || '');
  S.sumaDias = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DIA).toISOString().slice(0, 10);

  /* Una pizarra con sus fases en columnas: cada una va detrás de la última que tiene que acabar antes */
  S.armarPizarra = (p, d) => {
    const fases = d.fases.filter(f => f.pizarra_id === p.id).sort(porOrden).map(f => Object.assign({}, f, { pasos: d.pasos.filter(x => x.fase_id === f.id).sort(porOrden) }));
    const de = new Map(fases.map(f => [f.id, f])); fases.forEach(f => { f.antes = (f.tras || []).map(x => de.get(x)).filter(Boolean); f.hecha = f.pasos.length > 0 && f.pasos.every(x => x.estado === 'hecho'); });
    const nivel = (f, camino) => f.nivel != null ? f.nivel : camino.includes(f) ? 0 : (f.nivel = f.antes.length ? 1 + Math.max(...f.antes.map(x => nivel(x, camino.concat(f)))) : 0);
    fases.forEach(f => { nivel(f, []); f.abierta = f.antes.every(x => x.hecha); });
    const pasos = [].concat(...fases.map(f => f.pasos)), z = Object.assign({}, p, { fases, pasos, hechos: pasos.filter(x => x.estado === 'hecho').length, personas: d.personas.filter(x => x.pizarra_id === p.id).map(x => x.user_id) });
    z.columnas = []; fases.forEach(f => { (z.columnas[f.nivel] = z.columnas[f.nivel] || []).push(f); }); z.columnas = z.columnas.filter(Boolean); return z;
  };
  /* Todas las fases que dependen de una: no pueden ir antes que ella */
  S.fasesDetras = (z, id) => { const r = new Set([id]); for (let n = -1; n !== r.size;) { n = r.size; z.fases.forEach(f => { if (f.antes.some(x => r.has(x.id))) r.add(f.id); }); } return r; };

  /* Calendario de precios de una venta. aplicadas: cuántas bajadas se han hecho ya; las cuentas salen solo de lo escrito */
  const TOPE = 24;
  S.planPrecios = x => {
    if (!x || !(x.entrada > 0) || !x.desde) return null; const fs = [{ n: 0, fecha: x.desde, precio: x.entrada }]; let corta = false;
    if (x.cada > 0 && x.baja > 0) for (let n = 1; ; n++) {
      let p = Math.round(x.unidad === 'eur' ? fs[n - 1].precio - x.baja : fs[n - 1].precio * (1 - x.baja / 100)); const suelo = x.minimo > 0 ? x.minimo : 0;
      if (p <= suelo) { if (!suelo || fs[n - 1].precio <= suelo) break; p = suelo; } if (n > TOPE) { corta = true; break; }
      fs.push({ n, fecha: S.sumaDias(x.desde, n * x.cada), precio: p }); if (p === suelo) break;
    }
    const hoy = S.diaIso(S.ahora()), i = Math.min(x.aplicadas || 0, fs.length - 1), debidas = fs.filter(f => f.n > i && f.fecha <= hoy);
    return { filas: fs, corta, actual: fs[i], sigue: fs[i + 1] || null, toca: debidas.pop() || null, haSalido: x.desde <= hoy };
  };

  /* Lo que toca ahora: el primer paso sin hacer de cada fase abierta, lo que ya esté empezado y las bajadas de precio que han llegado.
     Un paso está parado si se le ha pasado la fecha o si lleva días sin moverse desde que le tocó */
  S.tocaAhora = z => {
    const out = [], hoy = S.diaIso(S.ahora());
    z.fases.filter(f => !f.hecha).forEach(f => {
      const primero = f.abierta ? f.pasos.find(x => x.estado !== 'hecho') : null, pr = f.abierta && S.planPrecios(f.precios);
      if (pr && pr.toca) out.push({ tipo: 'precio', z, f, pr, parado: true, desde: pr.toca.fecha });
      f.pasos.filter(x => x === primero || x.estado === 'en_marcha' || x.estado === 'esperando').forEach(x => {
        const previos = f.pasos.slice(0, f.pasos.indexOf(x)).concat(...f.antes.map(a => a.pasos)).map(y => y.hecho_en).filter(Boolean);
        const desde = previos.concat(x.movido).reduce((a, b) => Date.parse(a) > Date.parse(b) ? a : b), dias = Math.max(0, -S.diasHasta(desde)), vencido = !!x.fecha && x.fecha < hoy;
        out.push({ tipo: 'paso', z, f, x, dias, vencido, parado: vencido || dias >= S.DIAS_PARADO, desde });
      });
    });
    return out.sort((a, b) => (b.parado ? 1 : 0) - (a.parado ? 1 : 0));
  };

  S.pizarras = () => D.pizarras.filter(p => !p.archivada).sort((a, b) => (a.creada || '').localeCompare(b.creada || '')).map(p => S.armarPizarra(p, D));
  S.pizarrasArchivadas = () => D.pizarras.filter(p => p.archivada);
  S.pizarra = id => { const p = D.pizarras.find(x => x.id === id); return p ? S.armarPizarra(p, D) : null; };
  S.pasoSuelto = id => D.pasos.find(x => x.id === id) || null;
  S.esMio = x => !!x.responsable && x.responsable === S.yo.id;
  S.puedeMarcar = x => S.editor || S.esMio(x);
  S.quien = x => { if (x.responsable) { const p = S.equipo.find(y => y.user_id === x.responsable); return p ? p.nombre : x.responsable === S.yo.id ? S.yo.nombre || 'Tú' : 'Alguien del equipo'; } return x.responsable_texto || null; };
  /* Para el menú y para Hoy: quien edita ve todo lo que toca; los demás, lo suyo */
  S.tocaEnTotal = () => [].concat(...S.pizarras().map(S.tocaAhora)).filter(t => S.editor || (t.x && S.esMio(t.x)));
  S.tocaAMi = () => [].concat(...S.pizarras().map(S.tocaAhora)).filter(t => t.x && S.esMio(t.x)).length;
  S.fechaPaso = d => S.diaRel(medio(d)) || 'el ' + S.semana(medio(d)) + ' ' + S.fecha(medio(d));
})(window.S);
