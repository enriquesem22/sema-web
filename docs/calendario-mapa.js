/* Mapa de la pestaña «Calendario», debajo del mes: dónde están los inmuebles de las subastas del día elegido (las que ese
   día empiezan, terminan o se registran en el panel, según los botones del calendario), con los mismos límites y calles
   que el mapa de subastas. Cada punto lleva el color de lo que pasa ese día; pulsarlo abre la ficha de su subasta. */
window.SPCM = window.SPCM || {};
(function (M) {
  var fP = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' });
  /* Día (AAAA-MM-DD) de un momento, en hora de Madrid, como en el calendario */
  M.dia = function (v) {
    if (!v) return null;
    var d = new Date(v);
    if (isNaN(d)) return null;
    var o = {};
    fP.formatToParts(d).forEach(function (x) { o[x.type] = x.value; });
    return o.year + '-' + o.month + '-' + o.day;
  };
  M.num = function (v) { if (v == null || v === '') return null; var n = Number(v); return isFinite(n) ? n : null; };
})(window.SPCM);

dash.calc('sp_cal_puntos', {
  title: 'Inmuebles de las subastas del calendario',
  description: 'Un registro por inmueble de cada subasta del calendario (con los filtros de la página, también las que ya no se celebran, sin los inmuebles que has descartado; con «Solo en revisión», solo los inmuebles que tienes en revisión), con su punto en el mapa: la parcela de su referencia catastral o su dirección (Catastro y CartoCiudad); sin él, el mapa lo pone en el centro de su municipio (precision = municipio). dia_inicio, dia_fin y dia_registro son los días (hora de Madrid) en que su subasta empieza, termina y salió por primera vez en la búsqueda diaria del panel. El mapa bajo el calendario enseña los del día elegido.',
  inputs: ['sp_cal', 'sp_subastas', 'sp_bienes', 'sp_marcas'],
  fn: (cal, subastas, bienes, marcas) => {
    const p = dash.params() || {};
    const porSub = new Map(subastas.map((r) => [r.sub, r]));
    const bm = SP.porSubasta(bienes), mk = SP.mapaMarcas(marcas), out = [];
    cal.forEach((c) => {
      const r = porSub.get(c.sub);
      if (!r) return;
      SP.bienesDeFila(r, bm.get(c.sub) || [], p, p.sp_cal_rev === '1' ? 'revision' : '', mk, true).filter((b) => b.clase === 'Inmueble').forEach((b) => {
        const lat = SPCM.num(b.lat), lon = SPCM.num(b.lon), ok = lat != null && lon != null;
        out.push({
          clave: SP.claveBien(b), sub: c.sub, lote: b.lote == null || b.lote === '' ? null : String(b.lote),
          lat: ok ? lat : null, lon: ok ? lon : null, precision: ok ? (b.ubicacion_precision || 'direccion') : 'municipio',
          municipio_ine: b.municipio_ine ? String(b.municipio_ine) : null, municipio: b.municipio || b.localidad || null,
          subtipo: b.subtipo || null, direccion: b.direccion || null, grupo: c.grupo || null, situacion: c.situacion || null,
          valor_ref: c.valor_ref == null ? null : Number(c.valor_ref), n_lotes: c.n_lotes == null ? null : Number(c.n_lotes),
          marca: SP.estadoBien(mk, b) || null,
          dia_inicio: SPCM.dia(c.fecha_inicio), dia_fin: SPCM.dia(c.fecha_conclusion), dia_registro: SPCM.dia(c.fecha_registro)
        });
      });
    });
    return out;
  }
});

