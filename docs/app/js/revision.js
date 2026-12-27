/* En revisión y Descartadas. */
(function (S) {
  'use strict';
  const h = S.h;
  /* Barras finas para comparar puja, prevista y máxima sobre el mismo eje */
  S.barras = (filas, tope) => { const max = tope || Math.max(...filas.map(f => f.v || 0), 1) * 1.02; return h`<div class="bars">${filas.map(f => h`<div class="bar-f"><span>${f.t}</span><span class="bar-p">${f.v != null ? h`<i class="${f.c || ''}" style="width:${Math.max(1, Math.min(100, f.v / max * 100)).toFixed(1)}%"></i>` : ''}</span><b class="cif">${f.v != null ? S.eur(f.v) : f.sin || 'Sin dato'}</b></div>`)}</div>`; };

  const filaPlazo = s => {
    const c = S.cierre(s), ls = S.lotesVivos(s).filter(l => l.b.some(b => S.marca(b) === 'rev')), l = ls[0] || S.lotesVivos(s)[0], p = S.puja(l), mia = s.lotes.map(x => S.pujaViva(x.id)).find(Boolean), k = mia && S.cuentas(mia), ses = S.sesionBoe(s.sub), b = l.b.find(x => !x.c), ref = b && b.pv ? S.referencia(b.t, b.pv) : null;
    return h`<li class="rv" data-sub="${s.sub}">${S.fotoSub(s, { oro: true, alt: '' })}<div class="rv-t"><h3><a href="#ficha-${s.sub}" data-ficha="${s.sub}">${S.titulo(s, S.inmRev(s))}</a></h3><p class="gris">${S.direccion(s, S.inmRev(s))}</p>${ls.length > 1 || s.lotes.length > 1 ? h`<p>${ls.length === 1 ? 'Lote ' + ls[0].l : 'Lotes ' + ls.map(x => x.l).join(', ')} de ${s.lotes.length}</p>` : ''}<p class="rv-d">${S.i('documento')}${ses ? S.varios(ses.n, 'archivo', 'archivos') + ' bajados con tu sesión el ' + S.fecha(ses.en) : 'Sin descargar con tu sesión'}</p></div>
      <div class="rv-c${c.urge ? ' urge' : ''}"><b>${c.c}</b><span>${c.f}</span></div>
      <div class="rv-n">${S.barras([{ t: 'Valor', v: l.v, c: 'v' }, { t: 'Última puja', v: p.imp, sin: S.textoPuja(p) }].concat(k && k.maxima != null ? [{ t: 'Tu máxima', v: k.maxima, c: 'm' }] : ref && ref.np >= 5 && l.v ? [{ t: 'Cierre habitual', v: l.v * ref.med / 100, c: 'r' }] : []))}<p class="gris">${p.t ? 'Pujas leídas el ' + S.fechaHora(p.t) : ''}</p></div>
      <div class="rv-b">${mia || S.editor ? h`<button type="button" class="b ${mia ? '' : 'b-fuerte'}" data-ir="mis-${(mia ? mia.id : l.id).replace(/_/g, '--')}">${mia ? 'Ver mi puja' : 'Preparar puja'}</button>` : ''}<button type="button" class="b-ico con" data-op="${s.sub}" aria-label="Más opciones: ${S.titulo(s)}" aria-haspopup="menu">${S.i('puntos')}</button></div></li>`;
  };
  const cerradas = xs => S.movil() ? h`<ul class="filas">${xs.map(s => { const l = s.lotes.find(x => x.b.some(b => S.marca(b) === 'rev')) || s.lotes[0], r = S.resultado(l); return S.fila(s, { dcha: h`<b class="cif">${r ? r.txt : 'Sin leer'}</b><span>${r && r.pct ? S.pct(r.pct) + ' del valor' : 'Valor ' + S.eur(l.v)}</span>`, botones: S.editor ? h`<button type="button" class="b-texto" data-fuera="${s.sub}">Quitar de revisión</button>` : false }); })}</ul>` : h`<div class="tabla-c"><table class="t"><thead><tr><th>Cerró</th><th>Inmueble</th><th class="der">Valor</th><th class="der">Resultado</th><th class="der">Sobre el valor</th><th><span class="oculto">Quitar</span></th></tr></thead><tbody>${xs.map(s => { const l = s.lotes.find(x => x.b.some(b => S.marca(b) === 'rev')) || s.lotes[0], r = S.resultado(l); return h`<tr data-ficha="${s.sub}" data-sub="${s.sub}"><td class="nowrap">${S.cierre(s).c}</td><td><a href="#ficha-${s.sub}" data-ficha="${s.sub}"><b>${S.titulo(s, S.inmRev(s))}</b></a><small>${S.direccion(s, S.inmRev(s))}</small></td><td class="der">${S.eur(l.v)}</td><td class="der"><b>${r ? r.txt : 'Sin leer'}</b></td><td class="der">${r && r.pct ? S.pct(r.pct) : '—'}</td><td class="der">${S.editor ? h`<button type="button" class="b-ico" data-fuera="${s.sub}" aria-label="Quitar de revisión: ${S.titulo(s)}" title="Quitar de revisión">${S.i('cerrar')}</button>` : ''}</td></tr>`; })}</tbody></table></div>`;

  /* El mapa lleva lo que sigue vivo; las ya cerradas van debajo, a todo el ancho, y no salen en él */
  let el = null, pv = '', mapa = null, a = [], z = [];
  const lista = () => {
    if (!el) return; const todas = S.listas.revision(), xs = todas.filter(s => !pv || S.inmRev(s).some(b => b.pv === pv)), conMapa = S.mapaPuesto('conMapaRev'); a = xs.filter(S.viva).sort(S.porCierre); z = xs.filter(s => !S.viva(s)).sort((x, y) => y.fcT - x.fcT);
    S.listasFicha.rev = a.map(s => s.sub); S.listasFicha.revfin = z.map(s => s.sub); S.$('[data-n]', el).textContent = S.recuento(xs);
    S.pon(S.$('[data-provs]', el), [['', 'Todas']].concat(S.ORDEN_PROV.map(p => [p, S.PROV[p]])).map(([k, t]) => { const n = todas.filter(s => !k || S.inmRev(s).some(b => b.pv === k)).length; return n || !k ? h`<button type="button" class="chip" data-pv="${k}" aria-pressed="${pv === k}">${t} <span class="cif">${n}</span></button>` : ''; }));
    S.pon(S.$('[data-res]', el), a.length ? h`<ul class="rvs">${a.map(filaPlazo)}</ul><p class="nota rv-nota">Cierre habitual: el valor de subasta por la mediana de cierre de su tipo y provincia en tu Histórico. Es una referencia, no una tasación.</p>` : h`<div class="vacio"><h3>Nada en revisión${pv ? ' en ' + S.PROV[pv] : ''}${z.length ? ' que no haya cerrado' : ''}</h3><p>Pon en revisión las subastas que quieras estudiar.</p>${S.editor ? h`<button type="button" class="b b-fuerte" data-clasificar>Clasificar una a una</button>` : ''}</div>`);
    const f = S.$('[data-fin]', el); f.hidden = !z.length; S.pon(f, z.length ? h`<div class="sec-c"><h2>Ya cerradas</h2><p>Con su resultado</p>${S.editor ? h`<button type="button" class="b-texto" data-limpiar>Quitarlas de revisión</button>` : ''}</div>${cerradas(z)}` : '');
    S.$('[data-vermapa]', el).hidden = !a.length; S.$('.ex', el).classList.toggle('con-mapa', conMapa && a.length > 0); if (mapa) S.ponerPuntos(el, mapa, S.aPuntos(a, S.inmRev), a.length); S.cargarFotos(el);
  };
  const enVentana = () => { const ps = S.aPuntos(a, S.inmRev); S.ventanaMapa({ titulo: S.enMapa(ps.length, a.length, 'subasta', 'subastas'), puntos: ps, lista: S.listasFicha.rev, fila: id => S.fila(S.sub.get(id), { bs: S.inmRev(S.sub.get(id)), botones: false }) }); };
  S.paginas.revision = {
    t: 'En revisión',
    pintar(caja) {
      el = caja; const conMapa = S.mapaPuesto('conMapaRev');
      S.pon(el, h`<header class="cab"><div class="cab-t"><h1>En revisión</h1><p data-n></p></div><div class="cab-b">${S.botonMapa(conMapa)}${S.editor ? h`<button type="button" class="b" data-boe>${S.boeBoton()}</button>` : ''}</div></header>
      <div class="chips ex-p" data-provs role="group" aria-label="Provincia"></div>
      <div class="ex"><section data-lista="rev"><h2 class="oculto">Sin cerrar</h2><div data-res></div></section>${conMapa ? S.huecoMapa() : ''}</div>
      <section class="sec" data-lista="revfin" data-fin hidden></section>`);
      if (conMapa) mapa = S.mapaJunto(el, 'sub', { nombre: 'Mapa de las subastas en revisión', alTocar: ps => ps && S.abrirFicha(ps[0].id, { lista: ps.length > 1 ? ps.map(p => p.id) : S.listasFicha.rev }) });
      lista(); if (mapa) mapa.listo.then(() => mapa && mapa.verTodo());
      el.onclick = async e => {
        const c = x => e.target.closest(x); let b;
        if ((b = c('[data-pv]'))) { pv = b.dataset.pv; lista(); if (mapa) mapa.verTodo(500); const n = S.$('[data-pv="' + pv + '"]', el); if (n) n.focus({ preventScroll: true }); }
        else if (c('[data-vermapa]')) { if (!S.mapaCabe()) return enVentana(); S.memoria.poner('conMapaRev', !conMapa); this.salir(); this.pintar(caja); S.$('[data-vermapa]', caja).focus({ preventScroll: true }); }
        else if (c('[data-boe]')) S.ventanaBoe();
        else if ((b = c('[data-fuera]'))) { e.stopPropagation(); const s = S.sub.get(b.dataset.fuera); S.marcar(S.inmRev(s), null, S.titulo(s) + ' fuera de revisión'); }
        else if (c('[data-limpiar]')) { if (await S.confirmar({ titulo: 'Quitar las cerradas', texto: S.varios(z.length, 'subasta ya cerrada saldrá', 'subastas ya cerradas saldrán') + ' de revisión. Siguen en el Histórico con su resultado.', si: 'Quitar de revisión' })) S.marcar([].concat(...z.map(S.inmRev)), null, S.varios(z.length, 'cerrada', 'cerradas') + ' fuera de revisión'); }
        else if ((b = c('[data-op]'))) { const s = S.sub.get(b.dataset.op); S.menu(b, (!S.editor ? [] : [{ t: 'Quitar de revisión', icono: 'revision', hacer: () => S.marcar(S.inmRev(s), null, S.titulo(s) + ' fuera de revisión') }, { t: 'Descartar', icono: 'descartadas', hacer: () => S.marcar(s.inm, 'des', S.titulo(s) + ' descartada') }].concat(new Set(s.inm.map(x => x.lt)).size > 1 ? [{ t: 'Elegir lotes', icono: 'subastas', hacer: () => S.elegirLotes(s) }] : []).concat(['-'])).concat([{ t: 'Copiar el código', nota: s.sub, icono: 'copiar', hacer: async () => { if (await S.copiar(s.sub)) S.aviso('Código copiado'); } }])); }
      };
    },
    marcas() { const y = scrollY; lista(); scrollTo(0, y); },
    pujas() { this.marcas(); },
    salir() { if (mapa) { mapa.destruir(); mapa = null; } if (el) el.onpointerover = null; el = null; }
  };

  /* --- Descartadas --- */
  let ed = null, dq = '', dl = 40, ds = new Set(), dp = '';
  S.paginas.descartadas = {
    t: 'Descartadas',
    pintar(caja) {
      ed = caja; dl = 40; ds = new Set();
      S.pon(ed, h`<header class="cab"><div class="cab-t"><h1>Descartadas</h1><p data-n></p></div></header><div class="ex-h"><div class="con-ico ex-q">${S.i('buscar')}<input class="in" type="search" placeholder="Calle, municipio o código SUB" aria-label="Buscar en descartadas" value="${dq}"></div></div><div class="chips ex-p" data-provs role="group" aria-label="Provincia"></div><h2 class="oculto">Lista</h2><div data-res data-lista="des"></div><div class="elegidas" hidden role="region" aria-label="Elegidas"></div>`);
      const i = S.$('input', ed); i.addEventListener('input', S.esperar(() => { dq = i.value.trim(); dl = 40; this.lista(); }, 160));
      ed.onclick = e => {
        const c = x => e.target.closest(x); let b;
        if ((b = c('[data-rec]'))) { e.stopPropagation(); const s = S.sub.get(b.dataset.rec); S.marcar(s.inm.filter(x => S.marca(x) === 'des'), null, S.titulo(s) + ' recuperada'); }
        else if ((b = c('[data-pv]'))) { dp = b.dataset.pv; dl = 40; this.lista(); S.$('[data-pv="' + dp + '"]', ed).focus({ preventScroll: true }); }
        else if (c('[data-mas]')) { dl += 40; const y = scrollY; this.lista(); scrollTo(0, y); }
        else if (c('[data-rectodo]')) { const ss = [...ds].map(x => S.sub.get(x)); ds.clear(); S.marcar([].concat(...ss.map(s => s.inm.filter(x => S.marca(x) === 'des'))), null, S.varios(ss.length, 'recuperada', 'recuperadas')); }
        else if (c('[data-selfin]')) { ds.clear(); this.lista(); }
      };
      ed.onchange = e => { const x = e.target.dataset.sel; if (x) { e.target.checked ? ds.add(x) : ds.delete(x); this.barra(); } };
      this.lista();
    },
    barra() { const b = S.$('.elegidas', ed); b.hidden = !ds.size; S.pon(b, h`<b class="cif">${S.varios(ds.size, 'elegida', 'elegidas')}</b><span class="hueco-f"></span><button type="button" class="b" data-rectodo>${S.i('deshacer')}Recuperar</button><button type="button" class="b-ico" data-selfin aria-label="Quitar la selección">${S.i('cerrar')}</button>`); },
    lista() {
      const todas = S.listas.descartadas().sort((a, b) => S.viva(b) - S.viva(a) || (S.viva(a) ? S.porCierre(a, b) : b.fcT - a.fcT)), enPv = (s, p) => !p || s.inm.some(b => S.marca(b) === 'des' && b.pv === p), w = S.norm(dq).split(/\s+/).filter(Boolean), xs = todas.filter(s => { const t = S.norm(s.sub + ' ' + s.inm.map(b => (b.dir || '') + ' ' + (b.mun || '') + ' ' + b.t).join(' ')); return enPv(s, dp) && w.every(q => t.includes(q)); }), vivas = todas.filter(S.viva).length;
      S.listasFicha.des = xs.map(s => s.sub); S.pon(S.$('[data-n]', ed), h`${S.varios(todas.length, 'subasta', 'subastas')} con algún inmueble descartado, ${vivas} aún sin cerrar`);
      S.pon(S.$('[data-provs]', ed), [['', 'Todas']].concat(S.ORDEN_PROV.map(p => [p, S.PROV[p]])).map(([k, t]) => h`<button type="button" class="chip" data-pv="${k}" aria-pressed="${dp === k}">${t} <span class="cif">${todas.filter(s => enPv(s, k)).length}</span></button>`));
      S.pon(S.$('[data-res]', ed), xs.length && S.movil() ? h`<ul class="filas">${xs.slice(0, dl).map(s => { const bs = s.inm.filter(b => S.marca(b) === 'des'), r = !S.enPlazo(s) && S.resultado(bs[0].lt); return S.fila(s, { titulo: S.titulo(s, bs), dcha: r ? h`<b class="cif">${r.txt}</b>${r.pct ? h`<span>${S.pct(r.pct)} del valor</span>` : ''}` : h`<b class="cif">${S.textoValor(s)}</b>`, botones: S.editor ? h`<button type="button" class="b-texto" data-rec="${s.sub}">Recuperar</button>` : false }); })}</ul>${xs.length > dl ? h`<button type="button" class="b mas" data-mas>Ver ${Math.min(40, xs.length - dl)} más, de ${xs.length - dl}</button>` : ''}` : xs.length ? h`<div class="tabla-c"><table class="t"><thead><tr><th><span class="oculto">Elegir</span></th><th>Cierre</th><th>Inmueble</th><th class="der">Valor</th><th>Resultado</th><th><span class="oculto">Recuperar</span></th></tr></thead><tbody>${xs.slice(0, dl).map(s => { const bs = s.inm.filter(b => S.marca(b) === 'des'), r = !S.enPlazo(s) && S.resultado(bs[0].lt); return h`<tr data-ficha="${s.sub}"><td>${S.editor ? h`<input type="checkbox" class="marca" data-sel="${s.sub}" ${ds.has(s.sub) ? S.crudo('checked') : ''} aria-label="Elegir ${S.titulo(s, bs)}">` : ''}</td><td class="nowrap">${S.cierre(s).c}<small>${S.cierre(s).f}</small></td><td><a href="#ficha-${s.sub}" data-ficha="${s.sub}"><b>${S.titulo(s, bs)}</b></a><small>${S.direccion(s, bs)}</small></td><td class="der">${S.textoValor(s)}</td><td>${r ? r.txt : '—'}${r && r.pct ? h`<small>${S.pct(r.pct)} del valor</small>` : ''}</td><td class="der">${S.editor ? h`<button type="button" class="b-texto" data-rec="${s.sub}">Recuperar</button>` : ''}</td></tr>`; })}</tbody></table></div>${xs.length > dl ? h`<button type="button" class="b mas" data-mas>Ver ${Math.min(40, xs.length - dl)} más, de ${xs.length - dl}</button>` : ''}` : h`<div class="vacio"><h3>${dq ? 'Nada con «' + dq + '»' : 'No has descartado ninguna'}</h3></div>`); this.barra(); S.cargarFotos(ed);
    },
    marcas() { const y = scrollY; this.lista(); scrollTo(0, y); },
    salir() { if (ed) ed.onchange = null; }
  };
})(window.S);
