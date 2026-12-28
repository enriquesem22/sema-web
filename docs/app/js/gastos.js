/* Gastos: lo que se ha pagado de cada subasta y quién lo ha pagado. La misma lista sale en la página, en la ficha y en cada puja.
   Tabla y reglas en supabase/migrations/…_gastos.sql: los ve y los apunta cualquiera con sesión; los cambia quien lo apuntó o quien
   edita. Van aparte de los números de la puja. Sin supabaseUrl (modo local) se guardan en el navegador, para probar. */
(function (S) {
  'use strict';
  const h = S.h, sb = window.SEMA_ALMACEN.cliente || null, medio = d => d + 'T12:00:00';

  /* ---------- leer y guardar ---------- */
  const enNavegador = () => {
    const CLAVE = 'sema-web-gastos', leer = () => JSON.parse(localStorage.getItem(CLAVE) || '[]'), poner = xs => localStorage.setItem(CLAVE, JSON.stringify(xs));
    return {
      leer: async () => leer(),
      crear: async f => { const x = Object.assign({ id: crypto.randomUUID(), autor: S.yo.id, creado: new Date().toISOString() }, f); poner(leer().concat(x)); return x; },
      cambiar: async (id, c) => { const xs = leer(), x = Object.assign(xs.find(y => y.id === id), c); poner(xs); return x; },
      borrar: async id => poner(leer().filter(x => x.id !== id)),
      oir: () => { }
    };
  };
  const enSupabase = () => {
    const pide = async q => { const r = await q; if (r.error) { const e = new Error(r.error.message || String(r.error)); e.codigo = r.error.code || ''; throw e; } return r.data; };
    const una = xs => { if (!xs || !xs.length) throw new Error('no tienes permiso o ya no existe'); return xs[0]; };
    return {
      leer: async () => { const xs = []; for (;;) { const d = await pide(sb.from('gastos').select('*').order('creado').order('id').range(xs.length, xs.length + 999)); xs.push(...d); if (d.length < 1000) return xs; } },
      crear: async f => una(await pide(sb.from('gastos').insert(f).select())),
      cambiar: async (id, c) => una(await pide(sb.from('gastos').update(c).eq('id', id).select())),
      borrar: async id => una(await pide(sb.from('gastos').delete().eq('id', id).select())),
      oir: f => { sb.channel('gastos-cambios').on('postgres_changes', { event: '*', schema: 'public', table: 'gastos' }, f).subscribe(); }
    };
  };
  const P = sb ? enSupabase() : enNavegador();
  let G = [], oyendo = false, pedida = 0;

  /* Solo vale la última lectura pedida: una más lenta no pisa lo que se acaba de guardar */
  S.leerGastos = async () => {
    const n = ++pedida, d = await P.leer(); if (!oyendo) { oyendo = true; P.oir(S.esperar(() => S.leerGastos().catch(() => { }), 400)); }
    if (n !== pedida || JSON.stringify(d) === JSON.stringify(G)) return; G = d; S.emitir('gastos');
  };
  const guardar = async (que, hecho, hacer) => {
    try { await hacer(); pedida++; S.emitir('gastos'); S.aviso(hecho, { icono: 'ok' }); return true; }
    catch (e) { if (window.console) console.error('[gastos]', e); S.aviso('No se ha podido ' + que + ': ' + (/fetch|network|load failed/i.test(e.message) ? 'no hay conexión con la base de datos' : e.message), { icono: 'alerta', ms: 9000 }); return false; }
    finally { S.leerGastos().catch(() => { }); }
  };
  const crear = f => guardar('apuntar', 'Gasto apuntado', async () => { G = G.concat(await P.crear(f)); });
  const cambiar = (id, c) => guardar('guardar', 'Gasto cambiado', async () => { const x = await P.cambiar(id, c); G = G.map(g => g.id === id ? x : g); });
  const borrar = id => guardar('borrar', 'Gasto borrado', async () => { await P.borrar(id); G = G.filter(g => g.id !== id); });

  /* ---------- cuentas ---------- */
  const porFecha = (a, b) => b.fecha.localeCompare(a.fecha) || b.creado.localeCompare(a.creado), quien = g => S.quien({ responsable: g.pagado_por, responsable_texto: g.pagado_por_texto });
  /* Los de una subasta; con lote, los suyos y los que son de toda la subasta */
  S.gastosDe = (sub, lote) => G.filter(g => g.sub === sub && (!lote || !g.lote || g.lote === lote)).sort(porFecha);
  S.sumaGastos = xs => Math.round(xs.reduce((t, g) => t + g.importe * 100, 0)) / 100;
  S.porPagador = xs => {
    const m = new Map(); xs.forEach(g => { const k = g.pagado_por || S.norm(g.pagado_por_texto); if (!m.has(k)) m.set(k, []); m.get(k).push(g); });
    return [...m.values()].map(ys => ({ quien: quien(ys[0]), n: ys.length, t: S.sumaGastos(ys) })).sort((a, b) => b.t - a.t);
  };
  /* De qué puede ser un gasto: de toda la subasta, de un lote o de un inmueble. Si solo hay uno, no hay nada que elegir */
  S.partesDe = s => {
    const xs = [], vs = s && s.lotes.length > 1; if (!s) return xs;
    s.lotes.forEach(l => {
      const bs = l.b.filter(b => !b.c); if (vs && bs.length) xs.push({ lote: l.l, bien: null, t: 'Lote ' + l.l + ': ' + S.minus(S.tituloLote(l)) });
      if (bs.length > 1) bs.forEach(b => xs.push({ lote: l.l, bien: String(b.raw.bien), t: S.tipo(b.t) + (b.dir ? ', ' + b.dir : '') + (vs ? ' (lote ' + l.l + ')' : '') }));
    });
    return xs.length > 1 ? [{ lote: null, bien: null, t: 'Toda la subasta' }].concat(xs) : [];
  };
  const parteDe = (ps, g) => Math.max(0, ps.findIndex(p => p.lote === (g.lote || null) && p.bien === (g.bien || null)));

  /* ---------- la lista de una subasta ---------- */
  const dia = d => d.slice(0, 4) === S.diaIso(S.ahora()).slice(0, 4) ? S.fecha(medio(d)) : S.fechaAnio(medio(d));
  const fila = (g, ps) => {
    const dentro = h`<span><b>${g.concepto}</b><small>${ps.length ? ps[parteDe(ps, g)].t + '. ' : ''}Pagado por ${quien(g)}, ${dia(g.fecha)}</small></span><b class="cif">${S.eur2(g.importe)}</b>`;
    return h`<li>${S.editor || g.autor === S.yo.id ? h`<button type="button" data-gasto="${g.id}" title="Cambiar o borrar">${dentro}${S.i('lapiz')}</button>` : h`<div>${dentro}</div>`}</li>`;
  };
  S.gastosHtml = (sub, lote, enPagina) => {
    const xs = S.gastosDe(sub, lote), ps = S.partesDe(S.sub.get(sub)), pp = S.porPagador(xs);
    return h`<div class="gas-c">${xs.length ? h`<ul class="gas">${xs.map(g => fila(g, ps))}</ul><dl class="gas-t">${pp.length > 1 ? pp.map(p => h`<div><dt>${p.quien}</dt><dd class="cif">${S.eur2(p.t)}</dd></div>`) : ''}<div class="gas-s"><dt>Total</dt><dd class="cif">${S.eur2(S.sumaGastos(xs))}</dd></div></dl>` : h`<p class="gris">Apunta aquí lo que vayáis pagando de esta subasta, como la nota simple, y quién lo ha pagado.</p>`}<p><button type="button" class="${enPagina ? 'b-texto' : 'b'}" data-gasto-en="${sub}" data-gasto-lote="${lote || ''}">${enPagina ? 'Añadir otro' : h`${S.i('acercar')}Añadir un gasto`}</button></p></div>`;
  };

  /* ---------- apuntar y cambiar ---------- */
  const TIPICOS = ['Nota simple', 'Certificación de cargas', 'Tasación', 'Abogado', 'Procurador', 'Notaría', 'Registro de la Propiedad', 'Gestoría', 'ITP', 'Comunidad', 'IBI', 'Cerrajero', 'Reforma', 'Desplazamiento'];
  /* Desde la página se elige entre las que se siguen y las que ya tienen gastos. En las demás se apunta desde su ficha */
  const elegibles = () => {
    const con = new Set(G.map(g => g.sub)), puja = s => s.lotes.some(l => S.pujaViva(l.id)), rev = s => !puja(s) && S.mia(s);
    const xs = S.subs.slice().sort((a, b) => S.viva(b) - S.viva(a) || (S.viva(a) ? S.porCierre(a, b) : b.fcT - a.fcT));
    return [['Mis pujas', xs.filter(puja)], ['En revisión', xs.filter(rev)], ['Otras con gastos', xs.filter(s => con.has(s.sub) && !puja(s) && !rev(s))]].filter(x => x[1].length);
  };
  const ventanaGasto = (g, sub, lote) => {
    const grupos = sub ? [] : elegibles(), marca = si => si ? S.crudo('selected') : ''; if (!sub && !grupos.length) return S.aviso('Pon antes una subasta en revisión, o apúntalo desde su ficha');
    const gente = S.equipo.some(p => p.user_id === S.yo.id) ? S.equipo : [{ user_id: S.yo.id, nombre: S.yo.nombre || 'Tú' }].concat(S.equipo), paga = g ? g.pagado_por : S.yo.id;
    let ps = []; const pintarDe = (caja, x) => { ps = S.partesDe(S.sub.get(x)); const i = parteDe(ps, g || { lote }); S.pon(caja, ps.length ? h`<label class="campo"><span>De qué es</span><select class="in" name="d">${ps.map((p, k) => h`<option value="${k}" ${marca(k === i)}>${p.t}</option>`)}</select></label>` : ''); caja.hidden = !ps.length; };
    const { v, f } = S.formulario({
      titulo: g ? 'Cambiar el gasto' : 'Añadir un gasto', izq: g ? h`<button type="button" class="b izq" data-borrar>Borrar</button>` : '',
      cuerpo: h`${sub ? '' : h`<div><label class="campo"><span>Subasta</span><select class="in" name="s"><option value="">Elige una</option>${grupos.map(([t, ss]) => h`<optgroup label="${t}">${ss.map(s => h`<option value="${s.sub}">${S.titulo(s)}, ${S.direccion(s)}</option>`)}</optgroup>`)}</select></label><p class="nota">Si no sale aquí, ábrela y apúntalo en su pestaña «Gastos».</p></div>`}<div data-de hidden></div>
        <label class="campo"><span>Qué se ha pagado</span><input class="in" name="c" maxlength="120" list="gastos-tipicos" autocomplete="off" placeholder="Por ejemplo, la nota simple" value="${g ? g.concepto : ''}" ${!g && sub ? S.crudo('autofocus') : ''}></label><datalist id="gastos-tipicos">${[...new Set(TIPICOS.concat(G.map(x => x.concepto)))].map(t => h`<option value="${t}"></option>`)}</datalist>
        <div class="pz-2 gas-2"><label class="campo"><span>Importe</span><span class="uni"><input class="in cif" name="i" inputmode="decimal" autocomplete="off" value="${g ? S.eur2(g.importe).replace(/\s*€/, '') : ''}"><i>€</i></span></label><label class="campo"><span>Día</span><input class="in" type="date" name="f" value="${g ? g.fecha : S.diaIso(S.ahora())}"></label></div>
        <label class="campo"><span>Quién lo ha pagado</span><select class="in" name="q">${gente.map(p => h`<option value="${p.user_id}" ${marca(p.user_id === paga)}>${p.nombre}</option>`)}<option value="otra" ${marca(g && g.pagado_por_texto)}>Otra persona…</option></select></label>
        <label class="campo" data-otra ${g && g.pagado_por_texto ? '' : S.crudo('hidden')}><span>Nombre</span><input class="in" name="qt" maxlength="60" autocomplete="off" value="${g && g.pagado_por_texto || ''}"></label>
        ${g ? h`<p class="nota">Lo apuntó ${S.quien({ responsable: g.autor })} el ${S.fechaHora(g.creado)}.</p>` : ''}`
    }, f => {
      const en = sub || f.s.value, q = f.q.value, p = ps[f.d ? f.d.value : 0]; if (!en) throw new Error('Elige la subasta');
      const c = { concepto: S.obligado(f.c.value, 'Escribe qué se ha pagado'), importe: Math.round((S.leerNum(f.i.value) || 0) * 100) / 100, fecha: f.f.value, pagado_por: q === 'otra' ? null : q };
      if (!(c.importe > 0)) throw new Error('Escribe cuánto se ha pagado'); if (!c.fecha) throw new Error('Elige el día');
      c.pagado_por_texto = q === 'otra' ? S.obligado(f.qt.value, 'Escribe quién lo ha pagado') : null; if (p) Object.assign(c, { lote: p.lote, bien: p.bien });
      return () => g ? cambiar(g.id, c) : crear(Object.assign({ sub: en }, c));
    });
    const de = S.$('[data-de]', f); pintarDe(de, sub); if (f.s) f.s.addEventListener('change', () => pintarDe(de, f.s.value));
    f.q.addEventListener('change', () => { const si = f.q.value === 'otra'; S.$('[data-otra]', f).hidden = !si; if (si) f.qt.focus(); });
    if (g) S.$('[data-borrar]', v.el).addEventListener('click', async () => { if (await S.confirmar({ titulo: 'Borrar el gasto', texto: '«' + g.concepto + '», de ' + S.eur2(g.importe) + ', se borra para todo el equipo y no se puede recuperar.', si: 'Borrar', peligro: true }) && await borrar(g.id)) v.cerrar(); });
  };
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-gasto-en]'), b = e.target.closest('[data-gasto]'); if (a) return ventanaGasto(null, a.dataset.gastoEn || null, a.dataset.gastoLote || null);
    const g = b && G.find(x => x.id === b.dataset.gasto); if (g) ventanaGasto(g, g.sub);
  });

  /* ---------- la página: todos, con lo que ha pagado cada uno ---------- */
  let el = null;
  const seccion = sub => { const s = S.sub.get(sub); return h`<section class="sec"><div class="sec-c"><h2>${s ? h`<a href="#ficha-${sub}" data-ficha="${sub}">${S.titulo(s)}</a>` : sub}</h2>${s ? h`<p>${S.direccion(s)}</p>` : ''}</div>${S.gastosHtml(sub, null, true)}</section>`; };
  const pintar = () => {
    if (!el) return; const subs = [...new Set(G.slice().sort(porFecha).map(g => g.sub))], n = G.length;
    S.pon(el, h`<header class="cab"><div class="cab-t"><h1>Gastos</h1>${n ? h`<p>${S.varios(n, 'gasto', 'gastos')} en ${S.varios(subs.length, 'subasta', 'subastas')}</p>` : ''}</div>${n ? h`<div class="cab-b"><button type="button" class="b b-fuerte" data-gasto-en="">${S.i('acercar')}Añadir un gasto</button></div>` : ''}</header>
      ${n ? h`<dl class="kp gas-k"><div><dt>Total</dt><dd class="cif">${S.eur2(S.sumaGastos(G))}</dd></div>${S.porPagador(G).map(p => h`<div><dt>${p.quien}</dt><dd class="cif">${S.eur2(p.t)}</dd><dd>${S.varios(p.n, 'gasto', 'gastos')}</dd></div>`)}</dl>${subs.map(seccion)}` : h`<div class="vacio"><h3>Todavía no hay gastos</h3><p>Apunta lo que vayáis pagando de cada subasta, como una nota simple, y quién lo ha pagado.</p><button type="button" class="b b-fuerte" data-gasto-en="">Añadir el primero</button></div>`}`);
  };
  S.paginas.gastos = { t: 'Gastos', pintar(m) { el = m; pintar(); }, marcas() { pintar(); }, pujas() { pintar(); }, gastos() { pintar(); }, salir() { el = null; } };
})(window.S);
