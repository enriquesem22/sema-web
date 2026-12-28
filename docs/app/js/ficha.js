/* Ficha de una subasta: ventana sobre la página en la que estabas, con anterior y siguiente. */
(function (S) {
  'use strict';
  const h = S.h;
  const CAPAS = [['aerea', 'Aérea'], ['plano', 'Catastro'], ['260', 'Calle'], ['800', 'Barrio'], ['2400', 'Zona']];
  const capasDe = b => ((b.s && b.s.fo && b.s.fo.length) ? [['boe', 'Fotos']] : []).concat(S.tieneFoto(b) ? CAPAS : []);

  /* Anuncio oficial, leído en directo del BOE sin salir de la página */
  const verAnuncio = async (id, url) => {
    const v = S.ventana({ clase: 'v-texto', titulo: 'Anuncio ' + id, cuerpo: h`<div class="cargando chico" role="status">${S.marcaSvg()}<span class="oculto">Abriendo el anuncio</span></div>`, pie: S.url(url) ? h`<a class="b" href="${url}" target="_blank" rel="noopener">${S.i('fuera')}Abrir en el BOE</a>` : '' });
    try { const a = await S.leerAnuncio(id); S.pon(S.$('.v-cuerpo', v.el), h`<p class="gris">${a.org}. Publicado el ${S.fechaAnio(a.fecha.replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3T12:00:00'))} en el BOE núm. ${a.num}, página ${a.pag}.</p><div class="anuncio"><h3>${a.lugar}</h3>${a.txt.map(p => h`<p>${p}</p>`)}</div>`); if (S.url(a.url)) S.pon(S.$('.v-pie', v.el), h`<a class="b" href="${a.url}" target="_blank" rel="noopener">${S.i('fuera')}Abrir el PDF del BOE</a>`); S.conTeclado(v); }
    catch (e) { S.pon(S.$('.v-cuerpo', v.el), h`<p>El BOE no ha dado el texto ahora. Puedes leerlo en su página.</p>`); }
  };
  S.verAnuncio = verAnuncio;
  const nombreDoc = d => { const n = String(d.n || 'Documento').replace(/\.(pdf|png|jpe?g|html)$/i, '').replace(/^\d+\.\s*(?=\D)/, ''); return n === n.toLowerCase() ? S.mayus(n) : n === n.toUpperCase() && n.length > 6 && !/^BOE-/.test(n) ? S.mayus(n.toLowerCase()) : n; };
  S.nombreDoc = nombreDoc;
  const dato = (t, v, n) => h`<div><dt>${t}</dt><dd class="cif">${v}</dd>${n ? h`<dd class="gris">${n}</dd>` : ''}</div>`;
  const TITULOS = { pos: 'Situación posesoria', vis: 'Visitable', cargas: 'Cargas', tit: 'Título jurídico', ins: 'Inscripción registral', info: 'Información adicional', rc: 'Referencia catastral', idufir: 'IDUFIR', veh: 'Marca y modelo', mat: 'Matrícula' };

  /* Lo que se puede hacer con el código de una subasta; si ya cerró, también apartarla del Histórico */
  const opcionesSub = sub => { const ls = S.hist.filter(x => x.sub === sub), ap = S.archivada(sub), poner = si => { S.archivar(sub, si); S.aviso(si ? 'Ya no cuenta en el Histórico' : 'Vuelve a contar en el Histórico', { accion: 'Deshacer', hacer: () => S.archivar(sub, !si) }); }; return [{ t: 'Copiar el código', nota: sub, icono: 'copiar', hacer: async () => { if (await S.copiar(sub)) S.aviso('Código copiado'); } }].concat(S.sub.has(sub) ? [{ t: 'Copiar el enlace a esta ficha', nota: 'Para alguien con acceso a la web', icono: 'fuera', hacer: async () => { if (await S.copiar(location.origin + location.pathname + '#ficha-' + sub)) S.aviso('Enlace copiado'); } }] : []).concat(ls.length && S.editor ? [{ t: ap ? 'Devolver al Histórico' : 'Apartar del Histórico', nota: ap ? 'Ahora no cuenta' : 'Deja de contar en medianas y mapas', icono: 'historico', hacer: () => poner(!ap) }] : []); };
  let abierta = null;
  S.abrirFicha = (sub, o) => {
    o = o || {}; const s0 = S.sub.get(sub); if (!s0) { const x = S.hist.find(q => q.sub === sub); if (x) S.fichaHistorica(x); return; }
    if (abierta && S.ventanaArriba() === abierta.v) { abierta.ir(sub); return; }
    const lista = (o.lista || []).filter(x => S.sub.has(x)); let s = s0, lote = null, capa = s0.fo.length ? 'boe' : 'aerea', pest = 'resumen', f = null, mapa = null, situ = null;
    const v = S.ventana({ clase: 'v-ficha', sinMarco: true, etiqueta: 'Ficha de la subasta', ruta: 'ficha-' + sub, sinHistorial: o.sinHistorial, cuerpo: h`<div class="ficha"></div>`, alCerrar: () => { abierta = null; if (mapa) mapa.destruir(); if (situ) situ.destruir(); } });
    const raiz = S.$('.ficha', v.el), A = { v, ir: x => { s = S.sub.get(x); lote = null; capa = s.fo.length ? 'boe' : 'aerea'; pest = 'resumen'; f = null; pintar(); try { history.replaceState(history.state, '', '#ficha-' + x); } catch (e) { } } }; abierta = A;
    const varios = () => s.lotes.length > 1;
    /* En pantallas bajas lo que se abre quedaría fuera de la vista: las pestañas suben arriba del todo */
    const subirPestanas = () => { const d = S.$('.fi-der', raiz), c = getComputedStyle(d).overflowY === 'auto' ? d : S.$('.fi-todo', raiz), y = S.$('.pest', raiz).getBoundingClientRect().top - c.getBoundingClientRect().top; if (y > c.clientHeight * .4) c.scrollTo({ top: c.scrollTop + y, behavior: S.quieto() ? 'auto' : 'smooth' }); };
    const vecina = d => { const i = lista.indexOf(s.sub); return i < 0 ? null : lista[i + d] || null; };

    const pintar = () => {
      if (mapa) { mapa.destruir(); mapa = null; } if (situ) { situ.destruir(); situ = null; }
      const vivos = S.vivos(s), i = lista.indexOf(s.sub); if (!lote || !s.lotes.includes(lote)) lote = o.lote && s === s0 && S.lote.get(o.lote) || S.lotesVivos(s)[0] || s.lotes[0];
      const b = lote.b.find(x => !x.c) || lote.b[0] || {}, conInm = s.lotes.filter(l => l.b.some(x => !x.c)), vs = s.lotes.length > 1, c = S.cierre(s), res = S.resultado(lote), p = S.puja(lote), e = S.estado(s), mia = S.miPuja(lote.id), prep = mia || S.editor;
      const ref = b.t && !b.c && b.pv ? S.referencia(b.t, b.pv) : null, nd = f && f.sub === s.sub ? docsDe(lote).length : lote.nd;
      S.pon(raiz, h`
      <header class="fi-cab"><div class="fi-nav">${i >= 0 && lista.length > 1 ? h`<button type="button" class="b-ico" data-v="-1" aria-label="Anterior" ${vecina(-1) ? '' : S.crudo('disabled')}>${S.i('atras')}</button><span class="cif">${i + 1} de ${lista.length}</span><button type="button" class="b-ico" data-v="1" aria-label="Siguiente" ${vecina(1) ? '' : S.crudo('disabled')}>${S.i('siguiente')}</button>` : ''}</div><button type="button" class="fi-cod cif" data-cod aria-haspopup="menu" aria-label="Código ${s.sub}, opciones">${s.sub}${S.i('abajo')}</button><button type="button" class="b-ico" data-cerrar aria-label="Cerrar">${S.i('cerrar')}</button></header>
      <div class="fi-todo"><div class="fi-izq">
        <div class="fi-foto">${capasDe(b).length ? h`<button type="button" class="fi-abrir" data-visor aria-label="Ver la imagen en grande">${capa === 'boe' ? h`<span class="foto"><img data-foto="${s.sub}" data-capa="boe" alt="${s.fo[0].n}" decoding="async"></span>` : S.fotoHtml(b, { capa, oro: S.mia(s) })}</button>${capasDe(b).length > 1 ? h`<div class="fi-capas" role="group" aria-label="Qué se ve">${capasDe(b).map(x => h`<button type="button" data-capa="${x[0]}" aria-pressed="${capa === x[0]}">${x[1]}${x[0] === 'boe' && s.fo.length > 1 ? ' (' + s.fo.length + ')' : ''}</button>`)}</div>` : ''}` : S.fotoHtml(null)}</div>
        <div class="fi-donde"><p><b>${b.dir || 'Sin dirección en el anuncio'}</b><br>${[b.cp, b.mun, b.pvn || S.PROV[b.pv]].filter((x, k, a) => x && a.indexOf(x) === k).join(', ')}</p><p class="fi-enl" data-enl></p>${b.dud ? h`<p class="fi-ojo">${S.i('alerta')}<span>La dirección del anuncio no coincide con la del Catastro. <span data-comp></span></span></p>` : ''}</div>
        ${b.lat != null && !S.movil() ? h`<div class="fi-situ" data-situ></div>` : ''}
        ${vs ? h`<section class="fi-lotes"><h3>${s.lotes.length} lotes${conInm.length < s.lotes.length ? ', ' + conInm.length + ' con inmuebles' : ''}</h3><ul>${s.lotes.map(l => { const q = l.b.find(x => !x.c), m = q && S.marca(q); return h`<li class="${l === lote ? 'act' : ''}"><button type="button" data-lote="${l.id}" aria-pressed="${l === lote}"><b>Lote ${l.l}</b><span>${S.tituloLote(l)}</span><span class="cif">${S.eur(l.v)}</span>${m ? S.i(m === 'rev' ? 'revision' : 'descartadas', m === 'rev' ? 'oro' : 'apag') : ''}</button></li>`; })}</ul>${conInm.length > 1 && S.editor ? h`<button type="button" class="b" data-elegir>Elegir lotes</button>` : ''}</section>` : ''}
      </div><div class="fi-der">
        <div class="fi-tit"><h2>${vs ? S.tituloLote(lote) : S.titulo(s, s.inm.length ? s.inm : null)}</h2>${vs ? h`<p class="gris">Lote ${lote.l} de ${s.lotes.length}</p>` : ''}</div>
        <div class="fi-cierre${c.urge ? ' urge' : ''}${c.fin ? ' fin' : ''}">${S.i('reloj')}<p><b>${c.t}</b>${c.q && !c.fin ? h`<span>${S.mayus(c.q)}</span>` : c.duda ? h`<span>El resultado saldrá en la próxima lectura del portal</span>` : ''}</p></div>
        <div class="fi-cifras">${res && c.fin ? h`<div class="fi-g"><span>Resultado</span><b class="cif">${res.p != null ? S.eur2(res.p) : res.txt}</b>${res.pct ? h`<small>${S.pct(res.pct)} del valor de subasta</small>` : ''}</div>` : h`<div class="fi-g"><span>Última puja</span><b class="cif">${p.imp != null ? S.eur2(p.imp) : S.textoPuja(p)}</b><small>${p.imp != null && lote.v ? S.pct(p.imp / lote.v * 100) + ' del valor. ' : ''}${p.t ? 'Leída el ' + S.fechaHora(p.t) + (p.ses ? ', con tu sesión del BOE' : ', en la ficha pública') : 'Aún no se ha leído'}</small></div>`}<div class="fi-g"><span>Valor de subasta</span><b class="cif">${lote.v ? S.eur2(lote.v) : 'No consta'}</b>${lote.t && lote.t !== lote.v ? h`<small>Tasación ${S.eur2(lote.t)}</small>` : lote.t ? h`<small>Igual que la tasación</small>` : h`<small>Sin tasación en la ficha</small>`}</div></div>
        <dl class="fi-dl">${dato('Depósito para pujar', lote.d ? S.eur2(lote.d) : 'No consta')}${dato('Puja mínima', lote.m ? S.eur2(lote.m) : 'Sin mínimo')}${dato('Tramos', lote.tr ? S.eur2(lote.tr) : 'Sin tramos')}${lote.cr || s.cr ? dato('Deuda reclamada', S.eur2(lote.cr || s.cr)) : ''}${!b.c && b.t ? dato('Ocupación', S.OCUPACION[b.oc || 'nc'].replace('No consta si está ocupada', 'No consta')) : ''}${b.vh != null ? dato('Vivienda habitual', b.vh ? 'Sí' : 'No') : ''}</dl>
        <div class="pest" role="tablist" aria-label="Partes de la ficha">${[['resumen', 'Resumen'], ['docs', h`Documentos<span data-nd>${nd ? ' (' + nd + ')' : ''}</span>`], ['gastos', h`Gastos<span data-ng></span>`], ['zona', 'Parecidas'], ['ficha', 'Ficha del BOE']].map(([k, t]) => h`<button type="button" role="tab" id="t-${k}" data-p="${k}" aria-controls="p-${k}" aria-selected="${pest === k}" tabindex="${pest === k ? 0 : -1}">${t}</button>`)}</div>
        ${['resumen', 'docs', 'gastos', 'zona', 'ficha'].map(k => h`<div role="tabpanel" id="p-${k}" aria-labelledby="t-${k}" class="fi-p" ${pest === k ? '' : S.crudo('hidden')}>${k === 'zona' ? parecidas(b, lote, ref) : h`<p class="gris">Abriendo la ficha…</p>`}</div>`)}
      </div></div>
      <footer class="fi-pie">${!s.inm.length ? h`<p class="gris">Esta subasta no es de inmuebles.</p>` : h`${S.editor ? h`<button type="button" class="b des" data-e="des" aria-pressed="${e === 'des'}">${S.i(e === 'des' ? 'deshacer' : 'descartadas')}${e === 'des' ? 'Recuperar' : vs && conInm.length > 1 ? h`<span class="solo-pc">Descartar todo</span><span class="solo-movil">Descartar</span>` : 'Descartar'}</button><button type="button" class="b rev" data-e="rev" aria-pressed="${e === 'rev'}">${S.i('revision')}${e === 'rev' ? 'En revisión' : 'Revisar'}</button>` : S.estadoHtml(s) || h`<span class="gris">Sin clasificar</span>`}${prep ? h`<button type="button" class="b b-fuerte" data-puja>${S.i('mis')}${mia ? 'Ver mi puja' : 'Preparar puja'}</button>` : ''}`}</footer>`);
      S.pestanas(raiz, k => { pest = k; if (k === 'zona') pintarMapa(b); subirPestanas(); });
      A.gastos(); S.cargarFotos(raiz); if (pest === 'zona') pintarMapa(b); completar(b);
      const cs = S.$('[data-situ]', raiz); if (cs) { situ = new S.Mapa(cs, { dosDedos: true, nombre: 'Dónde está', alVerTodo: () => situ.centrar(b.lat, b.lon, 45, 300) }); situ.puntos([{ id: b.id, lat: b.lat, lon: b.lon, ine: b.ine, cl: S.mia(s) ? 'rev' : 'sin', txt: S.tipo(b.t) }]); situ.centrar(b.lat, b.lon, 45); }
    };

    /* Los documentos del lote que se mira: los suyos y los de toda la subasta, con el anuncio primero */
    const docsDe = l => (f.docs || []).filter(d => !d.l || !l.l || d.l === l.l).sort((a, b) => (b.t === 'anuncio') - (a.t === 'anuncio'));
    /* Lo que tarda más (textos, campos y documentos) entra después */
    const completar = async b => {
      const quien = s, enl0 = b.raw || {}, x = { gp: enl0.url_google_punto || enl0.url_google_direccion, cat: enl0.url_catastro };
      const enl = [[x.gp, 'Google Maps'], [x.cat, 'Catastro'], ['https://subastas.boe.es/detalleSubasta.php?idSub=' + s.sub, 'Portal del BOE']].filter(q => S.url(q[0]));
      S.pon(S.$('[data-enl]', raiz), enl.map(q => h`<a href="${q[0]}" target="_blank" rel="noopener">${q[1]}${S.i('fuera')}</a>`)); const dc = S.$('[data-comp]', raiz); if (dc) dc.textContent = enl0.direccion_comprobacion_detalle || '';
      if (!f || f.sub !== s.sub) { const habia = s.fo.length; try { const g = await S.fichaDe(s.sub); if (quien !== s || !raiz.isConnected) return; f = g; } catch (e) { if (quien === s) ['resumen', 'docs', 'ficha'].forEach(k => S.pon(S.$('#p-' + k, raiz), h`<p class="fi-ojo">${S.i('alerta')}<span>No se ha podido leer esta parte. <button type="button" class="b-texto" data-otra>Volver a intentarlo</button></span></p>`)); return; } if (!habia && s.fo.length) return pintar(); }
      const y = (f.bienes || {})[b.id] || {}, vacio = t => !t || /^(no consta|-+)$/i.test(String(t).trim());
      S.pon(S.$('#p-resumen', raiz), h`${lote.b.length > 1 ? h`<p class="fi-ojo info">${S.i('info')}<span>Este lote lleva ${lote.b.length} bienes juntos: ${lote.b.map(q => S.minus(S.tipo(q.t)) + (q.dir ? ' en ' + q.dir : '')).join('; ')}.</span></p>` : ''}${y.desc ? h`<div class="desc"><p>${y.desc}</p></div>` : h`<p class="gris">El anuncio no trae descripción.</p>`}<dl class="fi-tx">${Object.keys(TITULOS).filter(k => !vacio(y[k])).map(k => h`<div><dt>${TITULOS[k]}</dt><dd>${y[k]}</dd></div>`)}<div><dt>Quién la lleva</dt><dd>${s.aut || S.GRUPO[s.g]}${f.dirA ? h`<br>${f.dirA}` : ''}${f.tel ? h`<br><a href="tel:${f.tel.replace(/[^\d+]/g, '')}">${f.tel}</a>` : ''}${f.mail ? h`<br><a href="mailto:${f.mail}">${f.mail}</a>` : ''}</dd></div>${vacio(f.exp) ? '' : h`<div><dt>Cuenta del expediente</dt><dd class="cif">${f.exp}</dd></div>`}</dl>`);
      const de = S.$('.desc', raiz); if (de && de.scrollHeight > 190) { de.classList.add('corta'); const bt = S.nodo(h`<button type="button" class="b-texto">Leer entera</button>`); bt.addEventListener('click', () => { de.classList.remove('corta'); bt.remove(); }); de.after(bt); }
      const ds = docsDe(lote), ses = S.sesionBoe(s.sub), tn = S.$('[data-nd]', raiz); if (tn) tn.textContent = ds.length ? ' (' + ds.length + ')' : '';
      S.pon(S.$('#p-docs', raiz), h`${ses ? h`<p class="gris">Descargada con tu sesión del BOE el ${S.fechaHora(ses.en)}.</p>` : ds.some(d => d.t !== 'anuncio' && !d.ruta) ? h`<p class="gris">${S.estado(s) === 'rev' ? 'Para verlos aquí dentro, descárgala con tu sesión desde En revisión. Mientras, se abren en el portal.' : 'Se abren en el portal. Si la pones en revisión y la descargas con tu sesión, se verán aquí dentro.'}</p>` : ''}<ul class="docs">${ds.map(d => { const an = d.t === 'anuncio'; return h`<li><button type="button" data-doc="${f.docs.indexOf(d)}">${S.i(d.t === 'foto' ? 'foto' : 'documento')}<span><b>${an ? 'Anuncio oficial ' + (f.anuncio || '') : nombreDoc(d)}</b><small>${an ? 'Se lee aquí, texto completo' : [S.mayus(d.t), (d.m || '').toUpperCase(), S.pesoTxt(d.b)].filter(Boolean).join(', ')}</small></span>${!an && !d.ruta ? S.i('fuera') : ''}</button></li>`; })}</ul>${ds.length ? '' : h`<p class="gris">El portal no publica documentos de esta subasta.</p>`}`);
      const sec = new Map(); f.campos.filter(q => !q.lote || !lote.l || q.lote === lote.l).forEach(q => { const k = q.sec || 'Datos'; if (!sec.has(k)) sec.set(k, []); sec.get(k).push(q); });
      S.pon(S.$('#p-ficha', raiz), h`<p class="gris">${f.sesion ? 'Leída con tu sesión del BOE' : 'Tal como la publica el portal'}${f.leida ? ', el ' + S.fechaHora(f.leida) : ''}.</p>${[...sec].map(([t, qs]) => h`<h4>${t}</h4><dl class="fi-tx">${qs.map(q => h`<div><dt>${q.et}</dt><dd>${q.val || '—'}</dd></div>`)}</dl>`)}`);
    };
    const parecidas = (b, l, ref) => {
      if (!ref || ref.np < 5) return h`<p class="gris">Aún no hay bastantes subastas cerradas de este tipo en ${S.PROV[b.pv] || 'esta provincia'} para comparar.</p>`;
      return h`<p class="fi-ref">${S.mayus(S.tipos(b.t, 2))} en ${S.PROV[b.pv]}: la mitad cerró por encima del <b class="cif">${S.pct(ref.med)}</b> del valor y la mitad por debajo.${l.v ? h` Aquí ese ${S.pct(ref.med)} serían <b class="cif">${S.eur(l.v * ref.med / 100)}</b>.` : ''}</p><p class="gris">${S.num(ref.np)} subastas con precio conocido. Quedaron desiertas ${S.pct(ref.des)} de ${S.num(ref.n)}. Es una referencia de precio de cierre, no una tasación.</p><div class="fi-mapa"></div><ul class="cerca"></ul>`;
    };
    const pintarMapa = b => {
      const c = S.$('.fi-mapa', raiz); if (!c || mapa || b.lat == null) { if (c && b.lat == null) c.hidden = true; return; }
      const km = x => { const dy = (x.lat - b.lat) * 111.2, dx = (x.lon - b.lon) * 111.2 * Math.cos(b.lat * Math.PI / 180); return Math.hypot(dx, dy); };
      const xs = S.hist.filter(x => x.i && x.t === b.t && x.lat != null && x.r !== 'sus' && x.sub !== s.sub && x.pvc === b.pv).map(x => ({ x, km: km(x) })).sort((p, q) => p.km - q.km).slice(0, 8);
      mapa = new S.Mapa(c, { dosDedos: true, nombre: 'Subastas parecidas cerca', alTocar: ps => { if (ps && ps[0].h) S.fichaHistorica(ps[0].h); } });
      mapa.puntos([{ id: 'aqui', solo: 1, lat: b.lat, lon: b.lon, cl: 'rev', txt: 'Aquí', ine: b.ine }].concat(xs.map(q => ({ id: q.x.id, lat: q.x.lat, lon: q.x.lon, cl: 'sin', txt: q.x.pct != null ? S.pct(q.x.pct) : 'Desierta', h: q.x, ine: q.x.ine }))));
      mapa.listo.then(() => mapa && mapa.verTodo());
      S.pon(S.$('.cerca', raiz), xs.map(q => h`<li><button type="button" data-h="${q.x.id}"><span>${S.tipo(q.x.t)} en ${q.x.mun}<small>A ${q.km < 1 ? S.num(q.km * 1000) + ' m' : S.num(q.km) + ' km'}, cerró el ${S.fechaAnio(q.x.fc)}</small></span><b class="cif">${q.x.r === 'des' ? 'Desierta' : q.x.p != null ? S.eur(q.x.p) : 'Con pujas'}${q.x.pct != null ? h`<small>${S.pct(q.x.pct)} del valor</small>` : ''}</b></button></li>`));
    };

    raiz.addEventListener('click', async e => {
      const q = x => e.target.closest(x); let b;
      if ((b = q('[data-v]'))) return A.ir(vecina(+b.dataset.v));
      if ((b = q('.fi-capas [data-capa]'))) { capa = b.dataset.capa; S.$$('.fi-capas button', raiz).forEach(x => x.setAttribute('aria-pressed', x === b)); const bi = lote.b.find(x => !x.c), caja = S.$('.fi-abrir', raiz); S.pon(caja, capa === 'boe' ? h`<span class="foto"><img data-foto="${s.sub}" data-capa="boe" alt="${s.fo[0].n}" decoding="async"></span>` : S.fotoHtml(bi, { capa, oro: S.mia(s) })); S.cargarFotos(caja); return; }
      if (q('[data-otra]')) return completar(lote.b.find(x => !x.c) || lote.b[0] || {});
      if (q('[data-visor]')) return S.visorInm(lote.b.find(x => !x.c) || lote.b[0], capa);
      if ((b = q('[data-lote]'))) { lote = S.lote.get(b.dataset.lote); capa = 'aerea'; const y = S.$('.fi-lotes ul', raiz).scrollTop; pintar(); S.$('.fi-lotes ul', raiz).scrollTop = y; if (S.movil()) S.$('.fi-tit', raiz).scrollIntoView({ block: 'start' }); return; }
      if (q('[data-elegir]')) return S.elegirLotes(s);
      if ((b = q('[data-cod]'))) return S.menu(b, opcionesSub(s.sub));
      if ((b = q('[data-doc]'))) {
        const d = f.docs[+b.dataset.doc], ds = docsDe(lote); if (d.t === 'anuncio') return verAnuncio(f.anuncio || (/BOE-B-\d{4}-\d+/.exec(d.n + ' ' + d.u) || [])[0], d.u); if (d.k) return S.visorInm(lote.b.find(x => !x.c) || lote.b[0], 'boe', d.k - 1);
        if (!d.ruta) { if (S.url(d.u)) window.open(d.u, '_blank', 'noopener'); else S.aviso('Este documento no tiene enlace en el portal'); return; } const ve = ds.filter(x => x.ruta && x.t !== 'anuncio' && !x.k); return S.visorDocs(varios() ? S.tituloLote(lote) : S.titulo(s, s.inm.length ? s.inm : null), ve, ve.indexOf(d));
      }
      if ((b = q('[data-h]'))) return S.fichaHistorica(S.histDe.get(b.dataset.h));
      if ((b = q('[data-e]'))) return S.clasificar(s, b.dataset.e);
      if (q('[data-puja]')) { const id = lote.id; S.ir('mis-' + id.replace(/_/g, '--')); }
    });
    v.tecla = e => { const n = e.key === 'ArrowRight' ? vecina(1) : e.key === 'ArrowLeft' ? vecina(-1) : null; if (n) { e.preventDefault(); A.ir(n); } };
    A.gastos = () => { const n = S.gastosDe(s.sub, lote.l).length; S.$('[data-ng]', raiz).textContent = n ? ' (' + n + ')' : ''; S.pon(S.$('#p-gastos', raiz), S.gastosHtml(s.sub, lote.l)); };
    A.refrescar = pintar; A.releer = () => { f = null; pintar(); }; pintar();
  };
  S.on('marcas', () => { if (abierta) { const y = S.$('.fi-der', abierta.v.el), t = S.$('.fi-todo', abierta.v.el), a = y && y.scrollTop, b = t && t.scrollTop; abierta.refrescar(); if (a) S.$('.fi-der', abierta.v.el).scrollTop = a; if (b) S.$('.fi-todo', abierta.v.el).scrollTop = b; } });
  S.on('boe', () => { if (abierta) abierta.releer(); });
  S.on('gastos', () => { if (abierta) abierta.gastos(); });
  S.fichaAbierta = () => abierta;

  /* Subasta ya cerrada que solo está en el Histórico */
  S.fichaHistorica = x => {
    if (S.sub.has(x.sub)) return S.abrirFicha(x.sub, { lote: x.id });
    S.ventana({ clase: 'v-chica', titulo: S.tipo(x.t) + ' en ' + x.mun, cuerpo: h`<p class="gris">${S.GRUPO[x.g]}. Cerró el ${S.fechaAnio(x.fc)}${x.l ? ', lote ' + x.l : ''}.</p><div class="fi-cifras"><div class="fi-g"><span>Resultado</span><b class="cif">${x.r === 'con' ? (x.p != null ? S.eur(x.p) : 'Con pujas') : { des: 'Desierta', sus: 'Suspendida', nc: 'Sin resultado' }[x.r]}</b>${x.pct != null ? h`<small>${S.pct(x.pct)} del valor de subasta</small>` : x.rt ? h`<small>${x.rt}</small>` : ''}</div><div class="fi-g"><span>Valor de subasta</span><b class="cif">${S.eur(x.v)}</b>${x.ta ? h`<small>Tasación ${S.eur(x.ta)}</small>` : ''}</div></div><p class="nota">${S.zonaNombre(x.b || x.di || x.ine) !== undefined && (x.b || x.di) ? S.zonaNombre(x.b || x.di) + '. ' : ''}De esta subasta solo se guarda el resultado: no estaba en tu panel cuando se celebró.</p>`, pie: h`<button type="button" class="b" data-cod aria-haspopup="menu">${x.sub}${S.i('abajo')}</button><a class="b b-fuerte" href="https://subastas.boe.es/detalleSubasta.php?idSub=${x.sub}" target="_blank" rel="noopener">${S.i('fuera')}Portal del BOE</a>`, alAbrir: v => S.$('[data-cod]', v.el).addEventListener('click', e => S.menu(e.currentTarget, opcionesSub(x.sub))) });
  };
})(window.S);
