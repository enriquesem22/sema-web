/* Hoy: qué cierra, qué sigues y qué queda por clasificar. */
(function (S) {
  'use strict';
  const h = S.h;

  const dias = () => {
    const m = new Map(); S.listas.subastas().filter(S.enPlazo).forEach(s => { const d = S.diaIso(s.fc); if (!m.has(d)) m.set(d, { d, mias: [], otras: [] }); m.get(d)[S.mia(s) ? 'mias' : 'otras'].push(s); });
    return [...m.values()].sort((a, b) => a.d < b.d ? -1 : 1);
  };
  const diaTxt = d => { const r = S.diaRel(d + 'T12:00:00'); return r ? S.mayus(r) : 'El ' + S.semana(d + 'T12:00:00') + (S.diasHasta(d + 'T12:00:00') > 6 ? ' ' + S.fecha(d + 'T12:00:00') : ''); };

  /* Perfil de cierres: cada torre es un día, con el corte inclinado del logotipo; en dorado, las tuyas */
  const torres = ds => {
    if (!ds.length) return ''; const max = Math.max(...ds.map(x => x.mias.length + x.otras.length)), out = []; let prev = S.diaIso(S.ahora());
    ds.forEach((x, i) => {
      const hueco = Math.round((Date.parse(x.d) - Date.parse(prev)) / 864e5) - (i ? 1 : 0); if (hueco > 0) out.push(h`<span class="hueco" style="--n:${hueco}"></span>`); prev = x.d;
      const n = x.mias.length + x.otras.length, f = x.d + 'T12:00:00';
      out.push(h`<button type="button" class="torre" data-dia="${x.d}" aria-label="${S.fechaLarga(f)}: ${S.varios(n, 'subasta', 'subastas')}${x.mias.length ? ', ' + x.mias.length + ' de las que sigues' : ''}"><span class="to-n cif">${n}</span><span class="to-b" style="--h:${(n / max).toFixed(3)}"><i class="to-o" style="flex:${x.otras.length}"></i>${x.mias.length ? h`<i class="to-m" style="flex:${x.mias.length}"></i>` : ''}</span><span class="to-d">${S.diaRel(f) === 'hoy' ? 'Hoy' : S.mayus(S.semanaCorta(f))}<br>${S.fecha(f)}<b>${x.mias.length ? S.varios(x.mias.length, 'tuya', 'tuyas') : ''}</b></span></button>`);
    });
    return h`<div class="torres">${out}</div>`;
  };
  /* Tarjeta de lo que sigue Enrique: cierre, puja y su máxima */
  const sigo = s => {
    const c = S.cierre(s), l = s.lotes.find(x => S.pujaViva(x.id)) || S.lotesVivos(s)[0], m = S.pujaViva(l.id), p = m ? S.puja(l) : S.pujaSub(s), k = m && S.cuentas(m), sit = k && S.situacion(k, p);
    return h`<li class="sigo" data-sub="${s.sub}">${S.fotoSub(s, { oro: true, alt: '' })}<div class="sigo-t"><h3><a href="#ficha-${s.sub}" data-ficha="${s.sub}">${S.titulo(s)}</a></h3><p class="gris una">${S.direccion(s)}</p><p class="cuando"><b>${c.c}</b><span>${c.f}</span></p><p class="una">${S.pujaCorta(p)}</p>${sit ? h`<p class="${sit.mal ? 'pasa' : 'fuerte'}">${sit.corto}</p>` : k && k.maxima != null ? h`<p class="fuerte">Tu máxima: ${S.eur(k.maxima)}</p>` : ''}</div></li>`;
  };

  S.paginas.hoy = {
    t: 'Hoy',
    pintar(el) {
      const ds = dias(), pend = S.listas.pendientes().sort(S.porCierre), rev = S.subs.filter(s => S.enPlazo(s) && S.mia(s)).sort(S.porCierre), mio = ds.find(x => x.mias.length);
      const fin = S.subs.filter(s => !S.enPlazo(s) && S.mia(s)).sort((a, b) => b.fcT - a.fcT), nMov = S.movil() ? 4 : 8;
      S.listasFicha.sigo = rev.map(s => s.sub); S.listasFicha.fin = fin.map(s => s.sub); S.listasFicha.pend = pend.map(s => s.sub);
      const tit = mio ? diaTxt(mio.d) + (mio.mias.length === 1 ? ' cierra una de las que sigues' : ' cierran ' + mio.mias.length + ' de las que sigues') : ds.length ? diaTxt(ds[0].d) + ' cierran ' + S.varios(ds[0].otras.length, 'subasta', 'subastas') + ' sin clasificar' : 'No hay ninguna subasta abierta';
      S.pon(el, h`<header class="cab"><div class="cab-t"><h1>${S.fechaLarga(S.ahora())}</h1><p>Última lectura del portal: ${S.fechaHora(S.mio.generado)}</p></div><div class="cab-b"><button type="button" class="b" data-buscar>${S.i('buscar')}Buscar</button></div></header>
      <section class="cielo sobre-navy"><div class="cielo-t"><h2>${tit}</h2>${pend.length ? h`<p>Te ${pend.length === 1 ? 'queda una' : 'quedan ' + pend.length} por clasificar y la primera cierra ${S.diaRel(pend[0].fc) || 'el ' + S.fecha(pend[0].fc)} a las ${S.hora(pend[0].fc)}.</p>` : ds.length ? h`<p>Lo tienes todo clasificado.</p>` : h`<p>La lista se renueva cada noche con lo que publica el portal.</p>`}
        <ul class="ley"><li><i class="k-m"></i>Las que sigues</li><li><i class="k-o"></i>Sin clasificar</li></ul></div>${torres(ds)}</section>
      <section class="sec hoy-pz">${S.tocaHoy()}</section>
      <section class="sec" data-lista="sigo"><div class="sec-c"><h2>Lo que sigues</h2><p>${S.varios(rev.length, 'subasta en plazo', 'subastas en plazo')}</p><a class="b-texto" href="#revision" data-ir="revision">Ver en revisión</a></div>${rev.length ? h`<ul class="sigos">${rev.slice(0, nMov).map(sigo)}</ul>${rev.length > nMov ? h`<button type="button" class="b sigos-mas" data-mas>Ver las ${rev.length - nMov} que faltan</button>` : ''}` : h`<div class="vacio"><h3>Aún no sigues ninguna</h3><p>Pon en revisión las que te interesen y saldrán aquí por orden de cierre.</p>${S.editor ? h`<button type="button" class="b b-fuerte" data-clasificar>Clasificar</button>` : ''}</div>`}</section>
      <div class="hoy-2"><section class="sec por" data-lista="pend"><div class="sec-c"><h2>Sin clasificar</h2></div>${pend.length ? h`<div class="por-c"><div class="por-f" aria-hidden="true">${pend.filter(s => s.inm.some(b => b.f)).slice(0, 6).map(s => S.fotoSub(s, { alt: '' }))}</div><div class="por-t"><p><b class="cif">${pend.length}</b> ${pend.length === 1 ? 'subasta en plazo que aún no has mirado' : 'subastas en plazo que aún no has mirado'}.${S.editor ? ' Pásalas de una en una: descartar, revisar o dejar para luego.' : ''}</p>${S.editor ? h`<button type="button" class="b b-fuerte" data-clasificar>Clasificar una a una</button>` : ''}<a class="b-texto" href="#subastas" data-ir="subastas">Verlas en la lista</a></div></div>` : h`<p class="gris">No queda ninguna.</p>`}</section>
      <section class="sec" data-lista="fin"><div class="sec-c"><h2>Han cerrado</h2><p>De las que seguías</p></div>${fin.length ? h`<ul class="res">${fin.slice(0, 5).map(s => { const l = S.lotesVivos(s)[0], r = S.resultado(l); return h`<li><a href="#ficha-${s.sub}" data-ficha="${s.sub}"><span><b>${S.titulo(s)}</b><small>${S.direccion(s)}, ${S.fecha(s.fc)}</small></span><span class="der"><b class="cif">${r ? r.txt : 'Sin leer'}</b>${r && r.pct ? h`<small>${S.pct(r.pct)} del valor</small>` : ''}</span></a></li>`; })}</ul>` : h`<p class="gris">Ninguna todavía.</p>`}</section></div>`);
      const mas = S.$('[data-mas]', el); if (mas) mas.addEventListener('click', () => { S.$('.sigos', el).insertAdjacentHTML('beforeend', String(h`${rev.slice(nMov).map(sigo)}`)); mas.remove(); S.cargarFotos(el); });
      this.pizarra = () => S.pon(S.$('.hoy-pz', el), S.tocaHoy());
      el.onclick = e => { const t = e.target.closest('[data-dia]'); if (t) S.ventanaDia(t.dataset.dia); };
    }
  };

  /* --- ventana de un día: lista a un lado, mapa al otro --- */
  S.diaDe = { fin: s => s.ret ? null : S.diaIso(s.fc), ini: s => s.fi ? S.diaIso(s.fi) : null, reg: s => s.reg ? S.diaIso(s.reg) : null };
  S.ventanaDia = (d, ev, pv) => {
    ev = ev || 'fin'; const todas = S.subs.filter(s => s.inm.length && S.diaDe[ev](s) === d && (!pv || s.inm.some(b => b.pv === pv))).sort((a, b) => (S.mia(b) ? 1 : 0) - (S.mia(a) ? 1 : 0) || S.porCierre(a, b));
    const f = d + 'T12:00:00', clave = 'dia' + d; let ver = 'vivas';
    const vis = () => todas.filter(s => ver === 'des' ? S.estado(s) === 'des' : S.estado(s) !== 'des');
    let mapa = null; const quitar = () => S.off('marcas', pintar);
    const v = S.ventana({ clase: 'v-dia', titulo: S.fechaLarga(f) + { fin: '', ini: ': empiezan', reg: ': nuevas en el panel' }[ev], cuerpo: h`<div class="dia"><div class="dia-l"></div><div class="dia-m"></div></div>`, alCerrar: () => { if (mapa) mapa.destruir(); quitar(); } });
    function pintar() {
      const xs = vis(); S.listasFicha[clave] = xs.map(s => s.sub); const nd = todas.filter(s => S.estado(s) === 'des').length;
      S.pon(S.$('.dia-l', v.el), h`<div class="chips"><button type="button" class="chip" data-ver="vivas" aria-pressed="${ver === 'vivas'}">Sin descartar <span class="cif">${todas.length - nd}</span></button><button type="button" class="chip" data-ver="des" aria-pressed="${ver === 'des'}">Descartadas <span class="cif">${nd}</span></button></div>${xs.length ? h`<ul class="filas" data-lista="${clave}">${xs.map(s => S.fila(s))}</ul>` : h`<p class="gris">Ninguna.</p>`}`);
      S.cargarFotos(v.el); if (mapa) mapa.puntos(S.aPuntos(xs));
    }
    S.on('marcas', pintar); pintar();
    if (!S.movil()) { mapa = new S.Mapa(S.$('.dia-m', v.el), { nombre: 'Subastas de ese día', alTocar: ps => ps && S.abrirFicha(ps[0].id, { lista: S.listasFicha[clave] }) }); mapa.puntos(S.aPuntos(vis())); mapa.listo.then(() => mapa.verTodo()); }
    v.el.addEventListener('click', e => { const b = e.target.closest('[data-ver]'); if (b) { ver = b.dataset.ver; pintar(); } });
  };
  /* Subastas a puntos del mapa: uno por subasta, con su valor */
  S.aPuntos = ss => ss.map(s => { const b = S.vivos(s).find(x => x.lat != null); if (!b) return null; const v = S.valores(s); return { id: s.sub, lat: b.lat, lon: b.lon, ine: b.ine, cl: S.mia(s) ? 'rev' : S.estado(s) === 'des' ? 'des' : 'sin', txt: v ? S.mini(v.min) + (v.n > 1 && v.max !== v.min ? '+' : '') : '?', globo: h`<b>${S.titulo(s)}</b>${S.direccion(s)}<br><span class="cif">${S.textoValor(s)}</span>, ${S.minus(S.cierre(s).c)}` }; }).filter(Boolean);
})(window.S);
