/* Visor a pantalla completa: fotos, satélite en directo del IGN y documentos (PDF.js), sin salir de la página.
   Cada elemento: { t, pie, tipo: 'img' | 'sat' | 'pdf' | 'nada', … } */
(function (S) {
  'use strict';
  const h = S.h, D = document;

  /* ---------- satélite en directo (satelite-directo.js): foto PNOA, nombres del IGN y parcelas del Catastro ---------- */
  const SAT = { ancho: 10000, libre: 15000, mppMin: .12 };   // metros que se ven como mucho, hasta dónde se puede mover y metros por píxel al máximo
  const AVISO_CAT = { cargando: 'Cargando parcelas…', tarda: 'El Catastro tarda en responder. Sigo intentándolo…', fallo: 'El Catastro no responde. Mueve el mapa para volver a intentarlo.', lejos: 'Acércate para ver las parcelas', listo: '' };
  /* o: { metros, parcelas, alFallar } */
  S.Satelite = function (caja, b, o) {
    const m = this, el = S.nodo(h`<div class="sat" tabindex="0" role="application" aria-label="Vista satélite. Arrastra para moverte y acerca o aleja con la rueda, dos dedos o los botones"><div class="sat-l"></div><span class="chincheta oro sat-p" aria-hidden="true"></span><div class="sat-e" aria-hidden="true"><i></i><span></span></div><p class="sat-a" role="status" hidden></p></div>`);
    S.pon(caja, ''); caja.appendChild(el); let W = 0, H = 0, mpp0 = 1, t = d3.zoomIdentity, metros = o.metros, parcelas = false, vivo = true;
    const directo = window.SPSAT.directo(S.$('.sat-l', el), { lat: b.lat, lon: b.lon }, () => { if (vivo) { m.destruir(); o.alFallar(); } }), aviso = S.$('.sat-a', el), regla = S.$('.sat-e i', el), rtxt = S.$('.sat-e span', el), pin = S.$('.sat-p', el);
    const pintar = () => { directo.pintar(t, W, H, mpp0); pin.style.transform = 'translate(' + (t.x + t.k * W / 2) + 'px,' + (t.y + t.k * H / 2) + 'px)'; const mpp = mpp0 / t.k, largo = [5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5].find(x => x <= mpp * 120) || 5; regla.style.width = Math.round(largo / mpp) + 'px'; rtxt.textContent = largo >= 1000 ? largo / 1000 + ' km' : largo + ' m'; };
    const zoom = d3.zoom().on('zoom', e => { t = e.transform; pintar(); }).on('end', e => { if (e.sourceEvent) metros = W * mpp0 / t.k; }), sel = d3.select(el).call(zoom);
    const colocar = ms => { const k = Math.max(1, W * mpp0 / metros), nt = d3.zoomIdentity.translate(W / 2, H / 2).scale(k).translate(-W / 2, -H / 2); if (ms && !S.quieto()) sel.transition().duration(ms).call(zoom.transform, nt); else sel.call(zoom.transform, nt); };
    const medir = () => { const w = el.clientWidth, al = el.clientHeight; if (!w || !al || (w === W && al === H)) return; W = w; H = al; mpp0 = Math.min(SAT.ancho / W, SAT.ancho / H); const l = 2 * SAT.libre / mpp0; zoom.extent([[0, 0], [W, H]]).scaleExtent([1, mpp0 / SAT.mppMin]).translateExtent([[W / 2 - l / 2, H / 2 - l / 2], [W / 2 + l / 2, H / 2 + l / 2]]); colocar(); };
    const ro = new ResizeObserver(medir); ro.observe(el); medir();
    /* Solo se resalta la parcela si el Catastro ha situado esa referencia */
    const ref = b.pr === 'parcela' ? (/[?&]refcat=([0-9A-Z]{14})/i.exec(b.raw.url_catastro || '') || [])[1] : null;
    m.b = b; m.sat = true;
    m.ver = (x, ps) => { metros = x; if (W) colocar(500); if (!!ps !== parcelas) { parcelas = !!ps; aviso.hidden = true; directo.ponerCatastro(parcelas, ref ? ref.toUpperCase() : null, e => { if (!vivo || !parcelas) return; aviso.textContent = AVISO_CAT[e] || ''; aviso.hidden = !aviso.textContent; }); } };
    m.zoom = d => { if (d === 0) return colocar(300); const s = S.quieto() ? sel : sel.transition().duration(220); s.call(zoom.scaleBy, d > 0 ? 2 : .5); };
    m.mover = (dx, dy) => sel.call(zoom.translateBy, dx / t.k, dy / t.k);
    m.destruir = () => { if (!vivo) return; vivo = false; ro.disconnect(); directo.quitar(); el.remove(); };
    if (o.parcelas) m.ver(metros, true);
    /* La foto guardada se ve debajo mientras llega la del IGN */
    S.foto(b, 'aerea').then(u => { if (vivo && u && u.startsWith('blob:')) directo.ponerFondo({ src: u, metros: 300, aspecto: 420 / 640 }); }).catch(() => { });
  };

  /* ---------- PDF ---------- */
  const BASE = new URL('vendor/pdfjs/', D.baseURI).href; let lib = null;
  const pdfjs = () => lib || (lib = import(BASE + 'pdf.min.mjs').then(l => { l.GlobalWorkerOptions.workerSrc = BASE + 'pdf.worker.min.mjs'; return l; }).catch(e => { lib = null; throw e; }));
  const ZOOMS = [.5, .75, 1, 1.25, 1.5, 2, 3];
  const Pdf = function (caja, blob, decir) {
    const m = this, el = S.nodo(h`<div class="hojas" tabindex="0" aria-label="Páginas del documento"></div>`); S.pon(caja, ''); caja.appendChild(el);
    let vivo = true, carga = null, obs = null, zoom = 1, ancho = 0; const hojas = [], de = new Map();
    const soltar = x => { if (x.tarea) { try { x.tarea.cancel(); } catch (e) { } x.tarea = null; } if (x.hecha) { const c = x.el.firstChild; if (c && c.tagName === 'CANVAS') c.width = c.height = 0; x.el.replaceChildren(); x.hecha = 0; } };
    const medir = x => { x.s = Math.max(.1, Math.max(160, Math.min(el.clientWidth - 24, 1000)) / x.w * zoom); x.el.style.width = Math.floor(x.w * x.s) + 'px'; x.el.style.height = Math.floor(x.h * x.s) + 'px'; };
    const dibujar = x => {
      if (x.hecha === x.s || x.tarea) return; const s = x.s, vp = x.pag.getViewport({ scale: s }), px = vp.width * vp.height; let dpr = Math.min(window.devicePixelRatio || 1, 2); if (px * dpr * dpr > 12e6) dpr = Math.sqrt(12e6 / px);
      const c = D.createElement('canvas'); c.width = Math.max(1, Math.floor(vp.width * dpr)); c.height = Math.max(1, Math.floor(vp.height * dpr)); const t = x.tarea = x.pag.render({ canvasContext: c.getContext('2d'), viewport: vp, transform: dpr === 1 ? null : [dpr, 0, 0, dpr, 0, 0] });
      t.promise.then(() => { if (x.tarea !== t) return; x.tarea = null; if (!vivo) return; const v = x.el.firstChild; if (v && v.tagName === 'CANVAS') v.width = v.height = 0; x.el.replaceChildren(c); x.hecha = s; if (x.s !== s && x.ve) dibujar(x); }, e => { if (x.tarea === t) x.tarea = null; if (vivo && !(e && e.name === 'RenderingCancelledException')) S.pon(x.el, h`<p>No se ha podido dibujar la página ${x.n}</p>`); });
    };
    const recolocar = () => { const y = el.scrollHeight ? (el.scrollTop + el.clientHeight / 2) / el.scrollHeight : 0; hojas.forEach(x => { medir(x); if (x.tarea) { try { x.tarea.cancel(); } catch (e) { } x.tarea = null; } if (x.ve) dibujar(x); }); el.scrollTop = y * el.scrollHeight - el.clientHeight / 2; el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2; };
    const ro = new ResizeObserver(() => { if (Math.abs(el.clientWidth - ancho) > 8) { ancho = el.clientWidth; if (hojas.length) recolocar(); } }); ro.observe(el);
    m.zoom = d => { const i = d === 0 ? 2 : Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom) + d)); if (ZOOMS[i] !== zoom) { zoom = ZOOMS[i]; recolocar(); } };
    m.destruir = () => { vivo = false; ro.disconnect(); if (obs) obs.disconnect(); hojas.forEach(soltar); try { if (carga) carga.destroy(); } catch (e) { } el.remove(); };
    m.listo = (async () => {
      const [l, b] = await Promise.all([pdfjs(), blob()]), datos = new Uint8Array(await b.arrayBuffer()); if (!vivo) return; carga = l.getDocument({ data: datos, isEvalSupported: false, enableXfa: false, wasmUrl: BASE + 'wasm/', standardFontDataUrl: BASE + 'standard_fonts/', cMapUrl: BASE + 'cmaps/', cMapPacked: true, iccUrl: BASE + 'iccs/' });
      const doc = await carga.promise; if (!vivo) return; ancho = el.clientWidth; let pag = 1; const ver = new Map(); decir(1, doc.numPages);
      obs = new IntersectionObserver(es => { es.forEach(e => { const x = de.get(e.target); if (!x) return; x.ve = e.isIntersecting; const r = e.rootBounds, q = e.boundingClientRect; ver.set(x.n, e.isIntersecting && r ? Math.max(0, Math.min(q.bottom, r.bottom - 700) - Math.max(q.top, r.top + 700)) : 0); if (x.ve) dibujar(x); else soltar(x); }); let mejor = 0, n = pag; ver.forEach((v, k) => { if (v > mejor) { mejor = v; n = k; } }); if (n !== pag) { pag = n; decir(pag, doc.numPages); } }, { root: el, rootMargin: '700px 0px', threshold: [0, .25, .5, .75, 1] });
      for (let i = 1; i <= doc.numPages; i++) { const p = await doc.getPage(i); if (!vivo) return; const vp = p.getViewport({ scale: 1 }), x = { n: i, pag: p, w: vp.width, h: vp.height, el: S.nodo(h`<div class="hoja" role="img" aria-label="Página ${i} de ${doc.numPages}"></div>`), s: 1, hecha: 0, tarea: null, ve: false }; hojas.push(x); de.set(x.el, x); medir(x); el.appendChild(x.el); obs.observe(x.el); }
    })();
  };

  /* ---------- imagen: ampliar con botones, rueda o dos dedos ---------- */
  const Imagen = function (caja, u, it) {
    const m = this, lam = S.nodo(h`<div class="visor-l"><img alt="${it.alt || it.t}" referrerpolicy="no-referrer">${it.pin ? h`<span class="chincheta oro"></span>` : ''}</div>`); S.pon(caja, ''); caja.appendChild(lam); caja.style.touchAction = 'none';
    const z = d3.zoom().scaleExtent([1, 8]).on('zoom', e => { lam.style.transform = 'translate(' + e.transform.x + 'px,' + e.transform.y + 'px) scale(' + e.transform.k + ')'; }), sel = d3.select(caja).call(z), im = S.$('img', lam);
    z.extent([[0, 0], [caja.clientWidth, caja.clientHeight]]).translateExtent([[0, 0], [caja.clientWidth, caja.clientHeight]]); m.listo = new Promise((ok, mal) => { im.onload = ok; im.onerror = () => mal(new Error('No se ha podido abrir la imagen')); }); im.src = u;
    m.zoom = d => { const s = S.quieto() ? sel : sel.transition().duration(200); if (d === 0) s.call(z.transform, d3.zoomIdentity); else s.call(z.scaleBy, d > 0 ? 1.6 : 1 / 1.6); };
    m.destruir = () => { sel.on('.zoom', null); caja.style.touchAction = ''; lam.remove(); };
  };

  /* Los navegadores del móvil guardan o comparten desde aquí */
  S.guardarArchivo = (blob, nombre) => { const u = URL.createObjectURL(blob), a = D.createElement('a'); a.href = u; a.download = nombre; (S.$$('dialog[open]').pop() || D.body).appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); };

  S.visor = (titulo, items, i) => {
    let n = Math.max(0, i || 0), vivo = null, turno = 0; const soltar = () => { if (vivo) { vivo.destruir(); vivo = null; } };
    const v = S.ventana({ clase: 'v-visor sobre-navy', sinMarco: true, etiqueta: titulo, alCerrar: () => { turno++; soltar(); }, cuerpo: h`<div class="visor"><header><div class="visor-t"><b>${titulo}</b><span class="cif" data-pie></span></div><div class="visor-a"></div><button type="button" class="b-ico" data-cerrar aria-label="Cerrar">${S.i('cerrar')}</button></header><div class="visor-i"><div class="visor-e"></div><div class="visor-z" role="group" aria-label="Tamaño"><button type="button" class="b-ico" data-zo="1" aria-label="Acercar">${S.i('acercar')}</button><button type="button" class="b-ico" data-zo="-1" aria-label="Alejar">${S.i('alejar')}</button><button type="button" class="b-ico" data-zo="0" aria-label="Volver al tamaño inicial">${S.i('ajustar')}</button></div></div><footer ${items.length < 2 ? S.crudo('hidden') : ''}><button type="button" class="b-ico" data-mv="-1" aria-label="Anterior">${S.i('atras')}</button><div class="visor-c" role="group" aria-label="Qué se ve"></div><button type="button" class="b-ico" data-mv="1" aria-label="Siguiente">${S.i('siguiente')}</button></footer></div>` });
    const caja = S.$('.visor-e', v.el), pie = S.$('[data-pie]', v.el), chips = S.$('.visor-c', v.el), zs = S.$('.visor-z', v.el), decir = t => { pie.textContent = t || ''; };
    S.pon(chips, items.map((x, k) => h`<button type="button" data-k="${k}">${x.t}</button>`));
    const mal = (it, txt) => { soltar(); zs.hidden = true; S.pon(caja, h`<div class="visor-m"><p>${txt}</p>${(it.enlaces || []).map(q => h`<a class="b" href="${q[1]}" target="_blank" rel="noopener">${S.i('fuera')}${q[0]}</a>`)}</div>`); };
    const pintar = async () => {
      const it = items[n], mio = ++turno; decir(it.pie); S.$$('button', chips).forEach((b, k) => { b.setAttribute('aria-pressed', k === n); if (k === n) b.scrollIntoView({ block: 'nearest', inline: 'center' }); });
      S.pon(S.$('.visor-a', v.el), h`${it.blob ? h`<button type="button" class="b-ico" data-baja aria-label="Descargar" title="Descargar">${S.i('descargar')}</button>` : ''}${(it.enlaces || []).map(q => h`<a class="visor-f" href="${q[1]}" target="_blank" rel="noopener" aria-label="${q[0]}" title="${q[0]}">${q[2]}${S.i('fuera')}</a>`)}`);
      if (it.tipo === 'sat' && vivo && vivo.sat && vivo.b === it.b) { vivo.ver(it.metros, it.parcelas); return; }
      soltar(); zs.hidden = false;
      if (it.tipo === 'sat') { S.pon(caja, ''); vivo = new S.Satelite(caja, it.b, { metros: it.metros, parcelas: it.parcelas, alFallar: async () => { vivo = null; if (mio !== turno) return; const u = await S.foto(it.b, it.parcelas ? 'plano' : 'aerea').catch(() => null); if (mio !== turno) return; decir('El mapa del IGN no responde ahora. Esta es la imagen guardada'); if (u) vivo = new Imagen(caja, u, { t: it.t, pin: true }); else mal(it, 'El mapa del IGN no responde ahora. Prueba dentro de un rato.'); } }); return; }
      if (it.tipo === 'nada') return mal(it, it.txt || 'Este archivo no se puede ver aquí dentro.');
      S.pon(caja, h`<div class="visor-m"><span class="giro" role="status"><span class="oculto">Abriendo</span></span></div>`);
      try {
        if (it.tipo === 'pdf') { const p = new Pdf(caja, it.blob, (a, b) => decir([it.pie, 'página ' + a + ' de ' + b].filter(Boolean).join(', '))); vivo = p; await p.listo; }
        else { const u = await it.url(); if (mio !== turno) return; const g = new Imagen(caja, u, it); vivo = g; await g.listo; }
      } catch (e) { if (mio !== turno) return; if (window.console) console.warn('[visor]', e); mal(it, 'No se ha podido abrir aquí. ' + (navigator.onLine === false ? 'No hay conexión.' : 'Prueba otra vez o ábrelo fuera.')); }
    };
    const mv = d => { n = (n + d + items.length) % items.length; pintar(); };
    v.el.addEventListener('click', async e => {
      const c = q => e.target.closest(q); let b; if ((b = c('[data-k]'))) { n = +b.dataset.k; pintar(); } else if ((b = c('[data-mv]'))) mv(+b.dataset.mv); else if ((b = c('[data-zo]'))) { if (vivo && vivo.zoom) vivo.zoom(+b.dataset.zo); }
      else if ((b = c('[data-baja]'))) { const it = items[n]; b.disabled = true; try { S.guardarArchivo(await it.blob(), it.nombre || it.t); } catch (x) { S.aviso('No se ha podido descargar', { icono: 'alerta' }); } b.disabled = false; }
    });
    v.tecla = e => { if (e.key === '+' || e.key === '-') { if (vivo && vivo.zoom) vivo.zoom(e.key === '+' ? 1 : -1); } else if (items.length > 1 && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); mv(e.key === 'ArrowRight' ? 1 : -1); } };
    pintar(); return v;
  };

  /* Fotos del BOE y vista satélite de un inmueble. k: por qué foto empezar */
  S.visorInm = (b, capa, k) => {
    const fo = (b.s.fo || []).map((x, i) => ({ t: S.nombreDoc(x), pie: 'Publicada en la ficha del portal', tipo: 'img', url: () => S.fotoBoe(b.s, i), blob: () => S.bajar(x.ruta), nombre: x.ruta.split('/').pop() }));
    const pie = 'Ortofoto PNOA, © Instituto Geográfico Nacional', sat = S.tieneFoto(b) ? [['Calle', 260], ['Barrio', 800], ['Zona', 2400], ['Catastro', 250, 1]].map(x => ({ t: x[0], pie: x[2] ? pie + '. Parcelas, Dirección General del Catastro' : pie, tipo: 'sat', b, metros: x[1], parcelas: !!x[2] })) : [];
    const de = { aerea: 0, '260': 0, '800': 1, '2400': 2, plano: 3 }[capa], items = fo.concat(sat); if (items.length) S.visor(b.dir || S.titulo(b.s, [b]), items, k != null ? k : capa === 'boe' ? 0 : fo.length + (de || 0));
  };

  const EXT = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
  S.mimeDe = n => { const m = /\.([a-z0-9]+)$/i.exec(n || ''); return m ? EXT[m[1].toLowerCase()] || null : null; };
  S.pesoTxt = b => b == null ? '' : b >= 1e6 ? (b / 1e6).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1000)) + ' KB';
  /* Un documento de la ficha como elemento del visor */
  const deDoc = d => {
    const pdf = d.mime === 'application/pdf', img = /^image\/(png|jpe?g|webp|gif)$/.test(d.mime || ''), enlaces = [S.url(d.u) && ['Abrir en el BOE', d.u, 'BOE'], S.url(d.d) && ['Abrir en Google Drive', d.d, 'Drive']].filter(Boolean), base = { t: S.nombreDoc(d), pie: [d.l ? 'Lote ' + d.l : '', S.pesoTxt(d.b)].filter(Boolean).join(', '), enlaces };
    return d.ruta && (pdf || img) ? Object.assign(base, { tipo: pdf ? 'pdf' : 'img', blob: () => S.bajar(d.ruta), url: () => S.urlDe(d.ruta), nombre: d.ruta.split('/').pop() }) : Object.assign(base, { tipo: 'nada', txt: 'Aún no hay copia de este documento en la web. Se guarda al descargar la subasta con tu sesión del BOE, desde En revisión.' });
  };
  S.visorDocs = (titulo, docs, i) => S.visor(titulo, docs.map(deDoc), i);
  /* Un archivo subido por el equipo; los que el navegador no sabe enseñar se descargan */
  S.visorEquipo = (titulo, xs, i) => { const ve = xs.filter(a => S.mimeDe(a.nombre)), a = xs[i]; if (!S.mimeDe(a.nombre)) return S.bajarEquipo(a); const urls = new Map(), blob = x => S.blobEquipo(x).then(b => new Blob([b], { type: S.mimeDe(x.nombre) })); S.visor(titulo, ve.map(x => ({ t: x.nombre, pie: [S.pesoTxt(x.tam), x.nombre_autor].filter(Boolean).join(', '), tipo: S.mimeDe(x.nombre) === 'application/pdf' ? 'pdf' : 'img', blob: () => blob(x), url: async () => { if (!urls.has(x.id)) urls.set(x.id, URL.createObjectURL(await blob(x))); return urls.get(x.id); }, nombre: x.nombre })), ve.indexOf(a)); };
  const deEquipo = new Map();
  S.blobEquipo = a => { if (!deEquipo.has(a.ruta)) deEquipo.set(a.ruta, S.E.bajarArchivo(a).catch(e => { deEquipo.delete(a.ruta); throw e; })); return deEquipo.get(a.ruta); };
  S.bajarEquipo = async a => { try { S.guardarArchivo(await S.blobEquipo(a), a.nombre); } catch (e) { S.aviso('No se ha podido descargar ' + a.nombre, { icono: 'alerta' }); } };
})(window.S);
