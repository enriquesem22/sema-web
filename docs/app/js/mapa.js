/* Mapa propio en canvas: provincias, municipios, calles de OpenStreetMap, barrios y etiquetas de precio. Sin imágenes de fuera. */
(function (S) {
  'use strict';
  const proj = d3.geoMercator().scale(4880).center([-3.7, 39.2]).translate([0, 0]), trazo = d3.geoPath(proj);
  const COS40 = Math.cos(40 * Math.PI / 180);
  const C = { mar: '#E6EBF2', tierra: '#F4F6F9', prov: '#FFFFFF', bordeCcaa: '#D5DCE6', bordeProv: '#8D99AE', bordeMun: '#DDE2EA', texto: '#59616E', navy: '#14213D', oro: '#A8854F', oroClaro: '#D3B684', gris: '#8A93A3' };
  /* Vías en gris azulado, más oscuras cuanto más importantes: [ancho real en metros, mínimo en píxeles, color cuando es una
     línea fina, se ve por debajo de estos metros por píxel, orden, relleno y borde cuando ya se ve ancha] */
  const VIA = {
    motorway: [22, 2, '#8D9DB6', 9e9, 10, '#B3C0D4', '#7E8FAB'], trunk: [18, 1.8, '#97A6BD', 9e9, 9, '#BDC9DA', '#8A9AB3'], primary: [15, 1.5, '#A6B3C7', 9e9, 8, '#CDD6E3', '#98A7BD'],
    secondary: [13, 1.1, '#B8C3D2', 150, 7, '#DFE5EE', '#A9B5C8'], tertiary: [11, .9, '#C6CEDA', 60, 6, '#EEF1F6', '#B7C1D0'],
    unclassified: [8, .6, '#D3D9E2', 30, 5, '#FFFFFF', '#C4CCD8'], residential: [8, .6, '#D3D9E2', 30, 5, '#FFFFFF', '#C4CCD8'], road: [7, .6, '#DBE0E8', 30, 4, '#FFFFFF', '#C4CCD8'], living_street: [7, .6, '#DBE0E8', 30, 4, '#FFFFFF', '#C4CCD8'], pedestrian: [6, .5, '#E2E6EC', 30, 3, '#F1F3F7', '#C4CCD8'], service: [5, .5, '#E2E6EC', 15, 2, '#FFFFFF', '#C4CCD8']
  };
  const CLASES = Object.keys(VIA).sort((a, b) => VIA[a][4] - VIA[b][4]);

  /* --- bases compartidas entre mapas --- */
  const base = { ccaa: null, prov: {}, mun: {}, barrios: null, vias: {}, mun_ine: new Map(), zona: new Map() };
  const cajaDe = f => { const b = trazo.bounds(f); return [b[0][0], b[0][1], b[1][0], b[1][1]]; };
  const forma = f => ({ p: f.properties, path: new Path2D(trazo(f)), caja: cajaDe(f), c: trazo.centroid(f), area: trazo.area(f), f });
  const cargarLimites = async () => {
    if (base.ccaa) return;
    const [c, ...ps] = await Promise.all([S.leer('geo/comunidades-autonomas.json')].concat(S.ORDEN_PROV.map(p => S.leer('geo/limites-' + p + '.json'))));
    S.ORDEN_PROV.forEach((p, i) => { const fs = ps[i].features.map(forma); base.prov[p] = fs.find(x => x.p.provincia); base.mun[p] = fs.filter(x => !x.p.provincia).sort((a, b) => b.area - a.area); base.mun[p].forEach(m => base.mun_ine.set(m.p.ine, m)); });
    base.ccaa = c.features.map(forma);
  };
  S.cargarBarrios = async () => {
    if (base.barrios) return base.barrios;
    const b = await S.leer('geo/barrios.json'); base.barrios = b.features.map(forma); base.barrios.forEach(x => base.zona.set(x.p.id, x)); return base.barrios;
  };
  S.zonaNombre = id => { const z = base.zona.get(id), m = base.mun_ine.get(id); return z ? (z.p.nivel === 'barrio' ? z.p.nombre + ' (' + z.p.distrito + ', ' + z.p.municipio + ')' : 'Distrito de ' + z.p.nombre + ' (' + z.p.municipio + ')') : m ? m.p.nombre : id; };
  const decodificar = doc => {
    const vias = doc.vias, o = doc.origen, e = doc.escala || 1e5, n = vias.length; let total = 0; vias.forEach(v => { total += (v.length - 2) / 2; });
    const xy = new Float32Array(total * 2), ini = new Int32Array(n + 1), caja = new Float32Array(n * 4), larga = new Float32Array(n * 5), tipo = new Array(n), nombre = new Int32Array(n);
    const ex = proj.scale() * Math.PI / 180, t0 = proj([0, 0])[0], my = {}; let p = 0;
    const yDe = la => { const k = Math.round(la * 1e5); return my[k] != null ? my[k] : (my[k] = proj([0, la])[1]); };
    for (let i = 0; i < n; i++) {
      const v = vias[i], tp = doc.tipos[v[0]]; tipo[i] = VIA[tp] ? tp : 'road'; nombre[i] = v[1]; ini[i] = p;
      let ix = 0, iy = 0, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let j = 2; j < v.length; j += 2) { ix += v[j]; iy += v[j + 1]; const x = t0 + (o[0] + ix / e) * ex, y = yDe(o[1] + iy / e); xy[p * 2] = x; xy[p * 2 + 1] = y; p++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      caja[i * 4] = x0; caja[i * 4 + 1] = y0; caja[i * 4 + 2] = x1; caja[i * 4 + 3] = y1;
      let mejor = -1; const a0 = ini[i], b0 = i * 5;
      for (let r0 = a0; r0 < p - 1;) {                       // trozo casi recto más largo: ahí va el nombre
        const dir = Math.atan2(xy[r0 * 2 + 3] - xy[r0 * 2 + 1], xy[r0 * 2 + 2] - xy[r0 * 2]); let r1 = r0 + 1;
        while (r1 < p - 1) { let dd = Math.atan2(xy[r1 * 2 + 3] - xy[r1 * 2 + 1], xy[r1 * 2 + 2] - xy[r1 * 2]) - dir; dd = Math.abs(Math.atan2(Math.sin(dd), Math.cos(dd))); if (dd > .35) break; r1++; }
        const lc = Math.hypot(xy[r1 * 2] - xy[r0 * 2], xy[r1 * 2 + 1] - xy[r0 * 2 + 1]);
        if (lc > mejor) { mejor = lc; larga[b0] = xy[r0 * 2]; larga[b0 + 1] = xy[r0 * 2 + 1]; larga[b0 + 2] = xy[r1 * 2]; larga[b0 + 3] = xy[r1 * 2 + 1]; larga[b0 + 4] = lc; }
        r0 = r1;
      }
    }
    ini[n] = p; return { n, xy, ini, caja, larga, tipo, nombre, nombres: doc.nombres || [] };
  };
  /* Al llegar una capa se repintan todos los mapas que la esperan (se puede cambiar de página mientras baja). Si falla la red, se vuelve a pedir */
  const esperan = {};
  const pedirVias = (k, listo) => {
    if (base.vias[k] && base.vias[k] !== 'cargando') return; (esperan[k] = esperan[k] || new Set()).add(listo); if (base.vias[k]) return; base.vias[k] = 'cargando';
    const avisar = () => { const xs = esperan[k] || []; delete esperan[k]; xs.forEach(f => f()); };
    S.leer('geo/' + k + '.json').then(d => { setTimeout(() => { base.vias[k] = decodificar(d); avisar(); }, 0); }, e => { if (e && e.noEsta) { base.vias[k] = 'falta'; return; } delete base.vias[k]; setTimeout(avisar, 5000); });
  };

  /* o: { alTocar(puntos), alZona(id), dosDedos, zonas } */
  S.Mapa = function (caja, o) {
    o = o || {}; const m = this; let w = 0, h = 0, dpr = 1, t = d3.zoomIdentity, ps = [], dibujados = [], sobre = null, elegido = null, pend = false, vivo = true, zonas = null, encaje = null, animando = false;
    caja.classList.add('mapa'); if (o.mini) caja.classList.add('mapa-mini');
    S.pon(caja, S.h`<canvas tabindex="0" role="img" aria-label="${o.nombre || 'Mapa de las subastas'}"></canvas><div class="mapa-b"><button type="button" class="b-ico" data-z="mas" aria-label="Acercar">${S.i('acercar')}</button><button type="button" class="b-ico" data-z="menos" aria-label="Alejar">${S.i('alejar')}</button><button type="button" class="b-ico" data-z="todo" aria-label="Ver todo">${S.i('ajustar')}</button></div><p class="mapa-c">© colaboradores de OpenStreetMap</p><p class="mapa-dos" hidden>Usa dos dedos para mover el mapa</p><div class="mapa-g" hidden></div>`);
    const cv = S.$('canvas', caja), cx = cv.getContext('2d'), globo = S.$('.mapa-g', caja), dos = S.$('.mapa-dos', caja);
    const mppDe = () => { const la = proj.invert([(w / 2 - t.x) / t.k, (h / 2 - t.y) / t.k])[1]; return 1000 * Math.cos(la * Math.PI / 180) / COS40 / t.k; };
    const pedir = () => { if (pend || !vivo) return; pend = true; requestAnimationFrame(() => { pend = false; if (vivo) pintar(); }); };
    m.pintar = pedir;

    const zoom = d3.zoom().scaleExtent([.35, 2000]).on('zoom', e => { t = e.transform; pedir(); }).on('end', () => { animando = false; if (o.alMover) o.alMover(); });
    zoom.filter(e => {
      if (o.dosDedos) { if (e.type === 'wheel') return e.ctrlKey || e.metaKey; if (e.type.startsWith('touch')) { const ok = e.touches && e.touches.length > 1; dos.hidden = ok; if (!ok) { clearTimeout(m._d); m._d = setTimeout(() => { dos.hidden = true; }, 1200); } return ok; } }
      return (!e.ctrlKey || e.type === 'wheel') && !e.button;
    });
    const sel = o.mini ? d3.select(cv) : d3.select(cv).call(zoom).on('dblclick.zoom', null); if (o.mini) cv.tabIndex = -1; if (o.dosDedos) cv.style.touchAction = 'pan-y';
    const mover = (nt, ms) => { if (o.mini) { t = nt; pedir(); return; } if (ms && !S.quieto() && w) { animando = true; sel.transition().duration(ms).call(zoom.transform, nt); } else sel.call(zoom.transform, nt); };
    /* margen: en píxeles, o [a los lados, arriba y abajo] */
    const encajar = (b, margen, kmax, ms) => { if (!w || !h) { encaje = [b, margen, kmax]; return; } const [mx, my] = [].concat(margen, margen), k = Math.min((w - mx * 2) / Math.max(b[2] - b[0], 1e-6), (h - my * 2) / Math.max(b[3] - b[1], 1e-6), kmax); mover(d3.zoomIdentity.translate(w / 2 - k * (b[0] + b[2]) / 2, h / 2 - k * (b[1] + b[3]) / 2).scale(k), ms); };
    m.verTodo = ms => { if (!ps.length) return m.verProv(null, ms); let b = [1e9, 1e9, -1e9, -1e9]; ps.forEach(p => { b = [Math.min(b[0], p.x), Math.min(b[1], p.y), Math.max(b[2], p.x), Math.max(b[3], p.y)]; }); encajar(b, [Math.min(80, w * .2) || 80, 46], 90, ms); };   // a los lados, sitio para que los botones no tapen una etiqueta
    m.verProv = (p, ms) => { const f = p && base.prov[p]; const cs = S.ORDEN_PROV.map(q => base.prov[q] && base.prov[q].caja).filter(Boolean); encajar(f ? f.caja : [Math.min(...cs.map(c => c[0])), Math.min(...cs.map(c => c[1])), Math.max(...cs.map(c => c[2])), Math.max(...cs.map(c => c[3]))], o.mini ? 8 : 24, 2000, ms); };
    m.verZona = (id, ms) => { const z = base.zona.get(id) || base.mun_ine.get(id); if (z) encajar(z.caja, 40, 400, ms); };
    m.centrar = (la, lo, mpp, ms) => { const q = proj([lo, la]), k = 1000 * Math.cos(la * Math.PI / 180) / COS40 / mpp; if (!w) { encaje = [[q[0], q[1], q[0], q[1]], 0, k]; return; } mover(d3.zoomIdentity.translate(w / 2 - k * q[0], h / 2 - k * q[1]).scale(k), ms); };
    m.puntos = xs => { ps = xs.filter(p => p.lat != null && p.lon != null).map(p => { const q = proj([p.lon, p.lat]); return Object.assign({ x: q[0], y: q[1] }, p); }); sobre = null; pedir(); };
    m.zonas = z => { zonas = z; pedir(); };
    m.resaltar = id => { if (sobre === id) return; sobre = id; pedir(); };
    m.elegir = id => { elegido = id; pedir(); };
    m.dentro = () => { const s = new Set(); ps.forEach(p => { const x = p.x * t.k + t.x, y = p.y * t.k + t.y; if (x > 0 && y > 0 && x < w && y < h) s.add(p.id); }); return s; };

    const medir = () => { const r = caja.getBoundingClientRect(); if (!r.width || !r.height) return; const nw = Math.round(r.width), nh = Math.round(r.height), nd = Math.min(window.devicePixelRatio || 1, 2); if (nw === w && nh === h && nd === dpr) return; const ax = w, ay = h; w = nw; h = nh; dpr = nd; cv.width = w * dpr; cv.height = h * dpr; cv.style.width = w + 'px'; cv.style.height = h + 'px'; zoom.extent([[0, 0], [w, h]]); if (encaje) { const e = encaje; encaje = null; encajar(...e); } else if (ax) mover(d3.zoomIdentity.translate(t.x + (w - ax) / 2, t.y + (h - ay) / 2).scale(t.k)); pedir(); };
    const ro = new ResizeObserver(medir); ro.observe(caja);
    m.destruir = () => { vivo = false; ro.disconnect(); };

    const cabe = (c, v) => !(c[0] > v[2] || c[2] < v[0] || c[1] > v[3] || c[3] < v[1]);
    const halo = (txt, x, y, col) => { cx.lineWidth = 3; cx.lineJoin = 'round'; cx.strokeStyle = 'rgba(255,255,255,.92)'; cx.strokeText(txt, x, y); cx.fillStyle = col; cx.fillText(txt, x, y); };
    function pintar() {
      if (!w) return medir(); const k = t.k, a = dpr;
      cx.setTransform(1, 0, 0, 1, 0, 0); cx.fillStyle = C.mar; cx.fillRect(0, 0, cv.width, cv.height); if (!base.ccaa) return;
      const v = [-t.x / k, -t.y / k, (w - t.x) / k, (h - t.y) / k], mpp = mppDe();
      cx.setTransform(a * k, 0, 0, a * k, a * t.x, a * t.y); cx.lineJoin = 'round'; cx.lineCap = 'round';
      cx.fillStyle = C.tierra; cx.strokeStyle = C.bordeCcaa; cx.lineWidth = 1 / k; base.ccaa.forEach(f => { if (cabe(f.caja, v)) { cx.fill(f.path); cx.stroke(f.path); } });
      const vis = S.ORDEN_PROV.filter(p => (!o.solo || o.solo === p) && cabe(base.prov[p].caja, v));
      cx.fillStyle = C.prov; vis.forEach(p => cx.fill(base.prov[p].path));
      const conBarrio = zonas && base.barrios && mpp < 150, nivel = mpp < 38 ? 'barrio' : 'distrito';
      const pintarZona = (f, id) => { const z = zonas.v.get(id); if (!z) return; cx.fillStyle = zonas.color(z); cx.fill(f.path); };
      if (zonas) { vis.forEach(p => base.mun[p].forEach(f => { if (cabe(f.caja, v) && !(conBarrio && ['28079', '08019', '41091'].includes(f.p.ine))) pintarZona(f, f.p.ine); })); if (conBarrio) base.barrios.forEach(f => { if (f.p.nivel === nivel && cabe(f.caja, v)) pintarZona(f, f.p.id); }); }
      if (k > 1.6) { cx.strokeStyle = zonas ? '#C6CEDA' : C.bordeMun; cx.lineWidth = .8 / k; vis.forEach(p => base.mun[p].forEach(f => { if (cabe(f.caja, v)) cx.stroke(f.path); })); }
      if (conBarrio) { cx.strokeStyle = '#FFFFFF'; cx.lineWidth = 1.2 / k; base.barrios.forEach(f => { if (f.p.nivel === nivel && cabe(f.caja, v)) cx.stroke(f.path); }); }
      /* calles */
      if (mpp < 420 && !o.sinCalles) {
        /* Son dos archivos que se suman: «calles_red» lleva las carreteras y vías principales y «calles», solo el resto. Al acercar hacen falta los dos */
        const capas = []; vis.forEach(p => ['calles_red-' + p].concat(mpp < 34 ? 'calles-' + p : []).forEach(k => { if (!animando) pedirVias(k, pedir); const c = base.vias[k]; if (c && c.n) capas.push(c); }));
        const g = {}; capas.forEach(c => { const cj = c.caja; for (let i = 0; i < c.n; i++) { if (mpp >= VIA[c.tipo[i]][3]) continue; const b = i * 4; if (cj[b] > v[2] || cj[b + 2] < v[0] || cj[b + 1] > v[3] || cj[b + 3] < v[1]) continue; (g[c.tipo[i]] || (g[c.tipo[i]] = [])).push(c, i); } });
        const fino = 1 - .3 * Math.max(0, Math.min(1, (mpp - 34) / 66));   // de lejos, líneas algo más finas para que no pesen más que los puntos
        const salto = .7 / k;                                              // y sin los vértices que caen en el mismo píxel, para que el mapa se mueva suelto
        const zs = CLASES.filter(c => g[c]).map(c => { const l = g[c], pa = new Path2D(); for (let j = 0; j < l.length; j += 2) { const q = l[j], i = l[j + 1], p1 = q.ini[i + 1]; let p = q.ini[i], x = q.xy[p * 2], y = q.xy[p * 2 + 1]; pa.moveTo(x, y); for (p++; p < p1; p++) { const x2 = q.xy[p * 2], y2 = q.xy[p * 2 + 1]; if (p < p1 - 1 && Math.abs(x2 - x) < salto && Math.abs(y2 - y) < salto) continue; pa.lineTo(x = x2, y = y2); } } return { c, pa, px: Math.max(VIA[c][1] * fino, VIA[c][0] / mpp) }; });
        zs.forEach(z => { if (z.px < 3.5) return; cx.strokeStyle = VIA[z.c][6]; cx.lineWidth = (z.px + 2) / k; cx.stroke(z.pa); });
        zs.forEach(z => { cx.globalAlpha = zonas ? .55 : 1; cx.strokeStyle = VIA[z.c][z.px >= 3.5 ? 5 : 2]; cx.lineWidth = z.px / k; cx.stroke(z.pa); cx.globalAlpha = 1; });
        if (mpp < 20) rotular(zs, g, mpp);
        cx.setTransform(a * k, 0, 0, a * k, a * t.x, a * t.y);
      }
      cx.strokeStyle = C.bordeProv; cx.lineWidth = 1.1 / k; vis.forEach(p => cx.stroke(base.prov[p].path));
      cx.setTransform(a, 0, 0, a, 0, 0); puntear(mpp, vis, v, conBarrio ? nivel : null);
    }
    const anchos = new Map(); const ancho = (f, s) => { const c = f + s; let x = anchos.get(c); if (x == null) { cx.font = f; x = cx.measureText(s).width; anchos.set(c, x); } return x; };
    function rotular(zs, g, mpp) {
      cx.setTransform(dpr, 0, 0, dpr, 0, 0); const f = '500 12px "Sema Sans",sans-serif'; cx.font = f; cx.textAlign = 'center'; cx.textBaseline = 'middle';
      const cand = []; zs.forEach(z => { const or = VIA[z.c][4]; if (mpp >= 8 && or < 6) return; const l = g[z.c]; for (let j = 0; j < l.length; j += 2) { const c = l[j], i = l[j + 1]; if (c.nombre[i] < 0) continue; const len = c.larga[i * 5 + 4] * t.k; if (len >= 40) cand.push({ c, i, len, or }); } });
      cand.sort((x, y) => y.or - x.or || y.len - x.len); const puestos = [], por = new Map(); let n = 0;
      for (let q = 0; q < cand.length && q < 2500 && n < 160; q++) {
        const cd = cand[q], c = cd.c, b = cd.i * 5, nm = c.nombres[c.nombre[cd.i]]; if (!nm) continue; const an = ancho(f, nm); if (cd.len < an + 12) continue; cx.font = f;
        const x1 = t.x + t.k * c.larga[b], y1 = t.y + t.k * c.larga[b + 1], x2 = t.x + t.k * c.larga[b + 2], y2 = t.y + t.k * c.larga[b + 3], X = (x1 + x2) / 2, Y = (y1 + y2) / 2; if (X < 0 || X > w || Y < 0 || Y > h) continue;
        let an2 = Math.atan2(y2 - y1, x2 - x1); if (an2 > Math.PI / 2) an2 -= Math.PI; else if (an2 < -Math.PI / 2) an2 += Math.PI;
        const co = Math.abs(Math.cos(an2)), si = Math.abs(Math.sin(an2)), hw = (an + 6) / 2, r = [X - (co * hw + si * 8), Y - (si * hw + co * 8), X + (co * hw + si * 8), Y + (si * hw + co * 8)], ant = por.get(nm);
        if (ant && ant.some(p => Math.hypot(p[0] - X, p[1] - Y) < 240)) continue; if (puestos.some(p => r[0] < p[2] && r[2] > p[0] && r[1] < p[3] && r[3] > p[1])) continue;
        puestos.push(r); if (!ant) por.set(nm, [[X, Y]]); else ant.push([X, Y]); n++;
        cx.save(); cx.translate(X, Y); cx.rotate(an2); halo(nm, 0, 0, '#59616E'); cx.restore();
      }
    }
    /* Etiquetas: agrupa las que se pisan; dorado = las tuyas */
    function puntear(mpp, vis, v, nivel) {
      const cajas = [], libre = r => !cajas.some(p => r[0] < p[2] && r[2] > p[0] && r[1] < p[3] && r[3] > p[1]);
      const R = mpp < 6 ? 14 : 30, gr = [];
      const orden = { rev: 0, sin: 1, des: 2 };
      ps.slice().sort((a, b) => (orden[a.cl] || 1) - (orden[b.cl] || 1)).forEach(p => { const x = p.x * t.k + t.x, y = p.y * t.k + t.y; if (x < -40 || y < -40 || x > w + 40 || y > h + 40) return; let g = null, md = p.solo ? -1 : R; for (const q of gr) { if (q.ps[0].solo) continue; const di = Math.max(Math.abs(q.x - x) * .8, Math.abs(q.y - y)); if (di < md) { md = di; g = q; } } if (g) { g.ps.push(p); } else gr.push({ x, y, ps: [p] }); });
      dibujados = [];
      const F = '600 13px "Sema Cifras","Sema Sans",sans-serif', act = g => g.ps.some(p => p.id === sobre || p.id === elegido);
      gr.sort((a, b) => (a.ps[0].solo || 0) - (b.ps[0].solo || 0) || (act(a) ? 1 : 0) - (act(b) ? 1 : 0) || (a.ps.some(p => p.cl === 'rev') ? 1 : 0) - (b.ps.some(p => p.cl === 'rev') ? 1 : 0));
      cx.textAlign = 'center'; cx.textBaseline = 'middle';
      gr.forEach(g => {
        const on = act(g), rev = g.ps.some(p => p.cl === 'rev'), des = g.ps.every(p => p.cl === 'des'), uno = g.ps.length === 1, igual = g.ps.every(p => p.x === g.ps[0].x && p.y === g.ps[0].y);
        const oro = rev && uno, fondo = des ? '#FFFFFF' : oro ? C.oroClaro : C.navy, letra = des ? '#59616E' : oro ? '#14213D' : '#FFFFFF', borde = on ? (oro ? C.navy : C.oro) : '#FFFFFF';
        const x = uno ? g.x : igual ? g.x : d3.mean(g.ps, p => p.x) * t.k + t.x, y = uno ? g.y : igual ? g.y : d3.mean(g.ps, p => p.y) * t.k + t.y;
        if (uno && (o.puntitos || !g.ps[0].txt || (ps.length > 60 && mpp > 600))) { const r = on ? 7 : 5; cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fillStyle = des ? '#8A93A3' : oro ? C.oro : fondo; cx.fill(); cx.lineWidth = 2; cx.strokeStyle = on ? borde : '#FFFFFF'; cx.stroke(); dibujados.push({ r: [x - 12, y - 12, x + 12, y + 12], g }); cajas.push([x - r, y - r, x + r, y + r]); return; }
        const s = uno ? g.ps[0].txt : String(g.ps.length), an = ancho(F, s), hw = Math.max(an / 2 + 8, uno ? 0 : 14), al = uno ? 24 : 28, yb = uno ? y - 7 : y + al / 2, ya = yb - al, r = [x - hw, ya, x + hw, yb + (uno ? 7 : 0)];
        cx.beginPath();
        if (uno) { cx.moveTo(x - hw, ya); cx.lineTo(x + hw, ya); cx.lineTo(x + hw, yb); cx.lineTo(x + 6, yb); cx.lineTo(x, yb + 7); cx.lineTo(x - 6, yb); cx.lineTo(x - hw, yb); cx.closePath(); }
        else { cx.moveTo(x - hw, ya + 6); cx.lineTo(x + hw, ya); cx.lineTo(x + hw, yb); cx.lineTo(x - hw, yb); cx.closePath(); }   // varias: bloque con el corte del logotipo
        cx.fillStyle = fondo; cx.fill(); cx.lineWidth = on ? 3 : 1.5; cx.strokeStyle = des && !on ? '#8A93A3' : borde; cx.stroke();
        if (!uno && rev) { const pr = g.ps.filter(p => p.cl === 'rev').length / g.ps.length; cx.fillStyle = C.oroClaro; cx.fillRect(x - hw, yb - 5, Math.max(5, hw * 2 * pr), 5); }   // la parte que sigues
        cx.font = F; cx.fillStyle = letra; cx.fillText(s, x, ya + al / 2 + (uno ? 1 : rev ? 1 : 3)); dibujados.push({ r, g }); cajas.push(r);
      });
      /* nombres de provincias, municipios y barrios, donde quepan */
      const f = '600 13px "Sema Sans",sans-serif', f2 = '500 13px "Sema Sans",sans-serif';
      const nombre = (x, y, s, fu, col) => { if (x < -20 || y < 0 || x > w + 20 || y > h) return; const an = ancho(fu, s), r = [x - an / 2 - 3, y - 9, x + an / 2 + 3, y + 9]; if (!libre(r)) return; cajas.push(r); cx.font = fu; halo(s, x, y, col); };
      if (o.mini) return;
      if (mpp > 420) vis.forEach(p => { const q = base.prov[p]; nombre(q.c[0] * t.k + t.x, q.caja[3] * t.k + t.y + 12, S.PROV[p], f, C.navy); });
      else if (nivel) base.barrios.forEach(z => { if (z.p.nivel === nivel && z.area * t.k * t.k > 2600) nombre(z.c[0] * t.k + t.x, z.c[1] * t.k + t.y, z.p.nombre, f2, C.navy); });
      if (mpp <= 420 && mpp > 5) { const con = new Set(ps.map(p => p.ine)); vis.forEach(p => { base.mun[p].filter(z => con.has(z.p.ine)).concat(base.mun[p].filter(z => !con.has(z.p.ine) && z.area * t.k * t.k > 5200)).forEach(z => { if (cabe(z.caja, v)) nombre(z.c[0] * t.k + t.x, z.c[1] * t.k + t.y, z.p.nombre, con.has(z.p.ine) ? f : f2, con.has(z.p.ine) ? C.navy : C.texto); }); }); }
    }
    const tocar = (x, y, holgura) => { for (let i = dibujados.length - 1; i >= 0; i--) { const r = dibujados[i].r; if (x >= r[0] - holgura && x <= r[2] + holgura && y >= r[1] - holgura && y <= r[3] + holgura) return dibujados[i].g; } return null; };
    const zonaEn = (x, y) => { if (!zonas) return null; const la = proj.invert([(x - t.x) / t.k, (y - t.y) / t.k]), mpp = mppDe(); if (base.barrios && mpp < 150) { const z = base.barrios.find(f => f.p.nivel === (mpp < 38 ? 'barrio' : 'distrito') && zonas.v.has(f.p.id) && d3.geoContains(f.f, la)); if (z) return z.p.id; } for (const p of S.ORDEN_PROV) { const z = base.mun[p] && base.mun[p].find(f => zonas.v.has(f.p.ine) && d3.geoContains(f.f, la)); if (z) return z.p.ine; } return null; };
    const donde = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener('click', e => {
      if (e.defaultPrevented || o.mini) return; const [x, y] = donde(e), g = tocar(x, y, 6);
      if (!g) { const z = zonaEn(x, y); if (z && o.alZona) o.alZona(z); else if (o.alTocar) o.alTocar(null); return; }
      if (g.ps.length > 1) { const xs = g.ps.map(p => p.x), ys = g.ps.map(p => p.y), b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; if (Math.max(b[2] - b[0], b[3] - b[1]) > .012 && t.k < 1500) return encajar(b, 70, Math.max(t.k * 6, 20), 450); }
      if (o.alTocar) o.alTocar(g.ps);
    });
    cv.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch' || o.mini) return; const [x, y] = donde(e), g = tocar(x, y, 2), z = g ? null : zonaEn(x, y); cv.style.cursor = g || z ? 'pointer' : '';
      const txt = g ? (g.ps.length === 1 ? g.ps[0].globo : null) : z && zonas.globo ? zonas.globo(z, zonas.v.get(z)) : null;
      if (txt) { S.pon(globo, txt); globo.hidden = false; const gw = globo.offsetWidth, gh = globo.offsetHeight; globo.style.left = Math.max(6, Math.min(x - gw / 2, w - gw - 6)) + 'px'; globo.style.top = (y - gh - 34 < 4 ? y + 22 : y - gh - 34) + 'px'; } else globo.hidden = true;
      if (o.alPasar) o.alPasar(g ? g.ps : null); const id = g && g.ps.length === 1 ? g.ps[0].id : null; if (id !== sobre) { sobre = id; pedir(); }
    });
    cv.addEventListener('pointerleave', () => { globo.hidden = true; if (sobre) { sobre = null; pedir(); } if (o.alPasar) o.alPasar(null); });
    cv.addEventListener('keydown', e => { const p = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key]; if (p) { e.preventDefault(); e.stopPropagation(); mover(t.translate(p[0] / t.k, p[1] / t.k)); } else if (e.key === '+') sel.call(zoom.scaleBy, 1.6); else if (e.key === '-') sel.call(zoom.scaleBy, 1 / 1.6); });
    S.$('.mapa-b', caja).addEventListener('click', e => { const b = e.target.closest('[data-z]'); if (!b) return; if (b.dataset.z === 'todo') return o.alVerTodo ? o.alVerTodo() : m.verTodo(400); const f = b.dataset.z === 'mas' ? 2 : .5; animando = true; S.quieto() ? sel.call(zoom.scaleBy, f) : sel.transition().duration(220).call(zoom.scaleBy, f); });
    m.listo = cargarLimites().then(() => { medir(); pedir(); if (document.fonts) document.fonts.ready.then(() => { anchos.clear(); pedir(); }); }).catch(() => { S.pon(globo, S.h`<p>No se ha podido cargar el mapa</p>`); globo.hidden = false; });
    medir(); return m;
  };

  /* ---------- el mapa de una lista (Subastas, En revisión y Mis pujas): al lado si cabe, y se recuerda si se quita; si no, en una ventana ---------- */
  const ancha = window.matchMedia('(min-width:1100px)'); S.mapaCabe = () => ancha.matches;
  S.mapaPuesto = clave => S.mapaCabe() && S.memoria.ver(clave) !== false;
  S.huecoMapa = extra => S.h`<aside class="ex-m" aria-label="Mapa"><div class="ex-mc"></div>${extra || ''}<p class="ex-falta" data-falta hidden></p></aside>`;
  S.botonMapa = puesto => S.h`<button type="button" class="b" data-vermapa aria-pressed="${!!puesto}">${S.i('mapa')}Mapa</button>`;
  /* Pone los puntos de la lista y dice cuántas de ella no salen porque no tienen ubicación */
  S.ponerPuntos = (el, m, ps, total) => { m.puntos(ps); const p = S.$('[data-falta]', el), n = total - ps.length; p.hidden = !n; p.textContent = n + ' sin ubicación'; };
  /* Lo que se señala en la lista se señala en el mapa, y al revés. de: el atributo data- que lleva en la lista el id de cada punto */
  S.mapaJunto = (el, de, o) => {
    const m = new S.Mapa(S.$('.ex-mc', el), Object.assign({ alPasar: ps => { S.$$('.sobre', el).forEach(x => x.classList.remove('sobre')); (ps || []).forEach(p => { const t = S.$('.ex [data-' + de + '="' + p.id + '"]', el); if (t) t.classList.add('sobre'); }); } }, o));
    el.onpointerover = e => { const t = e.target.closest('[data-' + de + ']'); m.resaltar(t ? t.dataset[de] : null); }; return m;
  };
  /* o: { titulo, puntos, lista (para pasar de una ficha a otra), fila(id) } */
  S.ventanaMapa = o => {
    let m = null; S.listasFicha.mapa = o.lista;
    const v = S.ventana({ clase: 'v-mapa', titulo: o.titulo, cuerpo: S.h`<div class="vm"></div><div class="vm-f" hidden></div>`, alCerrar: () => m && m.destruir() }), f = S.$('.vm-f', v.el);
    m = new S.Mapa(S.$('.vm', v.el), { nombre: o.titulo, alTocar: ps => { f.hidden = !ps; if (!ps) return m.elegir(null); m.elegir(ps[0].id); S.pon(f, S.h`<ul class="filas" data-lista="mapa">${ps.slice(0, 30).map(p => o.fila(p.id))}</ul>`); f.scrollTop = 0; S.cargarFotos(f); } });
    m.puntos(o.puntos); m.listo.then(() => m.verTodo());
  };
})(window.S);