(function (M) {
  var MAX_K = 3000, R_TIERRA = 6371008.8;
  var DIA = { inicio: 'dia_inicio', fin: 'dia_fin', registro: 'dia_registro' };
  var PUNTO = { parcela: 'Punto: la parcela de su referencia catastral (Catastro)', direccion: 'Punto: su dirección (CartoCiudad)',
    calle: 'Punto aproximado: en su calle, sin el número exacto', municipio: 'Sin punto exacto: en el centro de su municipio' };
  function geo(d) { return d.status === 'ok' && d.data && Array.isArray(d.data.features); }
  function listo(d) { return d.status === 'ok' && Array.isArray(d.data); }
  /* Los tipos de fecha encendidos en los botones del calendario (Empieza, Termina, Registrada en el panel) */
  function tiposActivos() { var C = SP.cal; return C && Array.isArray(C.TIPOS) ? C.TIPOS.filter(function (t) { return C.tipos[t.k]; }) : []; }
  function colorDe(t) { return SP.cal && SP.cal.color ? SP.cal.color(t) : dash.colors[0]; }

  /* Qué límites pide el mapa (solo con la pestaña abierta) */
  dash.onData(function () {
    var p = dash.params() || {}, cal = p.sp_vista === 'calendario', prov = p.prov && SP.MAPAS[p.prov] ? p.prov : '';
    var provs = prov ? [prov] : SP.MAPAS_TODAS;
    document.querySelectorAll('[data-sp-cm-prov]').forEach(function (e) { e.hidden = !cal || provs.indexOf(e.getAttribute('data-sp-cm-prov')) < 0; });
    document.querySelectorAll('[data-sp-cm-ccaa]').forEach(function (e) { e.hidden = !cal || !!prov; });
  });
  document.querySelectorAll('[data-cm-zoom]').forEach(function (b) {
    b.addEventListener('click', function () { if (M.zoomMapa) M.zoomMapa(Number(b.getAttribute('data-cm-zoom'))); });
  });
  dash.draw('sp-cal-mapa-dia', function (el) {
    var C = SP.cal;
    el.textContent = C && C.dia && C.diaLargo ? C.diaLargo(C.dia) : '—';
  });

  /* Calles de OpenStreetMap, las mismas del mapa de subastas y con su mismo dibujo (SP.CALLES), en un lienzo bajo el mapa */
  function hayCalles() { return !!(SP.CALLES && SP.CALLES.pintar && SP.CALLES.decodificar); }
  function mppDe(m) { return m.mpp1 ? m.mpp1 / (m.t.k * m.s) : Infinity; }
  function provsVisibles(m) {
    if (!m.cajas || !m.w) return [];
    var t = m.t, vx0 = -t.x / t.k, vy0 = -t.y / t.k, vx1 = (m.w - t.x) / t.k, vy1 = (m.h - t.y) / t.k;
    return m.cajas.filter(function (c) { var b = c[1]; return b[0][0] <= vx1 && b[1][0] >= vx0 && b[0][1] <= vy1 && b[1][1] >= vy0; })
      .map(function (c) { return c[0]; });
  }
  function pintarCalles(m) { if (hayCalles()) SP.CALLES.pedirPintar(m); }
  function avisosCalles(m) {
    var provs = hayCalles() && m.w ? m.provsCalles : [], cerca = provs.length > 0 && mppDe(m) < SP.CALLES.MPP_CALLES;
    if (cerca) {
      var nuevas = provsVisibles(m).filter(function (c) { return provs.indexOf(c) >= 0 && !m.callesDe.has(c); });
      if (nuevas.length) { nuevas.forEach(function (c) { m.callesDe.add(c); }); setTimeout(function () { dash.draw('sp-cal-mapa'); }, 0); }
    }
    var est = provs.length ? m.ids.map(function (id) { return dash.data(id).status; }) : [];
    var st = est.indexOf('loading') >= 0 ? 'loading' : est.indexOf('error') >= 0 ? 'error' : est.length ? 'ok' : '';
    if (st === 'loading' && !m.esperando) { m.esperando = true; setTimeout(function () { m.esperando = false; avisosCalles(m); }, 600); }
    var clave = m.ids.join(',');
    if (st === 'ok' && m.faltan && m.redibujado !== clave) { m.redibujado = clave; setTimeout(function () { dash.draw('sp-cal-mapa'); }, 0); }
    m.svg.classed('sv-cerca', cerca);
    var t = !provs.length ? '' : st === 'error' ? 'No se han podido cargar las calles' : st === 'loading' ? 'Cargando las calles…'
      : !cerca ? 'Acerca el mapa para ver todas las calles' : '';
    m.hint.attr('hidden', t ? null : '').classed('sv-err', st === 'error').text(t);
  }
  function limpiar(m) {
    [m.fondo, m.munis, m.puntos].forEach(function (g) { g.selectAll('*').remove(); });
    m.w = 0; m.marco = null; m.foco = null; m.capas = []; m.ids = []; m.provsCalles = [];
    if (hayCalles()) SP.CALLES.pintar(m);
    m.hint.attr('hidden', '');
  }
  function abrir(m, d) {
    m.tip.attr('hidden', '');
    SP.inmElegido = d.r.clave;
    dash.setParams({ sp_vista: null, sp_inm: null, sp_sel: d.r.sub });
    requestAnimationFrame(function () { requestAnimationFrame(function () { var f = document.getElementById('ficha'); if (f) f.scrollIntoView({ block: 'start' }); }); });
  }

  dash.draw('sp-cal-mapa', {
    mount: function (el) {
      var lienzo = d3.select(el).append('canvas').attr('aria-hidden', 'true');  /* antes que el SVG: queda debajo */
      var svg = d3.select(el).append('svg').attr('role', 'img');
      var capa = svg.append('g');
      var pixel = document.createElement('canvas');
      pixel.width = pixel.height = 1;
      var m = { svg: svg, capa: capa, fondo: capa.append('g'), munis: capa.append('g'), puntos: capa.append('g'), k: 1, w: 0, h: 0, s: 1,
        marco: null, foco: null, canvas: lienzo.node(), ctx: lienzo.node().getContext('2d'), pixel: pixel.getContext('2d', { willReadFrequently: true }),
        t: d3.zoomIdentity, capas: [], ids: [], provsCalles: [], cache: {}, anchos: new Map(), callesDe: new Set(), maxK: MAX_K };
      m.sonda = d3.select(el).append('span').attr('hidden', '').node();
      m.tip = d3.select(el).append('div').attr('class', 'sv-tip').attr('hidden', '');
      m.msg = d3.select(el).append('p').attr('class', 'sv-maphint').attr('hidden', '');
      m.hint = d3.select(el).append('p').attr('class', 'sv-maphint sv-h-callehint').attr('hidden', '');
      m.escala = function () {
        var s = (SP.escalaPt || 1) / m.k;
        m.puntos.selectAll('g.sv-h-pt').attr('transform', function (d) { return 'translate(' + d.x + ',' + d.y + ') scale(' + s + ') translate(' + d.dx + ',' + d.dy + ')'; });
      };
      m.zoom = d3.zoom().scaleExtent([1, MAX_K]).on('zoom', function (e) {
        m.k = e.transform.k; m.t = e.transform;
        capa.attr('transform', e.transform);
        m.escala();
        m.tip.attr('hidden', '');
        avisosCalles(m); pintarCalles(m);
      });
      svg.call(m.zoom.clickDistance(5));
      if (SP.toquesMapa) SP.toquesMapa(svg.node(), 'g.sv-h-pt');
      if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { pintarCalles(m); });
      var suave = !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      m.ir = function (tr, animar) { (animar && suave ? svg.transition().duration(450) : svg).call(m.zoom.transform, tr); };
      M.zoomMapa = function (dir) {
        if (!m.w) return;
        if (dir === 0) m.ir(d3.zoomIdentity, true);
        else (suave ? svg.transition().duration(300) : svg).call(m.zoom.scaleBy, dir > 0 ? 2 : 0.5);
      };
      return m;
    },
    update: function (el, m) {
      var W = el.clientWidth;
      if (!W) return;  /* la pestaña está oculta: se dibuja cuando se ve */
      var p = dash.params() || {}, C = SP.cal || {}, dia = C.dia || null, ts = tiposActivos();
      var pts = dash.data('sp_cal_puntos'), cd = dash.data('sp_cal');
      m.tip.attr('hidden', '');
      var aviso = function (t, err) { m.msg.attr('hidden', t ? null : '').classed('sv-err', !!err).text(t || ''); };
      if (pts.status === 'error' || cd.status === 'error') { limpiar(m); aviso('No se han podido cargar las subastas del calendario.', true); return; }
      var prov = p.prov && SP.MAPAS[p.prov] ? p.prov : '', provs = prov ? [prov] : SP.MAPAS_TODAS.slice();
      var munis = [], provFeats = [], porProv = {};
      provs.forEach(function (c) {
        var l = dash.data(SP.MAPAS[c].limites);
        if (!geo(l)) return;
        porProv[c] = l.data.features;
        l.data.features.forEach(function (f) { (f.properties && f.properties.provincia ? provFeats : munis).push(f); });
      });
      var dc = prov ? null : dash.data('limites_ccaa');
      var ccaa = dc && geo(dc) ? dc.data.features.filter(function (f) { return f.properties && f.properties.ccaa && f.properties.ccaa !== '05'; }) : [];

      /* Inmuebles del día elegido, con lo que pasa ese día (solo los tipos de fecha encendidos) */
      var filas = [];
      if (dia && listo(pts)) {
        pts.data.forEach(function (r) {
          var ev = ts.filter(function (t) { return r[DIA[t.k]] === dia; });
          if (ev.length) filas.push({ r: r, ev: ev });
        });
      }
      var subsDia = new Set();
      if (dia && listo(cd)) cd.data.forEach(function (r) { if (ts.some(function (t) { return SPCM.dia(r[t.campo]) === dia; })) subsDia.add(r.sub); });
      var subsConInm = new Set(filas.map(function (x) { return x.r.sub; }));
      var sinInm = 0;
      subsDia.forEach(function (s) { if (!subsConInm.has(s)) sinInm += 1; });
      var cargando = pts.status === 'loading' || cd.status === 'loading';

      /* Marco: la provincia elegida o, con «Todas», la España peninsular y Baleares; mientras cargan sus límites, los puntos */
      var marco = ccaa.length ? ccaa : provFeats.length ? provFeats : munis, tipoMarco = ccaa.length ? 'ccaa' : provFeats.length ? 'prov' : 'munis';
      if (!marco.length) {
        var ll = filas.filter(function (x) { return x.r.lat != null; });
        if (!ll.length) { limpiar(m); aviso(cargando ? 'Cargando el mapa…' : !filas.length ? 'Ese día no hay subastas con inmuebles con estos filtros.' : 'Cargando el mapa…'); return; }
        var x0 = d3.min(ll, function (x) { return x.r.lon; }), x1 = d3.max(ll, function (x) { return x.r.lon; });
        var y0 = d3.min(ll, function (x) { return x.r.lat; }), y1 = d3.max(ll, function (x) { return x.r.lat; });
        marco = [{ type: 'Feature', properties: {}, geometry: { type: 'MultiPoint', coordinates: [[x0 - 0.05, y0 - 0.05], [x1 + 0.05, y1 + 0.05]] } }];
        tipoMarco = 'puntos';
      }
      var fc = { type: 'FeatureCollection', features: marco };
      var b0 = d3.geoPath(d3.geoMercator().fitSize([1000, 1000], fc)).bounds(fc);
      var alto = Math.max(0.55, Math.min(1, (b0[1][1] - b0[0][1] + 20) / (b0[1][0] - b0[0][0] + 20)));
      var w = Math.max(240, W), h = Math.round(w > 900 ? Math.min(w * alto, Math.max(520, w * 0.6)) : w * alto);
      var proj = d3.geoMercator().fitExtent([[10, 10], [w - 10, h - 10]], fc), path = d3.geoPath(proj);
      m.svg.attr('viewBox', '0 0 ' + w + ' ' + h);
      m.zoom.extent([[0, 0], [w, h]]).translateExtent([[0, 0], [w, h]]);
      var claveMarco = prov + '|' + w + 'x' + h + '|' + tipoMarco + marco.length, nuevoMarco = claveMarco !== m.marco;

      /* Lienzo de las calles, del tamaño del SVG, y las capas de calles que tocan (decodificadas una vez por encuadre) */
      var cssW = el.clientWidth || w;
      m.w = w; m.h = h; m.s = cssW / w; m.dpr = window.devicePixelRatio || 1;
      var cw = Math.round(cssW * m.dpr), chh = Math.round(h * m.s * m.dpr);
      if (m.canvas.width !== cw || m.canvas.height !== chh) { m.canvas.width = cw; m.canvas.height = chh; }
      m.canvas.style.width = cssW + 'px'; m.canvas.style.height = (h * m.s) + 'px';
      m.mpp1 = R_TIERRA * Math.cos((proj.invert([w / 2, h / 2]) || [0, 40])[1] * Math.PI / 180) / proj.scale();
      m.maxK = hayCalles() ? Math.max(24, m.mpp1 / (m.s * SP.CALLES.MPP_MIN)) : MAX_K;
      m.zoom.scaleExtent([1, m.maxK]);
      m.provPath = provFeats.length ? new Path2D(path({ type: 'FeatureCollection', features: provFeats })) : null;
      m.fuente = '500 11px ' + getComputedStyle(el).fontFamily;
      m.cajas = Object.keys(porProv).map(function (c) { return [c, path.bounds({ type: 'FeatureCollection', features: porProv[c] })]; });
      m.provsCalles = hayCalles() ? provs.filter(function (c) { return porProv[c] && SP.MAPAS[c].calles; }) : [];
      m.ids = [];
      m.provsCalles.forEach(function (c) {
        var Mp = SP.MAPAS[c];
        if (Mp.red && (prov || m.callesDe.has(c))) m.ids.push(Mp.red);
        if (m.callesDe.has(c)) m.ids.push(Mp.calles);
      });
      m.capas = [];
      m.ids.forEach(function (id) {
        var d = dash.data(id);
        if (d.status !== 'ok' || !d.data || !Array.isArray(d.data.vias)) return;
        var c = m.cache[id];
        if (!c || c.clave !== claveMarco || (c.doc !== d.data && c.n !== d.data.vias.length)) {
          c = m.cache[id] = { doc: d.data, n: d.data.vias.length, clave: claveMarco, res: SP.CALLES.decodificar(d.data, proj) };
        }
        m.capas.push(c.res);
      });
      m.faltan = m.ids.length - m.capas.length;

      /* Fondo: comunidades autónomas («Todas»), límite de la provincia y municipios */
      m.fondo.selectAll('path.sv-ccaa').data(ccaa, function (f) { return f.properties.ccaa; }).join('path').attr('class', 'sv-ccaa').attr('d', path);
      m.fondo.selectAll('path.sv-provline').data(provFeats).join('path').attr('class', 'sv-provline').attr('d', path);
      m.munis.selectAll('path.sv-h-muni').data(munis, function (f) { return f.properties.ine; }).join('path').attr('class', 'sv-h-muni').attr('d', path);

      /* Un punto por inmueble, del color de lo que pasa ese día. Los que comparten sitio (mismo edificio, o sin punto
         exacto en el centro de su municipio) se reparten en espiral alrededor, en píxeles de pantalla */
      var centro = new Map(munis.map(function (f) { return [f.properties.ine, path.centroid(f)]; }));
      var grupos = new Map(), sinSitio = 0, fuera = 0;
      filas.forEach(function (it) {
        var r = it.r, x, y, aprox;
        if (r.lat != null && r.lon != null) { var q = proj([r.lon, r.lat]); x = q[0]; y = q[1]; aprox = r.precision === 'calle'; }
        else if (r.municipio_ine && centro.has(r.municipio_ine)) { var c = centro.get(r.municipio_ine); x = c[0]; y = c[1]; aprox = true; }
        else { sinSitio += 1; return; }
        if (!(x >= 0 && x <= w && y >= 0 && y <= h)) { fuera += 1; return; }
        var k = r.lat != null ? r.lat.toFixed(5) + ',' + r.lon.toFixed(5) : 'm' + r.municipio_ine;
        var g = grupos.get(k) || { x: x, y: y, aprox: aprox, items: [] };
        g.items.push(it);
        grupos.set(k, g);
      });
      var datos = [];
      grupos.forEach(function (g) {
        var n = g.items.length;
        g.items.forEach(function (it, i) {
          var rad = n > 1 ? 6 * Math.sqrt(i + 0.6) : 0, ang = i * 2.39996;
          datos.push({ k: it.r.clave, x: g.x, y: g.y, dx: rad * Math.cos(ang), dy: rad * Math.sin(ang), aprox: g.aprox, r: it.r, ev: it.ev, n: n });
        });
      });
      datos.sort(function (a, b) { return (b.aprox ? 1 : 0) - (a.aprox ? 1 : 0); });
      var mostrar = function (e, d) {
        var r = d.r, l = [];
        l.push(d.ev.map(function (t) { return t.titulo; }).join(' · ') + ' este día');
        l.push(r.sub + (r.lote ? ' · lote ' + r.lote : '') + ' · ' + (r.subtipo || 'inmueble')
          + (r.valor_ref != null ? ' · ' + (Number(r.n_lotes) > 1 ? 'desde ' : '') + SP.eur.format(r.valor_ref) : ''));
        l.push([r.grupo, r.situacion, r.marca === 'revision' ? 'en revisión' : r.marca === 'archivada' ? 'archivado' : null].filter(Boolean).join(' · '));
        l.push(PUNTO[r.precision] || PUNTO.municipio);
        if (d.n > 1) l.push(d.n + ' inmuebles en este mismo punto');
        l.push('Pulsa para ver la ficha de su subasta');
        SP.tip(m.tip.node(), el, e, r.lat == null ? (r.municipio || '') + ' · sin punto exacto' : (r.direccion || r.municipio || ''), l);
      };
      var gs = m.puntos.selectAll('g.sv-h-pt').data(datos, function (d) { return d.k; })
        .join(function (enter) { var gg = enter.append('g'); gg.append('circle'); return gg; });
      gs.attr('class', function (d) { return 'sv-h-pt' + (d.aprox ? ' aprox' : ''); })
        .attr('tabindex', 0).attr('role', 'button')
        .attr('aria-label', function (d) { return (d.r.subtipo || 'Inmueble') + ' de ' + d.r.sub + (d.r.lote ? ', lote ' + d.r.lote : '') + ' en ' + (d.r.municipio || '') + ': ' + d.ev.map(function (t) { return t.titulo.toLowerCase(); }).join(' y ') + ' este día' + (d.aprox ? ', ubicación aproximada' : ''); })
        .on('mousemove', mostrar).on('mouseleave', function () { m.tip.attr('hidden', ''); })
        .on('click', function (e, d) { e.stopPropagation(); abrir(m, d); })
        .on('keydown', function (e, d) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(m, d); } });
      gs.select('circle').attr('r', function (d) { return d.n > 1 ? 4.5 : 5.5; })
        .style('fill', function (d) { return colorDe(d.ev[0]); })
        .style('stroke', function (d) { return d.aprox ? colorDe(d.ev[0]) : null; });
      gs.order();

      m.svg.attr('aria-label', 'Mapa de ' + (prov ? 'la provincia de ' + (SP.nombreProv(prov) || prov) : 'España, sin Canarias') + ' con '
        + datos.length + (datos.length === 1 ? ' inmueble' : ' inmuebles') + ' de las subastas que ' + ts.map(function (t) { return t.varios; }).join(', ')
        + ' el ' + (C.diaLargo && dia ? C.diaLargo(dia) : 'día elegido') + ', del color de lo que pasa ese día');
      var faltanTxt = [sinSitio + fuera ? (sinSitio + fuera === 1 ? '1 inmueble no sale' : (sinSitio + fuera) + ' inmuebles no salen') + ' en el mapa ('
          + [sinSitio ? sinSitio + ' sin ubicación' : '', fuera ? fuera + ' fuera de la zona del mapa' : ''].filter(Boolean).join(' y ') + ')' : '',
        sinInm ? (sinInm === 1 ? '1 subasta de ese día no tiene' : sinInm + ' subastas de ese día no tienen') + ' inmuebles con estos filtros' : '']
        .filter(Boolean).join(' · ');
      aviso(!dia ? 'Pulsa un día del calendario para ver sus subastas en el mapa.'
        : !ts.length ? 'Enciende «Empieza», «Termina» o «Registrada en el panel» para ver subastas en el mapa.'
        : cargando && !filas.length ? 'Cargando las subastas…'
        : !filas.length ? (subsDia.size ? 'Las subastas de ese día no tienen inmuebles con estos filtros.' : 'Ese día no empieza, termina ni se registra ninguna subasta con estos filtros.')
        : faltanTxt || null);

      /* Encuadre: al cambiar de provincia, de tamaño, de día o de fechas encendidas; si no, se respeta el zoom */
      var claveFoco = claveMarco + '|' + dia + '|' + ts.map(function (t) { return t.k; }).join(',') + '|' + datos.length;
      m.marco = claveMarco;
      if (claveFoco !== m.foco) {
        var primero = !m.foco;
        m.foco = claveFoco;
        var ex = datos.filter(function (d) { return d.r.lat != null; }), tr = d3.zoomIdentity;
        if (ex.length) {
          var caja = [[d3.min(ex, function (d) { return d.x; }), d3.min(ex, function (d) { return d.y; })], [d3.max(ex, function (d) { return d.x; }), d3.max(ex, function (d) { return d.y; })]];
          var c0 = proj.invert([w / 2, h / 2]) || [0, 40], mpp = R_TIERRA * Math.cos(c0[1] * Math.PI / 180) / proj.scale(), minimo = 2500;
          var bw = Math.max(caja[1][0] - caja[0][0], minimo / mpp), bh = Math.max(caja[1][1] - caja[0][1], minimo / mpp * h / w);
          var kk = Math.max(1, Math.min(m.maxK, 0.85 * Math.min(w / bw, h / bh)));
          tr = d3.zoomIdentity.translate(w / 2, h / 2).scale(kk).translate(-(caja[0][0] + caja[1][0]) / 2, -(caja[0][1] + caja[1][1]) / 2);
        }
        m.ir(tr, !primero && !nuevoMarco);
      } else m.escala();
      avisosCalles(m);
      pintarCalles(m);
    }
  });
})(window.SPCM);
