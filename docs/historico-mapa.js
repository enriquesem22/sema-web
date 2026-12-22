/* Mapa de la pestaña «Histórico»: dónde están los lotes terminados, con los barrios y distritos de Madrid, Barcelona y
   Sevilla (dataset barrios, de OpenStreetMap). Pulsar un barrio del mapa, o elegirlo en «Barrio», deja en todo el Histórico
   solo sus lotes: el parámetro sp_h_barrio es el id de un barrio (28079-sol) o de un distrito (28079-d-centro). */
dash.calc('sp_hist_barrios', {
  title: 'Lotes terminados por distrito y barrio',
  description: 'Lotes terminados con los filtros del Histórico (provincia, tipo de bien y administración, sin el de barrio), por distrito y barrio de Madrid, Barcelona y Sevilla, según el punto de cada lote en el mapa y los barrios de OpenStreetMap. Un lote sin punto exacto no tiene barrio. Sirve para el selector «Barrio» y para colorear el mapa.',
  inputs: ['sp_subastas', 'sp_lotes', 'sp_bienes', 'sp_capturas', 'sp_cierres', 'barrios', 'sp_resultados'],
  fn: (subastas, lotes, bienes, capturas, cierres, barrios, resultados) => {
    const rows = SPH.lotes(subastas, lotes, bienes, capturas, cierres, dash.params() || {}, { sinBarrio: true, barrios, resultados });
    const m = new Map();
    const sumar = (id, nivel, nombre, distrito, ciudad) => {
      if (!id) return;
      const x = m.get(id) || { valor: id, nivel, nombre, distrito, ciudad, lotes: 0 };
      x.lotes += 1;
      m.set(id, x);
    };
    rows.forEach((r) => {
      sumar(r.distrito_id, 'distrito', r.distrito, r.distrito, r.ciudad);
      sumar(r.barrio_id, 'barrio', r.barrio, r.distrito, r.ciudad);
    });
    const t = (s) => String(s || '');
    return Array.from(m.values()).sort((a, b) => t(a.ciudad).localeCompare(t(b.ciudad), 'es') || t(a.distrito).localeCompare(t(b.distrito), 'es')
      || (a.nivel === b.nivel ? 0 : a.nivel === 'distrito' ? -1 : 1) || t(a.nombre).localeCompare(t(b.nombre), 'es'));
  }
});

dash.calc('sp_hist_ubic', {
  title: 'Lotes terminados en el mapa',
  description: 'De los lotes terminados con los filtros del Histórico: cuántos tienen punto exacto (la parcela de su referencia catastral o su dirección), cuántos solo su calle, cuántos ninguno (el mapa los pone en el centro de su municipio) y cuántos caen en un barrio de Madrid, Barcelona o Sevilla.',
  inputs: ['sp_hist'],
  fn: (hist) => [{
    lotes: hist.length,
    exactos: hist.filter((r) => r.precision === 'parcela' || r.precision === 'direccion').length,
    calle: hist.filter((r) => r.precision === 'calle').length,
    sin_punto: hist.filter((r) => r.precision === 'municipio').length,
    con_barrio: hist.filter((r) => r.barrio_id).length
  }]
});

