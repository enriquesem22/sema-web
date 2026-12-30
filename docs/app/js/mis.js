/* Mis pujas: la lista y, al abrir una, su mesa de trabajo (números, tablas, archivos y comentarios). */
(function (S) {
  'use strict';
  const h = S.h, red2 = n => Math.round(n * 100) / 100;

  /* ---------- cuentas: las mismas fórmulas que la versión anterior ---------- */
  const BLOQUES = [['compra', 'Compra', 'Total compra'], ['obra', 'Obra', 'Total obra'], ['venta', 'Venta', 'Venta neta'], ['alquiler', 'Alquiler, al año', 'Renta neta anual']];
  /* ITP: se escribe el tipo que se aplica, en %, y el importe sale de la puja. Uno que se guardó en euros pasa a % al pulsar su «€» */
  const esItp = f => f.bloque === 'compra' && /\bITP\b/i.test(f.concepto || '');
  S.proformaNueva = () => { let n = 0; const f = (bloque, concepto, unidad, fija) => ({ id: fija || 'c' + (++n), bloque, concepto, unidad, valor: null, fija: fija ? 1 : 0 }); return { objetivo: null, filas: [f('compra', 'Puja prevista', 'eur', 'puja'), f('compra', 'ITP', 'pct'), f('compra', 'Notaría, registro y gestoría', 'eur'), f('compra', 'Cargas anteriores que subsisten', 'eur'), f('compra', 'Deudas de comunidad e IBI', 'eur'), f('compra', 'Abogado y procurador', 'eur'), f('compra', 'Toma de posesión', 'eur'), f('obra', 'Reforma', 'eur'), f('obra', 'Proyecto y licencias', 'eur'), f('obra', 'Imprevistos', 'pct'), f('venta', 'Precio de venta', 'eur', 'venta'), f('venta', 'Comisión de venta', 'pct'), f('venta', 'Plusvalía municipal', 'eur'), f('alquiler', 'Renta mensual', 'eur', 'renta'), f('alquiler', 'Comunidad, IBI y seguro', 'eur'), f('alquiler', 'Gestión y meses vacíos', 'pct')] }; };
  S.calcular = pf => {
    const v = id => { const f = pf.filas.find(x => x.id === id); return f ? f.valor : null; }, suma = (b, u) => pf.filas.reduce((t, f) => t + (f.bloque === b && !f.fija && f.unidad === u ? f.valor || 0 : 0), 0);
    const P = v('puja'), V = v('venta'), R = v('renta'), cE = suma('compra', 'eur'), cP = suma('compra', 'pct') / 100, oE = suma('obra', 'eur'), oP = suma('obra', 'pct') / 100;
    const base = { compra: P, obra: oE, venta: V, alquiler: R == null ? null : R * 12 }, c = { base };
    c.obra = oE * (1 + oP); c.con = x => x == null ? null : x + cE + cP * x + c.obra; c.compra = P == null ? null : P + cE + cP * P; c.inversion = c.con(P);
    c.venta = V == null ? null : V - suma('venta', 'eur') - V * suma('venta', 'pct') / 100;
    c.alquiler = base.alquiler == null ? null : base.alquiler - suma('alquiler', 'eur') - base.alquiler * suma('alquiler', 'pct') / 100;
    c.beneficio = c.venta == null || c.inversion == null ? null : c.venta - c.inversion;
    const sobre = x => x == null || !c.inversion ? null : x / c.inversion * 100; c.roi = sobre(c.beneficio); c.bruta = sobre(base.alquiler); c.neta = sobre(c.alquiler);
    /* Puja máxima: de lo que se puede invertir para llegar al objetivo se quitan obra y gastos fijos, y se reparte entre 1 + gastos en % */
    const hasta = inv => (inv - c.obra - cE) / (1 + cP); c.limites = [];
    if (c.venta != null && pf.objetivo != null) c.limites.push({ por: 'venta', inversion: c.venta / (1 + pf.objetivo / 100) });
    if (c.alquiler != null && pf.objetivo_alq) c.limites.push({ por: 'alquiler', inversion: c.alquiler / (pf.objetivo_alq / 100) });
    c.limites.forEach(l => { l.puja = hasta(l.inversion); }); c.manda = c.limites.slice().sort((a, b) => a.puja - b.puja)[0] || null;
    c.maxima = c.manda ? Math.floor(c.manda.puja * (c.manda.puja > 0 ? 1 - Math.min(pf.margen || 0, 100) / 100 : 1)) : null;
    /* Qué queda si te la adjudican por x */
    c.si = x => { const inv = c.con(x); return x == null ? null : { inv, ben: c.venta == null ? null : c.venta - inv, roi: c.venta == null || !inv ? null : (c.venta - inv) / inv * 100, neta: c.alquiler == null || !inv ? null : c.alquiler / inv * 100 }; };
    c.importe = f => f.valor == null ? null : f.id === 'renta' ? f.valor * 12 : f.unidad === 'eur' ? f.valor : base[f.bloque] == null ? null : base[f.bloque] * f.valor / 100;
    return c;
  };
  /* Una puja recién añadida aún no tiene proforma: cuenta como una vacía */
  S.cuentas = m => S.calcular((m.proforma && m.proforma.filas) ? m.proforma : S.proformaNueva());
  S.situacion = (c, u) => {
    if (!c || c.maxima == null || c.maxima < 0 || u.imp == null) return null; const d = red2(c.maxima - u.imp);
    return d > 0 ? { d, corto: 'Te quedan ' + S.eur(d) + ' hasta tu máxima', txt: 'Te quedan ' + S.eur2(d) + ' hasta tu máxima' } : { mal: 1, d, corto: d ? 'Pasa tu máxima en ' + S.eur(-d) : 'Ya está en tu máxima', txt: d ? 'La última puja supera tu máxima en ' + S.eur2(-d) : 'La última puja ya es tu máxima' };
  };

  /* ---------- lista ---------- */
  const ESTADOS = [['a_punto', 'A punto de pujar'], ['pujando', 'Pujando'], ['ganada', 'Ganada'], ['perdida', 'No adjudicada'], ['archivada', 'Archivada']];
  const nomEstado = e => (ESTADOS.find(x => x[0] === e) || ESTADOS[0])[1];
  /* Deja de estar en juego 24 h después del cierre, que es lo máximo que puede prorrogarse una subasta. Una que aún no se ha abierto, también lo está */
  const enJuego = m => { const s = S.lote.get(m.id).s; return (m.estado === 'a_punto' || m.estado === 'pujando') && (S.viva(s) || S.ahora() - s.fcT <= 864e5); };
  let el = null, id = null, verArch = false, mapa = null, vivas = [];
  const ruta = x => 'mis-' + x.replace(/_/g, '--');
  const resumen = m => { const l = S.lote.get(m.id), k = S.cuentas(m), p = S.puja(l); return { l, s: l.s, k, p, sit: S.situacion(k, p), prev: k.base.compra }; };
  const tarjeta = m => {
    const { l, s, k, p, sit, prev } = resumen(m), c = S.cierre(s), nc = m.nc, r = !S.enPlazo(s) && S.resultado(l), bs = l.b.filter(b => !b.c);
    return h`<li class="mi" data-mi="${m.id}"><a class="mi-a" href="#${ruta(m.id)}" data-ir="${ruta(m.id)}" aria-label="Abrir ${S.titulo(s, bs)}">${S.fotoHtml(bs.find(b => b.f), { oro: true, alt: '' })}<div class="mi-t"><h2>${S.titulo(s, bs)}</h2><p class="gris">${S.direccion(s, bs)}</p><p class="mi-c${c.urge ? ' urge' : ''}"><b>${c.t}</b>${c.fin ? '' : h`<span>${S.mayus(c.q)}</span>`}</p><p class="mi-e">${nomEstado(m.estado)}</p></div>
      <div class="mi-n">${S.barras([{ t: 'Última puja', v: r && r.p || p.imp, sin: S.textoPuja(p) }, { t: 'Puja prevista', v: prev, c: 'r', sin: 'Por decidir' }, { t: 'Tu máxima', v: k.maxima, c: 'm', sin: 'Faltan datos' }])}<p class="${sit && sit.mal ? 'pasa' : 'gris'}">${sit ? sit.txt : p.t ? 'Pujas leídas el ' + S.fechaHora(p.t) : ''}</p></div>
      <div class="mi-p"><span>${S.i('comentario')}${S.varios(nc, 'comentario', 'comentarios')}</span>${m.na ? h`<span>${S.i('documento')}${S.varios(m.na, 'archivo', 'archivos')}</span>` : ''}<span class="b">Abrir</span></div></a></li>`;
  };
  /* El mapa lleva las que están en juego; tocar una abre su puja */
  const inmDe = x => S.lote.get(x).b.filter(b => !b.c), puntos = () => vivas.map(m => S.punto(m.id, S.lote.get(m.id).s, inmDe(m.id))).filter(Boolean);
  const filaMapa = x => { const { s, k, p } = resumen(S.miPuja(x)); return S.fila(s, { ir: ruta(x), bs: inmDe(x), botones: false, dcha: h`<b class="cif">${S.textoPuja(p)}</b><span>${p.imp != null ? 'última puja. ' : ''}${k.maxima != null ? 'Tu máxima: ' + S.eur(k.maxima) : 'Aún sin puja máxima'}</span>` }); };
  const abrirPunto = ps => ps.length > 1 ? S.ventana({ titulo: ps.length + ' pujas en este punto', cuerpo: h`<ul class="filas">${ps.map(p => filaMapa(p.id))}</ul>` }) : S.ir(ruta(ps[0].id));
  const enVentana = () => { const ps = puntos(); S.ventanaMapa({ titulo: S.enMapa(ps.length, vivas.length, 'puja', 'pujas'), puntos: ps, fila: filaMapa }); };
  const pintarLista = () => {   // el armazón, una vez; lo que cambia, en lista(), para no perder el sitio en el mapa
    const caja = el, conMapa = S.mapaPuesto('conMapaMis');
    S.pon(el, h`<header class="cab"><div class="cab-t"><h1>Mis pujas</h1><p data-n></p></div><div class="cab-b">${S.botonMapa(conMapa)}${S.editor ? h`<button type="button" class="b" data-anadir>${S.i('acercar')}Añadir otra</button>` : ''}</div></header><div data-kp></div><div class="ex"><div data-res></div>${conMapa ? S.huecoMapa() : ''}</div><div data-resto></div>`);
    if (conMapa) mapa = S.mapaJunto(el, 'mi', { nombre: 'Mapa de tus pujas', alTocar: ps => ps && abrirPunto(ps) });
    lista(); if (mapa) mapa.listo.then(() => mapa && mapa.verTodo());
    el.onclick = e => {
      if (e.target.closest('[data-arch]')) { verArch = !verArch; return lista(); }
      if (e.target.closest('[data-vermapa]')) { if (!S.mapaCabe()) return enVentana(); S.memoria.poner('conMapaMis', !conMapa); quitarMapa(); pintarLista(); S.$('[data-vermapa]', caja).focus({ preventScroll: true }); return; }
      if (e.target.closest('[data-anadir]')) anadir();
    };
  };
  const quitarMapa = () => { if (mapa) { mapa.destruir(); mapa = null; } if (el) el.onpointerover = null; };
  const lista = () => {
    const ms = S.misPujas(), a = vivas = ms.filter(enJuego), ar = ms.filter(m => m.estado === 'archivada'), z = ms.filter(m => !a.includes(m) && !ar.includes(m));
    const rs = a.map(resumen), suma = f => { const v = rs.map(f).filter(x => x != null); return { n: v.length, t: v.reduce((x, y) => x + y, 0) }; }, dep = suma(r => r.l.d), pre = suma(r => r.prev), prox = rs.find(r => S.enPlazo(r.s)), con = rs.filter(r => r.p.imp != null).length, mal = rs.filter(r => r.sit && r.sit.mal).length, puj = a.filter(m => m.estado === 'pujando').length, falta = n => n < rs.length ? 'con dato en ' + n + ' de ' + rs.length : 'de ' + S.varios(rs.length, 'subasta', 'subastas');
    const kpis = a.length ? h`<dl class="kp"><div><dt>Próximo cierre</dt><dd>${prox ? S.mayus(S.falta(prox.s.fc)) : 'Ninguno'}</dd><dd>${prox ? S.titulo(prox.s, prox.l.b.filter(b => !b.c)) : ''}</dd></div><div><dt>Tus pujas previstas</dt><dd class="cif">${pre.n ? S.eur(pre.t) : 'Sin decidir'}</dd><dd>${falta(pre.n)}</dd></div><div><dt>Depósitos que hacen falta</dt><dd class="cif">${dep.n ? S.eur(dep.t) : 'Sin dato'}</dd><dd>${falta(dep.n)}</dd></div><div><dt>Con pujas de otros</dt><dd class="cif">${con} de ${rs.length}</dd><dd class="${mal ? 'pasa' : ''}">${mal ? S.varios(mal, 'supera tu máxima', 'superan tu máxima') : con ? 'ninguna supera tu máxima' : ''}</dd></div></dl>` : '';
    S.$('[data-n]', el).textContent = a.length ? S.varios(a.length, 'subasta en juego', 'subastas en juego') + (puj ? ', ' + puj + ' ya pujando' : '') : 'Las que piensas pujar, con sus números y tus notas';
    S.pon(S.$('[data-kp]', el), kpis); S.pon(S.$('[data-res]', el), a.length ? h`<ul class="mis">${a.map(tarjeta)}</ul>` : '');
    S.pon(S.$('[data-resto]', el), ms.length ? h`${z.length ? h`<section class="sec"><div class="sec-c"><h2>Terminadas</h2></div><ul class="mis">${z.map(tarjeta)}</ul></section>` : ''}${ar.length ? h`<section class="sec"><div class="sec-c"><h2>Archivadas</h2><button type="button" class="b-texto" data-arch>${verArch ? 'Ocultarlas' : 'Ver ' + ar.length}</button></div>${verArch ? h`<ul class="mis">${ar.map(tarjeta)}</ul>` : ''}</section>` : ''}` : h`<div class="vacio"><h3>Aún no has preparado ninguna puja</h3><p>Abre una subasta y pulsa «Preparar puja» para hacer sus números.</p><button type="button" class="b b-fuerte" data-ir="revision">Ir a En revisión</button></div>`);
    S.$('[data-vermapa]', el).hidden = !a.length; S.$('.ex', el).classList.toggle('con-mapa', !!mapa && a.length > 0); if (mapa) S.ponerPuntos(el, mapa, puntos(), a.length); S.cargarFotos(el);
  };
  const anadir = () => { const xs = [].concat(...S.listas.revision().filter(S.viva).sort(S.porCierre).map(s => s.lotes.filter(l => l.b.some(b => !b.c && S.marca(b) === 'rev') && !S.miPuja(l.id)))); const v = S.ventana({ clase: 'v-ancha', titulo: 'Preparar otra puja', cuerpo: xs.length ? h`<p class="gris">De lo que tienes en revisión y aún no ha cerrado.</p><ul class="filas">${xs.map(l => S.fila(l.s, { titulo: (l.s.lotes.length > 1 ? 'Lote ' + l.l + ': ' + S.minus(S.tituloLote(l)) : S.tituloLote(l)), dcha: h`<b class="cif">${S.eur(l.v)}</b><span>${S.pujaCorta(S.puja(l))}</span>`, botones: h`<button type="button" class="b" data-prep="${l.id}">Preparar</button>` }))}</ul>` : h`<p>No tienes nada más en revisión que no haya cerrado.</p>` }); v.el.addEventListener('click', q => { const b = q.target.closest('[data-prep]'); if (b) S.ir(ruta(b.dataset.prep)); }); };

  /* ---------- mesa de trabajo ---------- */
  const numero = (v, u) => v == null ? '' : u === 'pct' ? String(v).replace('.', ',') : S.num(v) === String(v) || Number.isInteger(v) ? S.num(v) : S.eur2(v).replace('\u00a0€', '');
  let mesa = null, escuchas = []; const oye = (e, f) => { S.on(e, f); escuchas.push([e, f]); }, callar = () => { escuchas.forEach(x => S.off(x[0], x[1])); escuchas = []; };
  const dejar = () => { callar(); if (mesa && mesa.sucio && !mesa.conflicto) mesa.guardar(); mesa = null; };
  window.addEventListener('beforeunload', e => { if (mesa && mesa.sucio) { mesa.guardar(); e.preventDefault(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden && mesa && mesa.sucio) mesa.guardar(); });
  /* Sin nombre no se puede comentar ni subir archivos: es con lo que se firma */
  S.pedirNombre = motivo => new Promise(ok => {
    let hecho = false; const v = S.ventana({ clase: 'v-chica', titulo: S.yo.nombre ? 'Cambiar mi nombre' : '¿Con qué nombre firmas?', cuerpo: h`<form id="f-nombre"><label class="campo"><span>Tu nombre</span><input class="in" name="n" autocomplete="name" minlength="2" maxlength="60" value="${S.yo.nombre || ''}" autofocus></label><p class="nota">${motivo || 'Sale junto a tus comentarios y archivos, para todo el equipo.'}</p><p class="pasa" data-mal role="alert" hidden></p></form>`, pie: h`<button type="button" class="b" data-cerrar>Cancelar</button><button type="submit" form="f-nombre" class="b b-fuerte">Guardar</button>`, alCerrar: () => ok(hecho) });
    S.$('form', v.el).addEventListener('submit', async e => { e.preventDefault(); const b = S.$('.b-fuerte', v.el), m = S.$('[data-mal]', v.el); b.disabled = true; try { await S.firmar(e.target.n.value); hecho = true; v.cerrar(); S.aviso('Nombre guardado'); } catch (x) { m.textContent = x.message; m.hidden = false; b.disabled = false; } });
  });

  const pintarUna = () => {
    dejar(); const l = S.lote.get(id), s = l.s, bs = l.b.filter(b => !b.c), yo = id;
    if (!S.editor && !S.miPuja(id)) { S.pon(el, h`<div class="vacio"><h3>Esta subasta no está en Mis pujas</h3><p>La añade quien puede editar.</p><button type="button" class="b" data-ir="mis">Volver a Mis pujas</button></div>`); return; }
    const FASE = { pendiente: 'Cambios sin guardar', guardando: 'Guardando…', guardado: 'Guardado' }, ro = S.editor ? '' : S.crudo('disabled'), c = S.cierre(s); let p = S.puja(l);
    const D = mesa = S.mesa(id, d => {
      const q = S.$('[data-fase]', el); if (!q || mesa !== D) return; S.pon(q, d.fase === 'error' ? h`<span class="pasa">Sin guardar: ${String((d.error && d.error.message) || 'no hay conexión').slice(0, 120)}. Lo vuelvo a intentar.</span>` : d.nueva ? h`Aún no está en Mis pujas. Se guarda sola en cuanto escribas algo.` : FASE[d.fase] || ''); S.$('[data-conf]', el).hidden = !d.conflicto; const g = S.$('[data-crear]', el); if (g) g.hidden = !d.nueva;
    });
    const guardar = () => D.cambio();
    S.pon(el, h`<header class="cab me-cab"><button type="button" class="b-ico con" data-ir="mis" aria-label="Volver a Mis pujas">${S.i('atras')}</button><div class="cab-t"><h1>${S.titulo(s, bs)}</h1><p>${S.direccion(s, bs)}${l.l ? ', lote ' + l.l : ''}</p></div><div class="cab-b">${S.editor ? h`<button type="button" class="b b-fuerte" data-crear ${D.nueva ? '' : S.crudo('hidden')}>Guardar en Mis pujas</button><button type="button" class="b" data-est aria-haspopup="menu" title="Cambiar el estado">${nomEstado(D.estado)}${S.i('abajo')}</button>` : h`<span class="mi-e">${nomEstado(D.estado)}</span>`}<button type="button" class="b" data-ficha="${s.sub}">Ver la ficha</button><button type="button" class="b-ico con" data-op aria-label="Más opciones" aria-haspopup="menu">${S.i('puntos')}</button></div></header>
    <p class="me-g gris" data-fase role="status">${D.nueva ? 'Aún no está en Mis pujas. Se guarda sola en cuanto escribas algo.' : ''}</p><p class="fi-ojo" data-conf hidden>${S.i('alerta')}<span>Otra persona ha cambiado los números o las tablas mientras los editabas. Tus últimos cambios no se han guardado. <button type="button" class="b-texto" data-recarga>Cargar la versión guardada</button></span></p>
    <div class="me"><div class="me-r"><section class="me-m sobre-navy" aria-live="polite"></section><section class="me-si"></section><dl class="me-d"><div><dt>Valor de subasta</dt><dd class="cif">${S.eur2(l.v)}</dd></div><div><dt>Depósito</dt><dd class="cif">${S.eur2(l.d)}</dd></div><div><dt>Puja mínima</dt><dd class="cif">${l.m ? S.eur2(l.m) : 'Sin mínimo'}</dd></div><div><dt>Tramos</dt><dd class="cif">${l.tr ? S.eur2(l.tr) : 'Sin tramos'}</dd></div></dl></div>
      <div class="me-i"><div class="pest" role="tablist" aria-label="Partes">${[['num', 'Números'], ['gas', 'Gastos'], ['tab', 'Tablas'], ['doc', 'Archivos'], ['com', 'Comentarios']].map(([k, t], i) => h`<button type="button" role="tab" id="mt-${k}" data-p="${k}" aria-controls="mp-${k}" aria-selected="${!i}" tabindex="${i ? -1 : 0}">${t}<span class="cif" data-c="${k}"></span></button>`)}</div>
        <div role="tabpanel" id="mp-num" aria-labelledby="mt-num" class="me-p"></div><div role="tabpanel" id="mp-gas" aria-labelledby="mt-gas" class="me-p" hidden></div><div role="tabpanel" id="mp-tab" aria-labelledby="mt-tab" class="me-p" hidden></div><div role="tabpanel" id="mp-doc" aria-labelledby="mt-doc" class="me-p" hidden></div><div role="tabpanel" id="mp-com" aria-labelledby="mt-com" class="me-p" hidden></div></div></div>`);
    S.pestanas(el);
    const num = S.$('#mp-num', el), res = S.$('.me-m', el), si = S.$('.me-si', el), sigue = () => mesa === D && num.isConnected;

    const resultado = () => {
      const k = S.calcular(D.proforma), sit = S.situacion(k, p), prev = k.base.compra, porAlq = k.manda && k.manda.por === 'alquiler', r = !S.enPlazo(s) && S.resultado(l);
      S.pon(res, h`<p class="me-q"><b>${c.t}</b>${c.fin ? (r ? h`<span>${r.r === 'con' ? 'Se cerró en ' + r.txt : r.txt}</span>` : '') : h`<span>${S.mayus(c.q)}</span>`}</p><p class="me-l">Tu puja máxima</p><p class="me-x cif">${k.maxima == null ? 'Falta un dato' : k.maxima < 0 ? 'No sale' : S.eur(k.maxima)}</p><p class="me-e">${k.maxima == null ? 'Pon el precio de venta y la rentabilidad que quieres.' : k.maxima < 0 ? 'Con estos gastos no llegas a la rentabilidad que pides ni pujando cero.' : 'Para ganar un ' + S.pct(porAlq ? D.proforma.objetivo_alq : D.proforma.objetivo, 1) + (porAlq ? ' al año con el alquiler' : ' con la venta') + (D.proforma.margen ? ', con un ' + S.pct(D.proforma.margen, 1) + ' de margen.' : '.')}</p>
        <dl><div><dt>Última puja</dt><dd class="cif">${p.imp != null ? S.eur2(p.imp) : S.textoPuja(p)}</dd><dd>${p.t ? 'leída el ' + S.fechaHora(p.t) : ''}</dd></div><div><dt>Puja prevista</dt><dd class="cif">${prev == null ? 'Por decidir' : S.eur(prev)}</dd><dd>${k.maxima != null && prev != null && k.maxima >= 0 ? (prev > k.maxima ? S.eur(prev - k.maxima) + ' por encima de tu máxima' : prev < k.maxima ? S.eur(k.maxima - prev) + ' por debajo de tu máxima' : 'justo tu máxima') : ''}</dd></div></dl>${sit ? h`<p class="me-s${sit.mal ? ' mal' : ''}">${S.i(sit.mal ? 'alerta' : 'ok')}<span>${sit.txt}</span></p>` : ''}`);
      const esc = [['La última puja', p.imp], ['Tu prevista', prev], ['Tu máxima', k.maxima > 0 ? k.maxima : null]].filter(x => x[1] != null).sort((a, b) => a[1] - b[1]);
      S.pon(si, k.venta != null && esc.length ? h`<h2>Si te la quedas por…</h2><table class="t me-t"><thead><tr><th>Puja</th><th class="der">Inviertes</th><th class="der">Ganas</th></tr></thead><tbody>${esc.map(([t, x]) => { const q = k.si(x); return h`<tr><td><b>${S.eur(x)}</b><small>${t}</small></td><td class="der">${S.eur(q.inv)}</td><td class="der ${q.ben < 0 ? 'pasa' : ''}"><b>${S.eur(q.ben)}</b><small>${S.pct(q.roi, 1)}</small></td></tr>`; })}</tbody></table>` : h`<p class="gris">Cuando tengas la puja prevista y el precio de venta, aquí verás qué ganas con cada puja.</p>`);
      const vac = D.proforma.filas.filter(f => !f.fija && f.valor == null && (f.bloque !== 'alquiler' || k.base.alquiler != null) && (f.bloque !== 'venta' || k.base.venta != null)).map(f => f.concepto || 'gasto sin nombre'); if (vac.length && (k.base.compra != null || k.maxima != null)) si.insertAdjacentHTML('beforeend', String(h`<p class="nota">Sin rellenar, cuentan como 0: ${vac.join(', ')}.</p>`));
      BLOQUES.forEach(([b]) => { const t = S.$('[data-total="' + b + '"]', num); if (t) t.textContent = S.eur(k[b] == null && b !== 'obra' ? null : k[b]); }); S.$$('[data-imp]', num).forEach(x => { const f = D.proforma.filas.find(q => q.id === x.dataset.imp); if (!f) return; const i = k.importe(f); x.textContent = f.unidad === 'pct' && esItp(f) ? (i != null ? S.eur(i) + ' (' + numero(f.valor, 'pct') + '\u00a0% de la puja)' : f.valor != null ? 'Falta la puja prevista' : S.editor ? 'Pon el % que se aplica' : '') : f.unidad === 'pct' && i != null ? S.eur(i) : f.id === 'renta' && i != null ? S.eur(i) + ' al año' : ''; });
      const g = S.$('[data-ganas]', num); if (g) S.pon(g, h`<div><dt>Inversión</dt><dd class="cif">${S.eur(k.inversion)}</dd></div><div><dt>Beneficio al vender</dt><dd class="cif ${k.beneficio < 0 ? 'pasa' : ''}">${S.eur(k.beneficio)}</dd></div><div><dt>Rentabilidad</dt><dd class="cif">${S.pct(k.roi, 1)}</dd></div>${prev != null && l.v ? h`<div><dt>Puja sobre el valor</dt><dd class="cif">${S.pct(prev / l.v * 100)}</dd></div>` : ''}${prev != null && l.t ? h`<div><dt>Puja sobre la tasación</dt><dd class="cif">${S.pct(prev / l.t * 100)}</dd></div>` : ''}${k.neta != null ? h`<div><dt>Alquiler bruto al año</dt><dd class="cif">${S.pct(k.bruta, 1)}</dd></div><div><dt>Alquiler neto al año</dt><dd class="cif">${S.pct(k.neta, 1)}</dd></div>` : ''}`);
    };
    const pintarNum = () => {
      const pf = D.proforma;
      S.pon(num, h`<div class="obj"><label class="campo"><span>Rentabilidad que quieres al vender</span><span class="uni"><input class="in cif" inputmode="decimal" data-obj="objetivo" value="${numero(pf.objetivo, 'pct')}" placeholder="20" ${ro}><i>%</i></span></label><label class="campo"><span>Al año con alquiler</span><span class="uni"><input class="in cif" inputmode="decimal" data-obj="objetivo_alq" value="${numero(pf.objetivo_alq, 'pct')}" placeholder="Opcional" ${ro}><i>%</i></span></label><label class="campo"><span>Margen de prudencia</span><span class="uni"><input class="in cif" inputmode="decimal" data-obj="margen" value="${numero(pf.margen, 'pct')}" placeholder="0" ${ro}><i>%</i></span></label></div>
      ${BLOQUES.map(([b, t, tt]) => h`<section class="blo"><h2>${t}</h2><ul>${pf.filas.filter(f => f.bloque === b).map(f => h`<li class="${f.fija ? 'fija' : ''}">${f.fija ? h`<span class="blo-c">${f.concepto}</span>` : h`<input class="blo-c" value="${f.concepto}" data-con="${f.id}" aria-label="Concepto" maxlength="120" ${ro}>`}<span class="blo-i cif gris" data-imp="${f.id}"></span><span class="uni"><input class="in cif" inputmode="decimal" data-val="${f.id}" value="${numero(f.valor, f.unidad)}" aria-label="${f.concepto || 'Importe'}" placeholder="—" ${ro}>${f.fija ? h`<i>€</i>` : f.unidad === 'pct' && esItp(f) ? h`<i>%</i>` : h`<button type="button" data-uni="${f.id}" title="Cambiar entre euros y porcentaje" aria-label="Unidad de ${f.concepto}: ${f.unidad === 'pct' ? 'porcentaje' : 'euros'}. Cambiar" ${ro}>${f.unidad === 'pct' ? '%' : '€'}</button>`}</span>${f.fija || !S.editor ? h`<span class="b-ico hueco-i"></span>` : h`<button type="button" class="b-ico" data-borra="${f.id}" aria-label="Quitar ${f.concepto}">${S.i('cerrar')}</button>`}</li>`)}</ul><p class="blo-t">${S.editor ? h`<button type="button" class="b-texto" data-mas-f="${b}">Añadir un gasto</button>` : ''}<span>${tt}</span><b class="cif" data-total="${b}"></b></p></section>`)}<dl class="ganas" data-ganas></dl>`);
      resultado();
    };
    const de = x => D.proforma.filas.find(f => f.id === x);
    num.addEventListener('input', e => { const t = e.target.dataset; if (t.obj) D.proforma[t.obj] = S.leerNum(e.target.value); else if (t.val) de(t.val).valor = S.leerNum(e.target.value); else if (t.con) de(t.con).concepto = e.target.value; else return; resultado(); guardar(); });
    num.addEventListener('focusout', e => { const t = e.target.dataset; if (t.val && de(t.val)) e.target.value = numero(de(t.val).valor, de(t.val).unidad); if (t.obj) e.target.value = numero(D.proforma[t.obj], 'pct'); });
    num.addEventListener('click', e => {
      const u = e.target.closest('[data-uni]'), x = e.target.closest('[data-borra]'), m = e.target.closest('[data-mas-f]'); if (!S.editor) return;
      if (u) { const f = de(u.dataset.uni), P = de('puja'); if (esItp(f) && f.valor != null) f.valor = P && P.valor ? red2(f.valor / P.valor * 100) : null; f.unidad = f.unidad === 'pct' ? 'eur' : 'pct'; pintarNum(); guardar(); const n = S.$('[data-uni="' + f.id + '"]', num); if (n) n.focus({ preventScroll: true }); }
      if (x) { const i = D.proforma.filas.findIndex(f => f.id === x.dataset.borra), f = D.proforma.filas.splice(i, 1)[0]; pintarNum(); guardar(); S.aviso('Gasto quitado: ' + (f.concepto || 'sin nombre'), { accion: 'Deshacer', hacer: () => { if (!sigue()) return; D.proforma.filas.splice(i, 0, f); pintarNum(); guardar(); } }); }
      if (m) { const f = { id: 'n' + Date.now().toString(36), bloque: m.dataset.masF, concepto: 'Otro gasto', unidad: 'eur', valor: null, fija: 0 }; let i = -1; D.proforma.filas.forEach((q, j) => { if (q.bloque === f.bloque) i = j; }); D.proforma.filas.splice(i + 1, 0, f); pintarNum(); guardar(); const n = S.$('[data-con="' + f.id + '"]', num); n.focus(); n.select(); }
    });
    pintarNum();

    /* --- gastos ya hechos: van aparte de los números --- */
    const pintarGas = () => { if (!sigue()) return; S.$('[data-c=gas]', el).textContent = S.gastosDe(s.sub, l.l).length || ''; S.pon(S.$('#mp-gas', el), h`${S.gastosHtml(s.sub, l.l)}<p class="nota">Lo que apuntes aquí ya está pagado: va aparte y no cambia los números de la puja.</p>`); }; pintarGas();

    /* --- tablas propias, con pegado desde Excel --- */
    const tab = S.$('#mp-tab', el), edita = S.editor ? S.crudo('contenteditable="plaintext-only"') : '';
    const pintarTab = () => {
      S.$('[data-c=tab]', el).textContent = D.tablas.length || '';
      S.pon(tab, h`${D.tablas.length ? D.tablas.map((t, i) => h`<section class="tb"><input class="blo-c tb-t" value="${t.titulo || ''}" placeholder="Título de la tabla" aria-label="Título de la tabla ${i + 1}" data-tt="${i}" ${ro}><div class="tabla-c"><table class="t"><thead><tr>${t.cols.map((q, j) => h`<th><span ${edita} role="textbox" aria-label="Título de la columna ${j + 1}" data-tc="${i},${j}">${q}</span>${t.cols.length > 1 && S.editor ? h`<button type="button" class="tb-x" data-qc="${i},${j}" aria-label="Quitar la columna ${q}">${S.i('cerrar')}</button>` : ''}</th>`)}<th><span class="oculto">Quitar</span></th></tr></thead><tbody>${t.filas.map((f, r) => h`<tr>${t.cols.map((q, j) => h`<td><span ${edita} role="textbox" aria-label="${q}, fila ${r + 1}" data-td="${i},${r},${j}">${f[j] == null ? '' : f[j]}</span></td>`)}<td class="der">${S.editor ? h`<button type="button" class="tb-x" data-qf="${i},${r}" aria-label="Quitar la fila ${r + 1}">${S.i('cerrar')}</button>` : ''}</td></tr>`)}</tbody></table></div>${S.editor ? h`<p class="tb-b"><button type="button" class="b-texto" data-tf="${i}">Añadir fila</button><button type="button" class="b-texto" data-tcol="${i}">Añadir columna</button><button type="button" class="b-texto" data-tx="${i}">Quitar la tabla</button></p>` : ''}</section>`) : h`<p class="gris">${S.editor ? 'Pega aquí tus cuentas o comparables. Cada celda se puede editar.' : 'Todavía no hay ninguna tabla.'}</p>`}${S.editor ? h`<div class="chips"><button type="button" class="b" data-tnueva>${S.i('tabla')}Tabla nueva</button><button type="button" class="b" data-tpega>${S.i('copiar')}Pegar de Excel</button></div>` : ''}`);
    };
    const celda = e => { const d = e.target.dataset; if (d.td) { const [i, r, j] = d.td.split(',').map(Number), f = D.tablas[i] && D.tablas[i].filas[r]; if (f && f[j] !== e.target.textContent) { f[j] = e.target.textContent; guardar(); } } if (d.tc) { const [i, j] = d.tc.split(',').map(Number); if (D.tablas[i] && D.tablas[i].cols[j] !== e.target.textContent) { D.tablas[i].cols[j] = e.target.textContent; guardar(); } } };
    tab.addEventListener('input', celda); tab.addEventListener('focusout', celda);
    tab.addEventListener('paste', e => {   // unas celdas copiadas de Excel se reparten desde la que tiene el cursor
      const d = e.target.closest('[data-td]'), txt = e.clipboardData ? e.clipboardData.getData('text/plain').replace(/\r/g, '').replace(/\n$/, '') : ''; if (!d || !S.editor || !/[\t\n]/.test(txt)) return; e.preventDefault(); const [i, r, j] = d.dataset.td.split(',').map(Number), t = D.tablas[i];
      txt.split('\n').forEach((ln, a) => ln.split('\t').forEach((v, b) => { while (t.cols.length <= j + b) { t.cols.push(''); t.filas.forEach(g => g.push('')); } while (t.filas.length <= r + a) t.filas.push(t.cols.map(() => '')); t.filas[r + a][j + b] = v.trim(); })); pintarTab(); guardar();
    });
    tab.addEventListener('change', e => { if (e.target.dataset.tt) { D.tablas[+e.target.dataset.tt].titulo = e.target.value.trim(); guardar(); } });
    const deshacerTablas = (txt, antes) => S.aviso(txt, { accion: 'Deshacer', hacer: () => { if (!sigue()) return; D.tablas = JSON.parse(antes); pintarTab(); guardar(); } });
    tab.addEventListener('click', e => {
      const c2 = x => e.target.closest(x), antes = JSON.stringify(D.tablas); let b; if (!S.editor) return;
      if ((b = c2('[data-qf]'))) { const [i, r] = b.dataset.qf.split(',').map(Number); D.tablas[i].filas.splice(r, 1); pintarTab(); guardar(); return deshacerTablas('Fila quitada', antes); }
      if ((b = c2('[data-qc]'))) { const [i, j] = b.dataset.qc.split(',').map(Number); D.tablas[i].cols.splice(j, 1); D.tablas[i].filas.forEach(f => f.splice(j, 1)); pintarTab(); guardar(); return deshacerTablas('Columna quitada', antes); }
      if ((b = c2('[data-tx]'))) { D.tablas.splice(+b.dataset.tx, 1); pintarTab(); guardar(); return deshacerTablas('Tabla quitada', antes); }
      if ((b = c2('[data-tf]'))) { const t = D.tablas[+b.dataset.tf]; t.filas.push(t.cols.map(() => '')); } else if ((b = c2('[data-tcol]'))) { const t = D.tablas[+b.dataset.tcol]; t.cols.push('Columna ' + (t.cols.length + 1)); t.filas.forEach(f => f.push('')); }
      else if (c2('[data-tnueva]')) D.tablas.push({ titulo: '', cols: ['Concepto', 'Importe', 'Nota'], filas: [['', '', ''], ['', '', '']] });
      else if (c2('[data-tpega]')) { const v = S.ventana({ clase: '', titulo: 'Pegar de Excel', cuerpo: h`<label class="campo"><span>Copia las celdas en Excel o Google Sheets y pégalas aquí</span><textarea class="in" rows="9" data-txt></textarea></label><p class="nota">La primera fila será la de los títulos.</p>`, pie: h`<button type="button" class="b" data-cerrar>Cancelar</button><button type="button" class="b b-fuerte" data-ok>Crear la tabla</button>` }); S.$('[data-txt]', v.el).focus(); S.$('[data-ok]', v.el).addEventListener('click', () => { const fs = S.$('[data-txt]', v.el).value.replace(/\r/g, '').split('\n').filter(x => x.trim()).map(x => x.split(x.includes('\t') ? '\t' : ';').map(y => y.trim())); if (!fs.length) return S.aviso('No hay nada que pegar'); const n = Math.max(...fs.map(f => f.length)), ig = f => Array.from({ length: n }, (_, i) => f[i] || ''); D.tablas.push({ titulo: '', cols: ig(fs[0]), filas: fs.slice(1).map(ig) }); v.cerrar(); if (sigue()) pintarTab(); guardar(); }); return; } else return;
      pintarTab(); guardar();
    });
    pintarTab();

    /* --- archivos: los que subís vosotros y los del portal --- */
    const doc = S.$('#mp-doc', el); let suyos = [], delBoe = null, anuncio = null, subiendo = '';
    const puedeFirmar = async () => (S.yo.nombre || await S.pedirNombre()) && (D.nueva ? D.crear().then(() => { D.fase = ''; const q = S.$('[data-fase]', el), g = S.$('[data-crear]', el); if (q) q.textContent = ''; if (g) g.hidden = true; return true; }) : true);
    const pintarDoc = () => {
      if (!sigue()) return; const n = suyos.length + (delBoe ? delBoe.length : 0); S.$('[data-c=doc]', el).textContent = n || '';
      S.pon(doc, h`<section><h2 class="me-h">Vuestros archivos</h2>${suyos.length ? h`<ul class="docs">${suyos.map((a, i) => h`<li class="con-op"><button type="button" data-suyo="${i}">${S.i(/^image/.test(S.mimeDe(a.nombre) || '') ? 'foto' : 'documento')}<span><b>${a.nombre}</b><small>${[S.pesoTxt(a.tam), a.nombre_autor, S.fecha(a.creado)].filter(Boolean).join(', ')}</small></span></button><button type="button" class="b-ico" data-sop="${i}" aria-haspopup="menu" aria-label="Opciones de ${a.nombre}">${S.i('puntos')}</button></li>`)}</ul>` : h`<p class="gris">Notas simples, tasaciones, fotos de la visita… Los ve todo el equipo.</p>`}<div class="suelta" data-suelta><input type="file" multiple hidden data-file><button type="button" class="b" data-sube ${subiendo ? S.crudo('disabled') : ''}>${S.i('subir')}Subir archivos</button><span class="gris">${subiendo || h`<span class="solo-pc">O suéltalos aquí. </span>Hasta 50 MB cada uno.`}</span></div></section>
      <section><h2 class="me-h">Del portal</h2>${!delBoe ? h`<p class="gris">Abriendo…</p>` : delBoe.length ? h`<ul class="docs">${delBoe.map((d, i) => h`<li><button type="button" data-portal="${i}">${S.i(d.t === 'foto' ? 'foto' : 'documento')}<span><b>${d.t === 'anuncio' ? 'Anuncio oficial' : S.nombreDoc(d)}</b><small>${[S.mayus(d.t), d.t === 'anuncio' ? '' : (d.m || '').toUpperCase(), S.pesoTxt(d.b)].filter(Boolean).join(', ')}</small></span>${d.ruta ? '' : S.i('fuera')}</button></li>`)}</ul>` : h`<p class="gris">El portal no publica documentos de esta subasta.</p>`}</section>`);
    };
    const leerSuyos = async () => { if (D.nueva) return; try { suyos = await S.E.archivos(yo); const x = S.mis.get(yo); if (x) x.na = suyos.length; } catch (e) { if (sigue()) S.aviso('No se han podido leer los archivos', { icono: 'alerta' }); } pintarDoc(); };
    const subir = async fs => {
      fs = [...(fs || [])]; if (!fs.length || subiendo) return; const malos = [], antes = new Set(suyos.map(a => a.id));
      try { if (!await puedeFirmar()) return; for (let i = 0; i < fs.length; i++) { subiendo = 'Subiendo ' + (i + 1) + ' de ' + fs.length + ': ' + fs[i].name; pintarDoc(); if (fs[i].size > 52428800) { malos.push(fs[i].name + ' pasa de 50 MB'); continue; } try { await S.E.subirArchivo(yo, fs[i]); } catch (e) { malos.push(String(e.message || e).slice(0, 160)); } } } catch (e) { malos.push(String(e.message || e).slice(0, 160)); }
      subiendo = ''; await leerSuyos(); const nuevo = fs.length === 1 && suyos.find(a => !antes.has(a.id) && a.autor === S.yo.id);
      S.aviso(malos.length ? malos.join('. ') : S.varios(fs.length, 'archivo subido', 'archivos subidos'), malos.length ? { icono: 'alerta', ms: 9000 } : nuevo ? { icono: 'ok', accion: 'Cambiar el nombre', hacer: () => renombrar(nuevo) } : { icono: 'ok' });
    };
    /* La terminación (.pdf, .jpg…) no se toca: por ella sabe la web, y quien lo descarga, cómo abrirlo */
    const renombrar = a => {
      const fin = (/\.(?=\d*[a-z])[a-z0-9]{1,8}$/i.exec(a.ruta) || [''])[0], sinFin = t => fin && t.toLowerCase().endsWith(fin.toLowerCase()) ? t.slice(0, -fin.length) : t, base = sinFin(a.nombre), ext = a.nombre.slice(base.length) || fin;
      const { f } = S.formulario({ titulo: 'Cambiar el nombre', cuerpo: h`<label class="campo"><span>Nombre del archivo</span><input class="in" name="n" maxlength="${255 - ext.length}" autocomplete="off" value="${base}" autofocus></label><p class="nota">Lo verá así todo el equipo.${ext ? ' No hace falta escribir «' + ext + '»: se añade solo.' : ''}</p>` }, f => {
        const n = S.obligado(sinFin(f.n.value.trim()), 'Escribe un nombre') + ext;
        return async () => { if (n === a.nombre) return true; try { await S.E.renombrarArchivo(a.id, n); } catch (x) { S.aviso(/fetch|network|load failed/i.test(x.message) ? 'No se ha podido cambiar el nombre: no hay conexión con la base de datos' : String(x.message || x), { icono: 'alerta' }); return false; } S.aviso('Nombre cambiado'); leerSuyos(); return true; };
      }); f.n.select();
    };
    doc.addEventListener('click', e => {
      const q = x => e.target.closest(x); let b;
      if (q('[data-sube]')) return S.$('[data-file]', doc).click();
      if ((b = q('[data-suyo]'))) return S.visorEquipo(S.titulo(s, bs), suyos, +b.dataset.suyo);
      if ((b = q('[data-portal]'))) { const d = delBoe[+b.dataset.portal]; if (d.t === 'anuncio') return S.verAnuncio(anuncio || (/BOE-B-\d{4}-\d+/.exec(d.n + ' ' + d.u) || [])[0], d.u); if (!d.ruta) { if (S.url(d.u)) window.open(d.u, '_blank', 'noopener'); return; } const ve = delBoe.filter(x => x.ruta && x.t !== 'anuncio'); return S.visorDocs(S.titulo(s, bs), ve, ve.indexOf(d)); }
      if ((b = q('[data-sop]'))) { const a = suyos[+b.dataset.sop], suyo = S.editor || a.autor === S.yo.id; S.menu(b, (suyo ? [{ t: 'Cambiar el nombre', icono: 'lapiz', hacer: () => renombrar(a) }] : []).concat([{ t: 'Descargar', icono: 'descargar', hacer: () => S.bajarEquipo(a) }], suyo ? [{ t: 'Borrar', icono: 'descartadas', hacer: async () => { if (await S.confirmar({ titulo: 'Borrar el archivo', texto: a.nombre + ' se borra para todo el equipo y no se puede recuperar.', si: 'Borrar', peligro: true })) { try { await S.E.borrarArchivo(a); S.aviso('Archivo borrado'); } catch (x) { S.aviso(String(x.message || x), { icono: 'alerta' }); } leerSuyos(); } } }] : [])); }
    });
    doc.addEventListener('change', e => { if (e.target.matches('[data-file]')) { const fs = [...e.target.files]; e.target.value = ''; subir(fs); } });
    ['dragover', 'dragleave', 'drop'].forEach(t => doc.addEventListener(t, e => { const z = S.$('[data-suelta]', doc); if (!e.dataTransfer || ![...e.dataTransfer.types].includes('Files')) return; e.preventDefault(); if (z) z.classList.toggle('encima', t === 'dragover'); if (t === 'drop') subir(e.dataTransfer.files); }));
    pintarDoc(); leerSuyos(); const leerPortal = () => S.fichaDe(s.sub).then(f => { anuncio = f.anuncio; delBoe = f.docs.filter(d => !d.l || !l.l || d.l === l.l); }).catch(() => { delBoe = delBoe || []; }).then(pintarDoc); leerPortal();

    /* --- comentarios, firmados --- */
    const com = S.$('#mp-com', el); let cs = [], leidos = false; const borr = () => S.memoria.ver('borradores') || {}, borrador = t => { const m = Object.assign({}, borr()); if (t) m[yo] = t; else delete m[yo]; S.memoria.poner('borradores', m); };
    const pintarCom = () => {
      if (!sigue()) return; S.$('[data-c=com]', el).textContent = cs.length || ''; const ta = S.$('#com-t', com), activo = ta && document.activeElement === ta, txt = ta ? ta.value : borr()[yo] || '';
      S.pon(com, h`<form class="com-n"><label class="oculto" for="com-t">Comentario nuevo</label><textarea class="in" id="com-t" rows="2" maxlength="10000" placeholder="Escribe un comentario para el equipo">${txt}</textarea><p class="com-f"><span class="gris">${S.yo.nombre ? h`Firmas como ${S.yo.nombre}. <button type="button" class="b-texto" data-nombre>Cambiar</button>` : ''}</span><button type="submit" class="b b-fuerte">Comentar</button></p></form>${cs.length ? h`<ul class="coms">${cs.map(q => h`<li data-com="${q.id}"><span class="inicial">${(q.nombre_autor || '?').split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase()}</span><div><p><b>${q.nombre_autor}</b> <span class="gris">${S.fechaHora(q.creado)}</span>${q.fijado ? h` <span class="est rev">${S.i('fijar')}Fijado</span>` : ''}</p><p class="com-x">${q.texto}${q.editado ? h` <span class="gris">(editado)</span>` : ''}</p></div>${q.autor === S.yo.id ? h`<button type="button" class="b-ico" data-co="${q.id}" aria-haspopup="menu" aria-label="Opciones de tu comentario">${S.i('puntos')}</button>` : ''}</li>`)}</ul>` : leidos ? h`<p class="gris">Todavía no hay comentarios.</p>` : ''}`);
      if (activo) { const n = S.$('#com-t', com); n.focus({ preventScroll: true }); n.selectionStart = n.selectionEnd = n.value.length; }
    };
    const leerCom = async () => { if (!D.nueva) { try { cs = (await S.E.comentarios(yo)).sort((a, b) => Number(b.fijado) - Number(a.fijado) || (a.creado < b.creado ? 1 : -1)); const x = S.mis.get(yo); if (x) x.nc = cs.length; } catch (e) { if (sigue()) S.aviso('No se han podido leer los comentarios', { icono: 'alerta' }); } } leidos = true; pintarCom(); };
    com.addEventListener('input', S.esperar(() => { const t = S.$('#com-t', com); if (t) borrador(t.value); }, 300));
    com.addEventListener('submit', async e => {
      e.preventDefault(); const ta = S.$('#com-t', com), t = ta.value.trim(), b = S.$('[type=submit]', com); if (!t) return ta.focus(); b.disabled = true;
      try { if (!await puedeFirmar()) { b.disabled = false; return; } await S.E.comentar(yo, t); borrador(''); const n = S.$('#com-t', com); if (n) n.value = ''; await leerCom(); } catch (x) { S.aviso('No se ha podido guardar el comentario. Sigue escrito aquí.', { icono: 'alerta' }); } const q = S.$('[type=submit]', com); if (q) q.disabled = false;
    });
    const accion = async f => { try { await f(); } catch (e) { S.aviso(String((e && e.message) || e), { icono: 'alerta' }); } leerCom(); };
    const editarCom = q => { const v = S.ventana({ clase: 'v-chica', titulo: 'Editar el comentario', cuerpo: h`<label class="campo"><span class="oculto">Comentario</span><textarea class="in" rows="6" maxlength="10000" autofocus>${q.texto}</textarea></label>`, pie: h`<button type="button" class="b" data-cerrar>Cancelar</button><button type="button" class="b b-fuerte" data-ok>Guardar</button>` }); S.$('[data-ok]', v.el).addEventListener('click', () => { const t = S.$('textarea', v.el).value.trim(); if (!t) return; v.cerrar(); if (t !== q.texto) accion(() => S.E.cambiarComentario(q.id, { texto: t })); }); };
    com.addEventListener('click', e => {
      if (e.target.closest('[data-nombre]')) return S.pedirNombre('El nombre nuevo sale también en tus comentarios anteriores.').then(si => { if (si) leerCom(); });
      const b = e.target.closest('[data-co]'); if (!b) return; const q = cs.find(x => String(x.id) === b.dataset.co);
      S.menu(b, [{ t: q.fijado ? 'Quitar de arriba' : 'Fijar arriba', icono: 'fijar', hacer: () => accion(() => S.E.cambiarComentario(q.id, { fijado: !q.fijado })) }, { t: 'Editar', icono: 'lapiz', hacer: () => editarCom(q) }, { t: 'Borrar', icono: 'descartadas', hacer: async () => { if (await S.confirmar({ titulo: 'Borrar el comentario', texto: 'Se borra para todo el equipo y no se puede recuperar.', si: 'Borrar', peligro: true })) accion(() => S.E.borrarComentario(q.id)); } }]);
    });
    pintarCom(); leerCom();

    /* --- lo que cambia desde otro dispositivo --- */
    oye('ms_comentarios', leerCom); oye('ms_archivos', leerSuyos); oye('gastos', pintarGas); oye('boe', () => { p = S.puja(l); resultado(); leerPortal(); });
    oye('pujas', () => { if (!sigue() || !D.vieja() || D.sucio || D.conflicto) return; pintarUna(); S.aviso('Los números han cambiado: ya los ves al día'); });
    el.onclick = async e => {
      const q = x => e.target.closest(x), es = q('[data-est]'); let b;
      if (es) return S.menu(es, ESTADOS.map(x => ({ t: x[1], elegido: D.estado === x[0], hacer: async () => { const antes = D.estado; if (antes === x[0] && !D.nueva) return; const pinta = () => { const z = S.$('[data-est]', el); if (z) S.pon(z, h`${nomEstado(D.estado)}${S.i('abajo')}`); const g = S.$('[data-crear]', el), f = S.$('[data-fase]', el); if (g) g.hidden = !D.nueva; if (f && !D.nueva && !D.fase) f.textContent = ''; }; if (await D.ponerEstado(x[0])) S.aviso(nomEstado(x[0]), { accion: 'Deshacer', hacer: async () => { await D.ponerEstado(antes); pinta(); } }); pinta(); } })), { titulo: 'Cómo va esta puja' });
      if ((b = q('[data-crear]'))) { b.disabled = true; try { await D.crear(); b.hidden = true; S.$('[data-fase]', el).textContent = 'Guardada'; } catch (x) { S.aviso('No se ha podido guardar en Mis pujas', { icono: 'alerta' }); } b.disabled = false; return; }
      if (q('[data-recarga]')) { try { await S.releerMis(); } catch (x) { return S.aviso('No se ha podido leer la versión guardada', { icono: 'alerta' }); } D.sucio = false; return pintarUna(); }
      if (!(b = q('[data-op]'))) return; S.menu(b, [{ t: 'Copiar el código', nota: s.sub, icono: 'copiar', hacer: async () => { if (await S.copiar(s.sub)) S.aviso('Código copiado'); } }, { t: 'Copiar el enlace a esta puja', nota: 'Para alguien con acceso a la web', icono: 'fuera', hacer: async () => { if (await S.copiar(location.origin + location.pathname + '#mis-' + yo.replace(/_/g, '--'))) S.aviso('Enlace copiado'); } }].concat(S.editor && !D.nueva && D.estado !== 'archivada' ? [{ t: 'Archivar', nota: 'Sale de la lista; no se borra nada', icono: 'archivo', hacer: async () => { const antes = D.estado; if (await D.ponerEstado('archivada')) { S.ir('mis', { reemplazar: true }); S.aviso('Archivada', { accion: 'Deshacer', hacer: async () => { await D.ponerEstado(antes); if (S.paginaRuta === 'mis') S.mostrar('mis', { quieto: true }); } }); } } }] : []));
    };
  };

  S.paginas.mis = {
    t: 'Mis pujas',
    pintar(caja, arg) { el = caja; id = arg ? arg.replace(/--/g, '_') : null; if (id && !S.lote.has(id)) id = null; id ? pintarUna() : pintarLista(); },
    marcas() { if (!id) { const y = scrollY; lista(); scrollTo(0, y); } },
    pujas() { this.marcas(); },
    ocupada: () => !!(mesa && (mesa.sucio || mesa.conflicto)),
    salir() { dejar(); quitarMapa(); id = null; }
  };
})(window.S);
