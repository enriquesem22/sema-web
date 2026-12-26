/* Piezas que se repiten: tarjeta, fila, cierre, puja, estado y acciones de clasificar. */
(function (S) {
  'use strict';
  const h = S.h;

  /* --- cierre --- */
  S.cierre = s => {
    if (!s.fc) return { t: 'La ficha no dice cuándo cierra', c: 'Sin fecha', q: '', f: '', fin: 1 };
    const hora = S.hora(s.fc);
    if (S.enPlazo(s)) { const r = S.diaRel(s.fc); return { t: 'Cierra ' + (r || 'el ' + S.semana(s.fc) + ' ' + S.fecha(s.fc)) + ' a las ' + hora, c: S.diaCorto(s.fc) + ', ' + hora, q: S.queda(s.fc), f: S.falta(s.fc), urge: s.fcT - S.ahora() < 1728e5 }; }
    if (S.pasada(s)) return { t: 'Tenía que cerrar ' + (S.diaRel(s.fc) || 'el ' + S.fecha(s.fc)) + ' a las ' + hora, c: S.fecha(s.fc), q: 'sin confirmar', f: 'sin confirmar', fin: 1, duda: 1 };
    if (s.ret) return { t: s.ret + '. Iba a cerrar el ' + S.fecha(s.fc), c: s.ret.split(' ')[0], q: S.minus(s.ret), f: 'iba a cerrar el ' + S.fecha(s.fc), fin: 1 };
    return { t: 'Cerró el ' + S.fecha(s.fc), c: S.fecha(s.fc), q: 'cerrada', f: 'cerrada', fin: 1 };
  };
  /* --- puja con su fecha de lectura --- */
  S.lineaPuja = p => p.imp != null ? h`<b class="cif">${S.eur(p.imp)}</b> <span class="gris">última puja, leída el ${S.fecha(p.t)}</span>` : p.t ? h`${S.textoPuja(p)} <span class="gris">el ${S.fecha(p.t)}</span>` : S.textoPuja(p);
  S.pujaCorta = p => p.t ? S.textoPuja(p) + (p.imp != null ? ' de puja' : '') + ' el ' + S.fecha(p.t) : S.textoPuja(p);

  S.est = e => ({ rev: h`<span class="est rev">${S.i('revision')}En revisión</span>`, des: h`<span class="est des">${S.i('descartadas')}Descartada</span>`, mis: h`<span class="est rev">${S.i('mis')}Con puja preparada</span>` })[e] || '';
  S.estadoHtml = s => s.lotes.some(l => S.pujaViva(l.id)) ? S.est('mis') : S.est({ rev: 'rev', des: 'des' }[S.estado(s)]);

  /* Datos que cambian la decisión, solo si constan */
  S.avisosDe = s => {
    const bs = S.vivos(s), a = [];
    if (bs.length > 1) { const n = S.lotesVivos(s).length; if (n > 1) a.push(n + ' lotes sueltos'); }
    if (bs.some(b => b.oc === 'conderecho')) a.push('Ocupada con derecho'); else if (bs.some(b => b.oc === 'sinderecho' || b.oc === 'desconocido')) a.push('Ocupada'); else if (bs.length && bs.every(b => b.oc === 'sin')) a.push('Sin ocupantes');
    if (bs.length === 1 && bs[0].vh === 1) a.push('Vivienda habitual'); if (bs.some(b => b.vi)) a.push('Se puede visitar');
    return a;
  };
  S.botonesMarca = (s, o) => {
    o = o || {}; const e = S.estado(s); if (!s.inm.length || !S.editor) return '';
    return h`<button type="button" class="b-ico con des" data-m="des" data-de="${s.sub}" aria-pressed="${e === 'des'}" aria-label="${e === 'des' ? 'Recuperar' : 'Descartar'}: ${S.titulo(s)}" title="${e === 'des' ? 'Recuperar' : 'Descartar'}">${S.i(e === 'des' ? 'deshacer' : 'descartadas')}</button><button type="button" class="b-ico con rev" data-m="rev" data-de="${s.sub}" aria-pressed="${e === 'rev'}" aria-label="${e === 'rev' ? 'Quitar de revisión' : 'Poner en revisión'}: ${S.titulo(s)}" title="${e === 'rev' ? 'Quitar de revisión' : 'Poner en revisión'}">${S.i('revision')}</button>`;
  };
  /* --- tarjeta con foto --- */
  S.tarjeta = (s, o) => {
    o = o || {}; const c = S.cierre(s), p = S.pujaSub(s), mia = S.mia(s), av = S.avisosDe(s), t = S.titulo(s);
    return h`<article class="tar${mia ? ' mia' : ''}" data-sub="${s.sub}">
      <div class="tar-f">${S.fotoSub(s, { oro: mia, alt: '' })}<span class="tar-c${c.urge ? ' urge' : ''}">${c.c}</span>${o.sel && S.editor ? h`<label class="tar-s"><input type="checkbox" class="marca" data-sel="${s.sub}" ${o.sel.has(s.sub) ? S.crudo('checked') : ''}><span class="oculto">Elegir ${t}</span></label>` : ''}</div>
      <div class="tar-t"><h3><a href="#ficha-${s.sub}" data-ficha="${s.sub}">${t}</a></h3><p class="gris tar-d">${S.direccion(s)}</p>
      <p class="cuando solo-movil"><b>${c.c}</b><span>${c.f}</span></p><p class="tar-v cif">${S.mayus(S.textoValor(s))}</p><p class="tar-p">${S.pujaCorta(p)}</p>${av.length ? h`<p class="tar-a">${av.map(x => h`<span>${x}</span>`)}</p>` : ''}</div>
      <div class="tar-b">${S.estadoHtml(s)}<span class="tar-m">${S.botonesMarca(s)}</span></div></article>`;
  };
  /* --- fila compacta --- */
  S.fila = (s, o) => {
    o = o || {}; const c = S.cierre(s), mia = S.mia(s);
    return h`<li class="fila" data-sub="${s.sub}">${S.fotoSub(s, { oro: mia, alt: '' })}<div class="fila-t"><h3><a href="#ficha-${s.sub}" data-ficha="${s.sub}">${o.titulo || S.titulo(s)}</a></h3><p class="gris">${S.direccion(s)}</p>${o.sinCierre ? '' : h`<p class="cuando"><b>${c.c}</b><span>${c.f}</span></p>`}</div>
      <div class="fila-n">${o.dcha || h`<b class="cif">${S.textoValor(s)}</b><span>${S.pujaCorta(S.pujaSub(s))}</span>`}</div>${o.botones === false ? '' : h`<div class="fila-b">${o.botones || S.botonesMarca(s)}</div>`}</li>`;
  };

  /* --- clasificar --- */
  S.clasificar = (s, estado, bs) => {
    if (S.soloMira()) return null; const quitar = !bs && S.estado(s) === estado; bs = bs || s.inm;
    if (quitar) return S.marcar(bs, null, S.titulo(s, bs) + (estado === 'rev' ? ' fuera de revisión' : ' recuperada'));
    if (estado === 'rev' && bs === s.inm && new Set(s.inm.map(b => b.lt)).size > 1) return S.elegirLotes(s);
    return S.marcar(bs, estado, S.titulo(s, bs) + (estado === 'rev' ? ' en revisión' : ' descartada' + (bs.length > 1 ? 's' : '')));
  };
  /* Varias a la vez, con un solo «Deshacer» */
  S.clasificarVarias = (ss, estado) => { const bs = [].concat(...ss.map(s => s.inm)); return S.marcar(bs, estado, S.varios(ss.length, 'subasta', 'subastas') + (estado === 'rev' ? ' en revisión' : estado === 'des' ? (ss.length === 1 ? ' descartada' : ' descartadas') : ' sin clasificar')); };

  /* Ventana para elegir qué lotes se quedan y cuáles no */
  S.elegirLotes = s => {
    const grupos = s.lotes.filter(l => l.b.some(b => !b.c));
    const est = new Map(grupos.map(l => [l.id, S.marca(l.b.find(b => !b.c))]));
    const fila = l => { const bs = l.b.filter(b => !b.c), e = est.get(l.id); return h`<li class="el-f" data-l="${l.id}"><div><b>${l.l ? 'Lote ' + l.l : 'Lote único'}: ${S.minus(S.tituloLote(l))}</b><p class="gris">${S.direccion(s, bs)}</p><p class="cif">${S.eur(l.v)}</p></div><div class="grupo-b" role="radiogroup" aria-label="Lote ${l.l || 1}">${[['des', 'Descartar'], ['no', 'Sin decidir'], ['rev', 'Revisar']].map(([k, t]) => h`<button type="button" class="chip" role="radio" data-e="${k}" aria-checked="${(e || 'no') === k}">${t}</button>`)}</div></li>`; };
    const v = S.ventana({ clase: 'v-lotes', titulo: 'Elegir lotes', cuerpo: h`<p class="nota">${S.titulo(s, s.inm)}. Se puja por cada lote por separado, así que puedes quedarte solo con los que te interesen.</p><p class="el-todos"><span>Todos a la vez:</span> <button type="button" class="b-texto" data-t="rev">Revisar</button> <button type="button" class="b-texto" data-t="des">Descartar</button></p><ul class="el">${grupos.map(fila)}</ul>`, pie: h`<button type="button" class="b" data-cerrar>Cancelar</button><button type="button" class="b b-fuerte" data-ok>Guardar</button>` });
    const pintar = () => S.$$('.el-f', v.el).forEach(li => S.$$('[data-e]', li).forEach(b => b.setAttribute('aria-checked', (est.get(li.dataset.l) || 'no') === b.dataset.e)));
    v.el.addEventListener('click', e => {
      const b = e.target.closest('[data-e]'); if (b) { est.set(b.closest('.el-f').dataset.l, b.dataset.e === 'no' ? null : b.dataset.e); pintar(); }
      const t = e.target.closest('[data-t]'); if (t) { grupos.forEach(l => est.set(l.id, t.dataset.t)); pintar(); }
      if (e.target.closest('[data-ok]')) {
        const antes = s.inm.map(b => [b, S.marca(b)]); v.cerrar();
        grupos.forEach(l => S.marcar(l.b.filter(b => !b.c), est.get(l.id), false));
        const n = [...est.values()].filter(x => x === 'rev').length;
        S.aviso(n ? S.varios(n, 'lote', 'lotes') + ' en revisión' : 'Lotes guardados', { accion: 'Deshacer', hacer: () => { ['rev', 'des', null].forEach(x => S.marcar(antes.filter(a => a[1] === x).map(a => a[0]), x, false)); } });
      }
    });
  };

  /* --- un solo sitio para los clics de toda la página --- */
  document.addEventListener('click', e => {
    if (e.defaultPrevented) return;
    const m = e.target.closest('[data-m]'); if (m) { e.preventDefault(); e.stopPropagation(); const s = S.sub.get(m.dataset.de); if (s) S.clasificar(s, m.dataset.m); return; }
    const ir = e.target.closest('[data-ir]'); if (ir) { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); S.ir(ir.dataset.ir); return; }
    const f = e.target.closest('[data-ficha]'); if (f && !e.target.closest('button:not([data-ficha]),input,label,select') ) { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); const l = f.closest('[data-lista]'); S.abrirFicha(f.dataset.ficha, { lista: l && S.listasFicha[l.dataset.lista] }); }
  });
  S.listasFicha = {};
})(window.S);