(function (H) {
  var MAX_K = 3000, R_TIERRA = 6371008.8;
  var PUNTO = { parcela: 'Punto: la parcela de su referencia catastral (Catastro)', direccion: 'Punto: su dirección (CartoCiudad)',
    calle: 'Punto aproximado: en su calle, sin el número exacto', municipio: 'Sin punto exacto: en el centro de su municipio' };
  function listo(d) { return d.status === 'ok' && Array.isArray(d.data); }
  function geo(d) { return d.status === 'ok' && d.data && Array.isArray(d.data.features); }
  function indice() { var d = dash.data('barrios'); return geo(d) ? H.indiceBarrios(d.data) : null; }
  /* «barrio de Sol (distrito de Centro, Madrid)» o «distrito de Centro (Madrid)» */
  function nombreSel(v) {
    var ix = indice(), x = v && ix ? ix.porId.get(v) : null;
    if (!x) return v ? 'barrio elegido' : '';
    return x.nivel === 'distrito' ? 'distrito de ' + x.nombre + ' (' + x.ciudad + ')'
      : 'barrio de ' + x.nombre + ' (' + (x.distrito ? 'distrito de ' + x.distrito + ', ' : '') + x.ciudad + ')';
  }
  H.nombreBarrio = nombreSel;
  function elegir(v) { dash.setParams({ sp_h_barrio: v || null }); }

  /* Qué límites pide el mapa (solo con la pestaña abierta), aviso de provincia sin barrios y error de los barrios */
  dash.onData(function () {
    var p = dash.params() || {}, hist = p.sp_vista === 'historico', prov = p.prov && SP.MAPAS[p.prov] ? p.prov : '';
    var provs = prov ? [prov] : SP.MAPAS_TODAS;
    document.querySelectorAll('[data-sp-hm-prov]').forEach(function (e) { e.hidden = !hist || provs.indexOf(e.getAttribute('data-sp-hm-prov')) < 0; });
    document.querySelectorAll('[data-sp-hm-ccaa]').forEach(function (e) { e.hidden = !hist || !!prov; });
    /* Los barrios se leen solo con la pestaña abierta: leerlos aquí los cargaría siempre */
    var ix = hist ? indice() : null, err = hist && dash.data('barrios').status === 'error';
    var sinBarrios = !!prov && !!ix && !ix.barrios.some(function (x) { return x.municipio_ine.slice(0, 2) === prov; });
    document.querySelectorAll('[data-sp-hm-sinbarrios]').forEach(function (e) { e.hidden = !sinBarrios; });
    document.querySelectorAll('[data-sp-hm-err]').forEach(function (e) { e.hidden = !err; });
  });
  document.querySelectorAll('[data-h-zoom]').forEach(function (b) {
    b.addEventListener('click', function () { if (H.zoomMapa) H.zoomMapa(Number(b.getAttribute('data-h-zoom'))); });
  });

  dash.draw('sp-h-ubic', function (el) {
    var d = dash.data('sp_hist_ubic');
    if (d.status !== 'loading') el.classList.remove('dash-skeleton');
    var r = listo(d) ? d.data[0] : null;
    el.textContent = r ? SP.int.format(r[el.getAttribute('data-field')]) : '—';
  });
  dash.draw('sp-h-barrio-txt', function (el) {
    var v = (dash.params() || {}).sp_h_barrio, n = v ? nombreSel(v) : '';
    el.textContent = !n ? '' : el.getAttribute('data-forma') === 'final' ? ', en el ' + n : ', ' + n + ',';
  });

  /* Selector «Barrio»: los distritos y barrios con algún lote terminado con los demás filtros, por ciudad */
  dash.draw('sp-h-sel-barrio', function (sel) {
    var d = dash.data('sp_hist_barrios'), filas = listo(d) ? d.data : [], v = (dash.params() || {}).sp_h_barrio || '';
    sel.replaceChildren(new Option('Todos', ''));
    var grupos = new Map();
    filas.forEach(function (r) {
      var g = grupos.get(r.ciudad);
      if (!g) { g = document.createElement('optgroup'); g.label = r.ciudad || 'Otros'; grupos.set(r.ciudad, g); sel.appendChild(g); }
      g.appendChild(new Option((r.nivel === 'distrito' ? 'Distrito ' + r.nombre : ' ' + r.nombre) + ' (' + r.lotes + ')', r.valor));
    });
    if (v && !filas.some(function (r) { return r.valor === v; })) {
      var ix = indice(), x = ix ? ix.porId.get(v) : null;
      sel.appendChild(new Option((x ? (x.nivel === 'distrito' ? 'Distrito ' : '') + x.nombre : v) + ' (0)', v));
    }
    sel.value = v;
    sel.disabled = !filas.length && !v;
    sel.onchange = function () { elegir(sel.value); };
  });

  /* Calles de OpenStreetMap, las mismas del mapa de subastas y con su mismo dibujo (SP.CALLES, del panel), en un lienzo
     bajo el mapa: las carreteras y calles principales de la provincia elegida desde el principio y, al acercar, todas las
     calles de las provincias que se ven. Con «Todas», las de una provincia se piden solo al acercarse a ella. */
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
      if (nuevas.length) { nuevas.forEach(function (c) { m.callesDe.add(c); }); setTimeout(function () { dash.draw('sp-h-mapa'); }, 0); }
    }
    var est = provs.length ? m.ids.map(function (id) { return dash.data(id).status; }) : [];
    var st = est.indexOf('loading') >= 0 ? 'loading' : est.indexOf('error') >= 0 ? 'error' : est.length ? 'ok' : '';
    if (st === 'loading' && !m.esperando) { m.esperando = true; setTimeout(function () { m.esperando = false; avisosCalles(m); }, 600); }
    var clave = m.ids.join(',');
    if (st === 'ok' && m.faltan && m.redibujado !== clave) { m.redibujado = clave; setTimeout(function () { dash.draw('sp-h-mapa'); }, 0); }
    m.svg.classed('sv-cerca', cerca);
    var t = !provs.length ? '' : st === 'error' ? 'No se han podido cargar las calles' : st === 'loading' ? 'Cargando las calles…'
      : !cerca ? 'Acerca el mapa para ver todas las calles' : '';
    m.hint.attr('hidden', t ? null : '').classed('sv-err', st === 'error').text(t);
  }

  function limpiar(m) {
    [m.fondo, m.munis, m.barrios, m.distritos, m.puntos].forEach(function (g) { g.selectAll('*').remove(); });
    m.w = 0; m.marco = null; m.foco = null; m.capas = []; m.ids = []; m.provsCalles = [];
    if (hayCalles()) SP.CALLES.pintar(m);
    m.hint.attr('hidden', '');
  }

  dash.draw('sp-h-mapa', {
    mount: function (el) {
      var lienzo = d3.select(el).append('canvas').attr('aria-hidden', 'true');  /* antes que el SVG: queda debajo */
      var svg = d3.select(el).append('svg').attr('role', 'img');
      var capa = svg.append('g');
      var pixel = document.createElement('canvas');
      pixel.width = pixel.height = 1;
      var m = { svg: svg, capa: capa, fondo: capa.append('g'), munis: capa.append('g'), barrios: capa.append('g'),
        distritos: capa.append('g'), puntos: capa.append('g'), k: 1, w: 0, h: 0, s: 1, marco: null, foco: null,
        canvas: lienzo.node(), ctx: lienzo.node().getContext('2d'), pixel: pixel.getContext('2d', { willReadFrequently: true }),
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
      H.zoomMapa = function (dir) {
        if (!m.w) return;
        if (dir === 0) m.ir(d3.zoomIdentity, true);
        else (suave ? svg.transition().duration(300) : svg).call(m.zoom.scaleBy, dir > 0 ? 2 : 0.5);
      };
      return m;
    },
    update: function (el, m) {
      var W = el.clientWidth;
      if (!W) return;  /* la pestaña está oculta: se dibuja cuando se ve */
      var p = dash.params() || {}, hist = dash.data('sp_hist'), bd = dash.data('barrios'), cuenta = dash.data('sp_hist_barrios');
      m.tip.attr('hidden', '');
      var aviso = function (t, err) { m.msg.attr('hidden', t ? null : '').classed('sv-err', !!err).text(t || ''); };
      if (hist.status === 'error') { limpiar(m); aviso('No se han podido cargar los lotes terminados.', true); return; }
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
      var ix = geo(bd) ? H.indiceBarrios(bd.data) : null;
      var deProv = function (x) { return !prov || x.municipio_ine.slice(0, 2) === prov; };
      var barrios = ix ? ix.barrios.filter(deProv) : [], distritos = ix ? ix.distritos.filter(deProv) : [];
      var filas = Array.isArray(hist.data) ? hist.data : [];

      /* Marco: la provincia elegida o, con «Todas», la España peninsular y Baleares; mientras cargan sus límites, los puntos */
      var marco = ccaa.length ? ccaa : provFeats.length ? provFeats : munis, tipoMarco = ccaa.length ? 'ccaa' : provFeats.length ? 'prov' : 'munis';
      if (!marco.length) {
        var ll = filas.filter(function (r) { return r.lat != null; });
        if (!ll.length) { limpiar(m); aviso(hist.status === 'ok' && !filas.length ? 'Ningún lote terminado con estos filtros.' : 'Cargando el mapa…'); return; }
        var x0 = d3.min(ll, function (r) { return r.lon; }), x1 = d3.max(ll, function (r) { return r.lon; });
        var y0 = d3.min(ll, function (r) { return r.lat; }), y1 = d3.max(ll, function (r) { return r.lat; });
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
        var M = SP.MAPAS[c];
        if (M.red && (prov || m.callesDe.has(c))) m.ids.push(M.red);
        if (m.callesDe.has(c)) m.ids.push(M.calles);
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

      /* Barrios (con lotes, tintados; el elegido, marcado) y distritos encima, solo su contorno */
      var nB = new Map((listo(cuenta) ? cuenta.data : []).map(function (r) { return [r.valor, r.lotes]; }));
      var sel = p.sp_h_barrio || '', selX = ix && sel ? ix.porId.get(sel) || null : null;
      m.barrios.selectAll('path.sv-h-barrio').data(barrios, function (x) { return x.id; }).join('path')
        .attr('class', function (x) { return 'sv-h-barrio' + (nB.get(x.id) ? ' con' : '') + (x.id === sel || (x.distrito_id && x.distrito_id === sel) ? ' sel' : ''); })
        .attr('d', function (x) { return path(x.f); })
        .on('mousemove', function (e, x) {
          var n = nB.get(x.id) || 0, actual = (dash.params() || {}).sp_h_barrio;
          SP.tip(m.tip.node(), el, e, x.nombre, [
            (x.distrito ? 'Distrito de ' + x.distrito + ' · ' : '') + x.ciudad,
            n ? SP.int.format(n) + (n === 1 ? ' lote terminado' : ' lotes terminados') + ' con estos filtros' : 'Ningún lote terminado con estos filtros',
            x.id === actual ? 'Pulsa para volver a ver todos' : 'Pulsa para ver solo sus lotes en todo el Histórico']);
        })
        .on('mouseleave', function () { m.tip.attr('hidden', ''); })
        .on('click', function (e, x) { m.tip.attr('hidden', ''); elegir((dash.params() || {}).sp_h_barrio === x.id ? null : x.id); });
      m.distritos.selectAll('path.sv-h-distrito').data(distritos, function (x) { return x.id; }).join('path')
        .attr('class', function (x) { return 'sv-h-distrito' + (x.id === sel ? ' sel' : ''); })
        .attr('d', function (x) { return path(x.f); });

      /* Un punto por lote, del color de su resultado. Los que comparten sitio (mismo edificio, o sin punto exacto en el
         centro de su municipio) se reparten en espiral alrededor, en píxeles de pantalla, para que se vean y se puedan pulsar */
      var centro = new Map(munis.map(function (f) { return [f.properties.ine, path.centroid(f)]; }));
      var grupos = new Map(), sinSitio = 0, fuera = 0;
      filas.forEach(function (r) {
        var x, y, aprox;
        if (r.lat != null && r.lon != null) { var q = proj([r.lon, r.lat]); x = q[0]; y = q[1]; aprox = r.precision === 'calle'; }
        else if (r.municipio_ine && centro.has(r.municipio_ine)) { var c = centro.get(r.municipio_ine); x = c[0]; y = c[1]; aprox = true; }
        else { sinSitio += 1; return; }
        if (!(x >= 0 && x <= w && y >= 0 && y <= h)) { fuera += 1; return; }
        var k = r.lat != null ? r.lat.toFixed(5) + ',' + r.lon.toFixed(5) : 'm' + r.municipio_ine;
        var g = grupos.get(k) || { x: x, y: y, aprox: aprox, items: [] };
        g.items.push(r);
        grupos.set(k, g);
      });
      var datos = [];
      grupos.forEach(function (g) {
        var n = g.items.length;
        g.items.forEach(function (r, i) {
          var rad = n > 1 ? 6 * Math.sqrt(i + 0.6) : 0, ang = i * 2.39996;
          datos.push({ k: r.clave, x: g.x, y: g.y, dx: rad * Math.cos(ang), dy: rad * Math.sin(ang), aprox: g.aprox, r: r, n: n });
        });
      });
      datos.sort(function (a, b) { return (b.aprox ? 1 : 0) - (a.aprox ? 1 : 0); });
      var mostrar = function (e, d) {
        var r = d.r, l = [(r.subtipos || r.tipo) + ' · ' + r.municipio + (r.barrio ? ' · ' + r.barrio : '')];
        l.push(r.resultado_txt + (r.precio_cierre != null ? ' · ' + SP.eur0.format(r.precio_cierre) + (r.pct_valor != null ? ' (' + r.pct_valor + ' % del valor)' : '') : ''));
        if (r.valor_subasta != null) l.push('Valor de subasta ' + SP.eur0.format(r.valor_subasta));
        l.push('Concluyó el ' + SP.fecha(r.fecha_cierre, false));
        l.push(PUNTO[r.precision] || PUNTO.municipio);
        if (d.n > 1) l.push(d.n + ' lotes en este mismo punto');
        l.push(r.en_panel === 0 ? 'Pulsa para abrir su ficha en el Portal' : 'Pulsa para ver su ficha');
        SP.tip(m.tip.node(), el, e, r.sub + (r.lote ? ' · lote ' + r.lote : ''), l);
      };
      var abrir = function (d) { m.tip.attr('hidden', ''); if (H.verFicha) H.verFicha(d.r); };
      var gs = m.puntos.selectAll('g.sv-h-pt').data(datos, function (d) { return d.k; })
        .join(function (enter) { var gg = enter.append('g'); gg.append('circle'); return gg; });
      gs.attr('class', function (d) { return 'sv-h-pt' + (d.aprox ? ' aprox' : ''); })
        .attr('tabindex', 0).attr('role', 'button')
        .attr('aria-label', function (d) { return d.r.sub + (d.r.lote ? ', lote ' + d.r.lote : '') + ', ' + (d.r.tipo || 'bien') + ' en ' + d.r.municipio + (d.r.barrio ? ', ' + d.r.barrio : '') + ': ' + d.r.resultado_txt + (d.aprox ? ', ubicación aproximada' : ''); })
        .on('mousemove', mostrar).on('mouseleave', function () { m.tip.attr('hidden', ''); })
        .on('click', function (e, d) { e.stopPropagation(); abrir(d); })
        .on('keydown', function (e, d) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(d); } });
      gs.select('circle').attr('r', function (d) { return d.n > 1 ? 4.5 : 5.5; })
        .style('fill', function (d) { return H.color(d.r.resultado); })
        .style('stroke', function (d) { return d.aprox ? H.color(d.r.resultado) : null; });
      gs.order();

      var ciudades = Array.from(new Set(barrios.map(function (x) { return x.ciudad; })));
      m.svg.attr('aria-label', 'Mapa de ' + (prov ? 'la provincia de ' + (SP.nombreProv(prov) || prov) : 'España, sin Canarias') + (ciudades.length ? ', con los barrios y distritos de ' + ciudades.join(', ') : '')
        + ': ' + datos.length + (datos.length === 1 ? ' lote terminado' : ' lotes terminados') + ' como puntos del color de su resultado' + (sel ? ', solo los del ' + nombreSel(sel) : ''));
      aviso(hist.status === 'ok' && !filas.length ? 'Ningún lote terminado con estos filtros.'
        : filas.length && !datos.length ? 'Ninguno de estos lotes tiene todavía un punto en el mapa.'
        : sinSitio + fuera ? (sinSitio + fuera === 1 ? '1 lote no sale' : (sinSitio + fuera) + ' lotes no salen') + ' en el mapa: '
          + [sinSitio ? sinSitio + ' sin ubicación' : '', fuera ? fuera + ' fuera de la zona del mapa' : ''].filter(Boolean).join(' y ') : null);

      /* Encuadre: al cambiar de provincia, de tamaño o de barrio elegido, y al llegar los lotes; si no, se respeta el zoom */
      var claveFoco = claveMarco + '|' + sel + '|' + (datos.length ? 1 : 0);
      m.marco = claveMarco; m.w = w; m.h = h;
      if (claveFoco !== m.foco) {
        var primero = !m.foco;
        m.foco = claveFoco;
        var caja = null, minimo = 2500;
        if (selX) { caja = path.bounds(selX.f); minimo = 700; }
        else {
          var ex = datos.filter(function (d) { return d.r.lat != null; });
          if (ex.length) caja = [[d3.min(ex, function (d) { return d.x; }), d3.min(ex, function (d) { return d.y; })], [d3.max(ex, function (d) { return d.x; }), d3.max(ex, function (d) { return d.y; })]];
        }
        var tr = d3.zoomIdentity;
        if (caja && isFinite(caja[0][0])) {
          var c0 = proj.invert([w / 2, h / 2]) || [0, 40], mpp = R_TIERRA * Math.cos(c0[1] * Math.PI / 180) / proj.scale();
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
})(window.SPH);
