/* Pestaña «Histórico»: las subastas que ya han terminado, lote a lote, para ver a qué precio se cierran y cuándo
   quedan desiertas. El resultado final y el precio de cierre se leen, cuando los tiene, de estas columnas de cada lote
   (sp_lotes) o, en una subasta de un solo lote, de la propia subasta (sp_subastas):
     resultado      texto con «adjudicada», «desierta», «suspendida», «cancelada»… (o estado_final)
     precio_cierre  importe final en euros (también vale remate, puja_maxima o puja_importe)
   Las subastas que ha consultado la app «Fichas y cierres de subastas» (tabla sp_cierres, una fila por lote) toman de
   ella su resultado (con pujas, desierta o sin dato), su precio de cierre (el importe de adjudicación o, si el Portal no
   lo publica, la puja máxima final: precio_tipo), sus importes y el tipo y el municipio de sus bienes. También salen las
   que el panel no tiene en sp_subastas: esas se abren en el Portal.
   Web propia: los lotes del panel toman su resultado de las tablas de Supabase (sp_resultados), que se llenan cada día
   releyendo en el Portal las subastas terminadas. Si están todos los de una subasta, mandan sobre la app.
   Mientras un lote no tiene resultado, se aproxima con lo que decía su ficha en la última consulta del panel. */
window.SPH = window.SPH || {};
(function (H) {
  H.RES = ['adjudicada', 'desierta', 'suspendida', 'sin_dato'];
  H.RES_TXT = { adjudicada: 'Con pujas', desierta: 'Desierta', suspendida: 'Suspendida o retirada', sin_dato: 'Sin dato' };
  H.color = function (k) {
    var i = H.RES.indexOf(k);
    return k === 'sin_dato' || i < 0 ? 'var(--cds-chart-muted)' : dash.colors[i % dash.colors.length];
  };
  H.num = function (v) { if (v == null || v === '') return null; var n = Number(v); return isFinite(n) ? n : null; };
  H.primero = function (objs, campos) {
    for (var i = 0; i < objs.length; i++) {
      var o = objs[i];
      if (!o) continue;
      for (var j = 0; j < campos.length; j++) { var n = H.num(o[campos[j]]); if (n != null && n > 0) return n; }
    }
    return null;
  };
  H.texto = function (objs, campos) {
    for (var i = 0; i < objs.length; i++) {
      var o = objs[i];
      if (!o) continue;
      for (var j = 0; j < campos.length; j++) { var v = o[campos[j]]; if (v != null && String(v).trim()) return String(v); }
    }
    return null;
  };
  /* Resultado de sp_resultados → [resultado del Histórico, texto, tipo de precio] */
  H.OFICIAL = { con_pujas: ['adjudicada', 'Con pujas', 'puja_maxima'], adjudicada: ['adjudicada', 'Adjudicada', 'adjudicacion'],
    desierta: ['desierta', 'Desierta', null], cancelada: ['suspendida', 'Cancelada', null], suspendida: ['suspendida', 'Suspendida', null] };
  /* Resultado escrito (columna resultado): desierta, suspendida/cancelada o adjudicada */
  H.deTexto = function (t) {
    var s = SP.norm(t);
    if (!s) return null;
    if (s.indexOf('desiert') >= 0 || s.indexOf('sin postor') >= 0) return 'desierta';
    if (/suspend|cancel|anulad|retirad|paraliz|sin efecto/.test(s)) return 'suspendida';
    if (/adjudic|remat|vendid|con puja|conclu/.test(s)) return 'adjudicada';
    return null;
  };
  /* Aproximación con el texto de pujas de la ficha en la última consulta */
  H.dePujas = function (t) {
    var s = SP.norm(t);
    if (!s) return null;
    if (s.indexOf('no ha recibido') >= 0 || s === 'sin puja') return 'desierta';
    if (s.indexOf('ha recibido alguna puja') >= 0 || s.indexOf('con puja') === 0) return 'adjudicada';
    return null;
  };
  var fP = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' });
  H.dia = function (v) {
    if (!v) return null;
    var d = new Date(v);
    if (isNaN(d)) return null;
    var o = {};
    fP.formatToParts(d).forEach(function (x) { o[x.type] = x.value; });
    return o.year + '-' + o.month + '-' + o.day;
  };
  H.TIPO_OTROS = 'Vehículos y otros bienes';
  H.POR = { tipo: 'tipo de inmueble', grupo: 'administración', prov: 'provincia', mun: 'municipio', distrito: 'distrito', barrio: 'barrio' };
  H.por = function (p) { return H.POR[(p || {}).sp_h_por] ? p.sp_h_por : 'tipo'; };
  H.claveGrupo = function (r, por) {
    if (por === 'barrio') return r.barrio ? r.barrio + ' (' + r.ciudad + ')' : r.con_barrios ? r.municipio + ', sin barrio' : r.municipio;
    if (por === 'distrito') return r.distrito ? r.distrito + ' (' + r.ciudad + ')' : r.con_barrios ? r.municipio + ', sin distrito' : r.municipio;
    return por === 'grupo' ? r.grupo : por === 'prov' ? r.provincia : por === 'mun' ? r.municipio : r.tipo;
  };
  /* Subastas que has archivado en el Histórico (sp_archivo: data/users/<id>/sema/archivo/<SUB>): no cuentan en sus cifras,
     gráficos, mapa ni tabla. Con «Mostrar: Archivadas» (sp_h_arch = archivadas) salen solo ellas, para recuperarlas. */
  H.archivadas = function (archivo) {
    return new Set((Array.isArray(archivo) ? archivo : []).map(function (a) { return String((a && (a.sub || a.id)) || ''); }).filter(Boolean));
  };
  H.verArchivadas = function (p) { return (p || {}).sp_h_arch === 'archivadas'; };
  H.soloVista = function (rows, archivo, p) {
    var arch = H.archivadas(archivo), solo = H.verArchivadas(p);
    return rows.filter(function (r) { return arch.has(r.sub) === solo; });
  };
  H.cuantil = function (s, q) {
    if (!s.length) return null;
    var i = (s.length - 1) * q, a = Math.floor(i), b = Math.ceil(i);
    return s[a] + (s[b] - s[a]) * (i - a);
  };

  /* Barrios y distritos de Madrid, Barcelona y Sevilla (dataset barrios, de OpenStreetMap): un índice por archivo, con la
     caja de cada contorno para descartar rápido, y el barrio y el distrito en los que cae un punto */
  var indices = new WeakMap();
  function cajaDe(g) {
    var b = [Infinity, Infinity, -Infinity, -Infinity];
    (function ver(c) {
      if (typeof c[0] === 'number') { if (c[0] < b[0]) b[0] = c[0]; if (c[0] > b[2]) b[2] = c[0]; if (c[1] < b[1]) b[1] = c[1]; if (c[1] > b[3]) b[3] = c[1]; }
      else for (var i = 0; i < c.length; i++) ver(c[i]);
    })(g.coordinates);
    return b;
  }
  /* En OpenStreetMap los distritos de Sevilla se llaman «Distrito Cerro-Amate»: el nombre va sin esa palabra */
  function sinDistrito(s) { return String(s || '').replace(/^distrito\s+/i, ''); }
  H.indiceBarrios = function (fc) {
    if (!fc || typeof fc !== 'object' || !Array.isArray(fc.features)) return null;
    var ix = indices.get(fc);
    if (ix) return ix;
    ix = { barrios: [], distritos: [], porId: new Map(), ciudades: new Map() };
    var dm = new Map();
    fc.features.forEach(function (f) {
      var pr = f && f.properties, g = f && f.geometry;
      if (!pr || !pr.id || !g || !Array.isArray(g.coordinates)) return;
      var x = { id: String(pr.id), nivel: pr.nivel, nombre: pr.nivel === 'distrito' ? sinDistrito(pr.nombre) : String(pr.nombre || ''), distrito: pr.distrito ? sinDistrito(pr.distrito) : null,
        municipio_ine: String(pr.municipio_ine || ''), ciudad: String(pr.municipio || ''), f: f, caja: cajaDe(g) };
      ix.porId.set(x.id, x);
      ix.ciudades.set(x.municipio_ine, x.ciudad);
      if (x.nivel === 'distrito') { ix.distritos.push(x); dm.set(x.municipio_ine + '|' + x.nombre, x); }
      else if (x.nivel === 'barrio') ix.barrios.push(x);
    });
    ix.barrios.forEach(function (x) { var d = dm.get(x.municipio_ine + '|' + x.distrito); x.distrito_id = d ? d.id : null; });
    indices.set(fc, ix);
    return ix;
  };
  function dentroDe(lista, lon, lat) {
    for (var i = 0; i < lista.length; i++) {
      var x = lista[i], b = x.caja;
      if (lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3] && d3.geoContains(x.f, [lon, lat])) return x;
    }
    return null;
  }
  /* Punto de un lote en el mapa: el de su bien (parcela de su referencia catastral, su dirección o su calle) o, si no se
     pudo situar, ninguno (precision = municipio: el mapa lo pone en el centro de su municipio, sin barrio) */
  H.SITIO = { parcela: 1, direccion: 1, calle: 1 };
  H.conSitio = function (o, lat, lon, precision, ine, ix) {
    lat = H.num(lat); lon = H.num(lon);
    var pr = precision ? String(precision) : 'direccion', ok = lat != null && lon != null && pr !== 'municipio';
    o.lat = ok ? lat : null; o.lon = ok ? lon : null; o.precision = ok ? (H.SITIO[pr] ? pr : 'direccion') : 'municipio';
    o.municipio_ine = ine ? String(ine) : null;
    var b = ok && ix ? dentroDe(ix.barrios, lon, lat) : null;
    var dt = b ? ix.porId.get(b.distrito_id) || null : (ok && ix ? dentroDe(ix.distritos, lon, lat) : null);
    o.barrio_id = b ? b.id : null; o.barrio = b ? b.nombre : null;
    o.distrito_id = dt ? dt.id : null; o.distrito = dt ? dt.nombre : (b ? b.distrito : null);
    o.ciudad = b ? b.ciudad : dt ? dt.ciudad : null;
    o.con_barrios = (b || dt || (ix && o.municipio_ine && ix.ciudades.has(o.municipio_ine))) ? 1 : 0;
    return o;
  };
  /* ¿Está el lote en el barrio o el distrito elegido (sp_h_barrio)? */
  H.enBarrio = function (o, v) { return !v || o.barrio_id === v || o.distrito_id === v; };

  /* Un registro por lote de cada subasta terminada (ya no se celebra o pasó su fecha de conclusión), con su punto en el
     mapa y su barrio, y con los filtros de provincia, administración, tipo de bien (salvo opc.sinTipo) y barrio o distrito
     (salvo opc.sinBarrio) de la pestaña. opc.barrios: el dataset barrios (sin él, ningún lote tiene barrio).
     opc.resultados: el dataset sp_resultados. */
  H.lotes = function (subastas, lotes, bienes, capturas, cierres, p, opc) {
    opc = opc === true ? { sinTipo: true } : opc || {};
    var sinTipo = !!opc.sinTipo, ix = H.indiceBarrios(opc.barrios), fb = opc.sinBarrio ? '' : String(p.sp_h_barrio || '');
    var ahora = Date.now(), bm = SP.porSubasta(bienes || []), lm = new Map(), cm = new Map();
    var momento = new Map((capturas || []).map(function (c) { return [c.captura, c.fecha_captura]; }));
    (lotes || []).forEach(function (l) { if (!lm.has(l.sub)) lm.set(l.sub, []); lm.get(l.sub).push(l); });
    (cierres || []).forEach(function (c) { if (!c || !c.sub) return; if (!cm.has(c.sub)) cm.set(c.sub, []); cm.get(c.sub).push(c); });
    var rm = new Map(), conRes = new Set();
    (opc.resultados || []).forEach(function (x) { if (x && H.OFICIAL[x.resultado]) { rm.set(x.id, x); conRes.add(x.sub); } });
    /* La app solo cede una subasta si sp_resultados tiene todos los lotes que ella consultó */
    cm.forEach(function (cs, sub) {
      if (cs.every(function (c) { return rm.has(sub + '_' + (c.lote || 0)); })) cm.delete(sub);
    });
    var enPanel = new Set((subastas || []).map(function (r) { return r.sub; }));
    var out = [];
    (subastas || []).forEach(function (r) {
      if (cm.has(r.sub)) return;  /* su resultado sale de la app de cierres (más abajo) */
      var fc = r.fecha_conclusion ? new Date(r.fecha_conclusion).getTime() : NaN;
      var activa = Number(r.activa) === 1;
      var abierta = activa && !(fc <= ahora);
      if (abierta && !conRes.has(r.sub)) return;
      if (p.sp_h_grupo && r.grupo !== p.sp_h_grupo) return;
      var retirada = !activa && fc > ahora;
      var ls = lm.get(r.sub) || [];
      if (!ls.length) ls = [{ sub: r.sub, lote: '' }];
      var unico = ls.length <= 1, todos = bm.get(r.sub) || [];
      var vistas = String(r.vista_en || '').split(',').map(function (v) { return momento.get(v.trim()); }).filter(Boolean)
        .sort(function (a, b) { return new Date(a) - new Date(b); });
      ls.forEach(function (l) {
        var lk = String(l.lote == null ? '' : l.lote), R = rm.get(r.sub + '_' + (lk || '0')), of = R ? H.OFICIAL[R.resultado] : null;
        if (abierta && !R) return;
        var bs = todos.filter(function (b) { return String(b.lote == null ? '' : b.lote) === lk; });
        if (!bs.length) bs = todos;
        var enProv = !p.prov || (bs.length ? bs.some(function (b) { var pv = SP.provBien(b); return pv ? pv === p.prov : SP.contiene(r.provincias_busqueda, p.prov); })
          : SP.contiene(r.provincias_busqueda, p.prov));
        if (!enProv) return;
        var inm = bs.filter(function (b) { return b.clase === 'Inmueble'; });
        var subtipos = Array.from(new Set(inm.map(function (b) { return b.subtipo || 'Otros inmuebles'; })));
        var tipo = inm.length ? (subtipos.length === 1 ? subtipos[0] : 'Varios inmuebles') : H.TIPO_OTROS;
        if (!sinTipo) {
          var t = p.sp_h_tipo || '';
          if (t === '' && !inm.length) return;
          if (t === 'otros' && inm.length) return;
          if (t.indexOf('tipo:') === 0 && subtipos.indexOf(t.slice(5)) < 0) return;
        }
        var fuentes = unico ? [l, r] : [l];
        var valor = H.primero(fuentes, ['valor_subasta']), tasacion = H.primero(fuentes, ['tasacion']);
        var precio = H.primero(fuentes, ['precio_cierre', 'remate', 'puja_maxima', 'puja_importe']);
        var res = H.deTexto(H.texto(fuentes, ['resultado', 'estado_final'])), aprox = 0;
        if (R) { res = of[0]; precio = H.num(R.precio_cierre); }
        if (!res && precio) res = 'adjudicada';
        if (!res) {
          res = retirada ? 'suspendida' : (H.dePujas(l.puja) || (unico ? H.dePujas(r.pujas) : null) || 'sin_dato');
          aprox = res === 'sin_dato' ? 0 : 1;
        }
        var fecha = retirada ? (vistas[vistas.length - 1] || r.fecha_conclusion) : r.fecha_conclusion;
        if (R && res !== 'suspendida') fecha = R.fecha_conclusion || fecha;   /* la real, con las prórrogas */
        var b0 = bs[0] || {}, pv = SP.provBien(b0) || String(r.provincias_busqueda || '').split(',')[0].trim();
        var o = {
          clave: r.sub + (lk ? '_' + lk : ''), sub: r.sub, lote: lk || null, fecha_cierre: fecha || null, dia: H.dia(fecha),
          grupo: r.grupo || 'Sin administración', tipo: tipo, inmueble: inm.length ? 1 : 0, subtipos: subtipos.join(', '),
          municipio: b0.municipio || b0.localidad || 'Sin municipio', provincia: SP.nombreProv(pv) || (pv ? 'Provincia ' + pv : 'Sin provincia'),
          valor_subasta: valor, tasacion: tasacion, precio_cierre: precio,
          pct_valor: precio && valor ? Math.round(precio / valor * 100) : null,
          pct_tasacion: precio && tasacion ? Math.round(precio / tasacion * 100) : null,
          resultado: res, resultado_txt: R ? of[1] : H.RES_TXT[res] + (aprox ? ' (última consulta)' : ''), aproximado: aprox,
          precio_tipo: !precio ? null : R ? of[2] : 'panel', origen: R ? 'portal' : 'panel', en_panel: 1, url_ficha: SP.safeUrl(r.url_ficha)
        };
        /* Su punto: el del primer inmueble del lote que lo tiene (su ficha ya lo trae situado) */
        var bp = inm.find(function (b) { return H.num(b.lat) != null && H.num(b.lon) != null; }) || inm[0] || b0;
        H.conSitio(o, bp.lat, bp.lon, bp.ubicacion_precision, bp.municipio_ine || b0.municipio_ine, ix);
        if (H.enBarrio(o, fb)) out.push(o);
      });
    });
    /* Subastas que ha consultado la app de cierres: un registro por fila de sp_cierres (cada lote, o la subasta entera si
       no tiene lotes o se subastó en conjunto), con los filtros de provincia, administración y tipo de bien */
    cm.forEach(function (cs, sub) {
      cs.forEach(function (c) {
        if (p.sp_h_grupo && c.grupo !== p.sp_h_grupo) return;
        if (p.prov && c.provincia !== p.prov) return;
        var subtipos = String(c.subtipos || '').split(', ').filter(Boolean), inm = subtipos.length > 0;
        if (!sinTipo) {
          var t = p.sp_h_tipo || '';
          if (t === '' && !inm) return;
          if (t === 'otros' && inm) return;
          if (t.indexOf('tipo:') === 0 && subtipos.indexOf(t.slice(5)) < 0) return;
        }
        var res = c.resultado === 'con_pujas' ? 'adjudicada' : c.resultado === 'desierta' ? 'desierta' : 'sin_dato';
        var valor = H.num(c.valor_subasta), tasacion = H.num(c.tasacion), precio = H.num(c.precio_cierre);
        if (!(precio > 0)) precio = null;
        var lk = c.lote != null && String(c.lote) !== '0' ? String(c.lote) : '';
        var o = {
          clave: sub + (lk ? '_' + lk : ''), sub: sub, lote: lk || null, fecha_cierre: c.fecha_conclusion || null, dia: H.dia(c.fecha_conclusion),
          grupo: c.grupo || 'Sin administración', tipo: inm ? (subtipos.length === 1 ? subtipos[0] : 'Varios inmuebles') : H.TIPO_OTROS,
          inmueble: inm ? 1 : 0, subtipos: subtipos.join(', '), municipio: c.municipio || 'Sin municipio',
          provincia: SP.nombreProv(c.provincia) || (c.provincia ? 'Provincia ' + c.provincia : 'Sin provincia'),
          valor_subasta: valor, tasacion: tasacion, precio_cierre: precio,
          pct_valor: precio && valor ? Math.round(precio / valor * 100) : null,
          pct_tasacion: precio && tasacion ? Math.round(precio / tasacion * 100) : null,
          resultado: res, resultado_txt: c.precio_tipo === 'adjudicacion' ? 'Adjudicada' : H.RES_TXT[res], aproximado: 0,
          precio_tipo: precio ? c.precio_tipo || null : null, origen: 'app', en_panel: enPanel.has(sub) ? 1 : 0,
          estado_portal: c.estado_portal || null, url_ficha: SP.safeUrl(c.url_ficha)
        };
        /* Su punto: el que buscó panel.py con Catastro y CartoCiudad para su inmueble (columnas lat, lon y ubicacion_precision) */
        H.conSitio(o, c.lat, c.lon, c.ubicacion_precision, c.municipio_ine, ix);
        if (H.enBarrio(o, fb)) out.push(o);
      });
    });
    return out.sort(function (a, b) { return (new Date(b.fecha_cierre) - new Date(a.fecha_cierre)) || a.clave.localeCompare(b.clave); });
  };

  var MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var DIAS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
  var DIAS_L = ['Los lunes', 'Los martes', 'Los miércoles', 'Los jueves', 'Los viernes', 'Los sábados', 'Los domingos'];
  function utcDia(s) { var a = s.split('-').map(Number); return new Date(Date.UTC(a[0], a[1] - 1, a[2] || 1, 12)); }
  function lunes(s) { var d = utcDia(s); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); }
  /* Lotes terminados por mes, semana o día de la semana de su conclusión, por resultado (meses y semanas seguidos) */
  H.periodos = function (hist, eje) {
    var m = new Map(), vacio = function () { return { adjudicada: 0, desierta: 0, suspendida: 0, sin_dato: 0 }; };
    var clave = function (dia) { return eje === 'dia' ? String((utcDia(dia).getUTCDay() + 6) % 7) : eje === 'semana' ? lunes(dia) : dia.slice(0, 7); };
    hist.forEach(function (r) { if (!r.dia) return; var k = clave(r.dia); if (!m.has(k)) m.set(k, vacio()); m.get(k)[r.resultado] += 1; });
    var claves = [];
    if (eje === 'dia') claves = ['0', '1', '2', '3', '4', '5', '6'];
    else {
      var ks = Array.from(m.keys()).sort();
      if (!ks.length) return [];
      var cur = ks[0], fin = ks[ks.length - 1];
      while (cur <= fin && claves.length < 160) {
        claves.push(cur);
        if (eje === 'mes') { var a = cur.split('-').map(Number); cur = a[1] === 12 ? (a[0] + 1) + '-01' : a[0] + '-' + String(a[1] + 1).padStart(2, '0'); }
        else { var dd = utcDia(cur); dd.setUTCDate(dd.getUTCDate() + 7); cur = dd.toISOString().slice(0, 10); }
      }
    }
    return claves.map(function (k) {
      var c = m.get(k) || vacio(), cel = c.adjudicada + c.desierta, etiqueta, detalle;
      if (eje === 'dia') { etiqueta = DIAS[+k]; detalle = DIAS_L[+k]; }
      else if (eje === 'mes') { var a = k.split('-'); etiqueta = MESES[+a[1] - 1] + ' ' + a[0].slice(2); detalle = MESES_L[+a[1] - 1] + ' de ' + a[0]; }
      else {
        var d0 = utcDia(k), d6 = new Date(d0.getTime() + 6 * 864e5);
        etiqueta = d0.getUTCDate() + ' ' + MESES[d0.getUTCMonth()];
        detalle = 'Semana del ' + d0.getUTCDate() + ' de ' + MESES_L[d0.getUTCMonth()] + ' al ' + d6.getUTCDate() + ' de ' + MESES_L[d6.getUTCMonth()] + ' de ' + d6.getUTCFullYear();
      }
      return { periodo: k, etiqueta: etiqueta, detalle: detalle, adjudicada: c.adjudicada, desierta: c.desierta, suspendida: c.suspendida,
        sin_dato: c.sin_dato, total: c.adjudicada + c.desierta + c.suspendida + c.sin_dato, pct_desiertos: cel ? Math.round(c.desierta / cel * 100) : null };
    });
  };
})(window.SPH);

dash.calc('sp_hist', {
  title: 'Lotes de las subastas terminadas',
  description: 'Un registro por lote de cada subasta que ya no se celebra o cuya fecha de conclusión ha pasado, con la provincia, la administración y el tipo de bien elegidos en el Histórico. Si la app «Fichas y cierres de subastas» ha consultado la subasta (sp_cierres, origen = app), resultado, precio_cierre (el importe de adjudicación o, si el Portal no lo publica, la puja máxima final: precio_tipo), importes, tipo y municipio salen de ella, también para las subastas que el panel no tiene (en_panel = 0). Los lotes del panel cuyo resultado está en las tablas de Supabase (sp_resultados, origen = portal) lo toman de ellas. En las demás (origen = panel), resultado y precio_cierre salen de las columnas resultado y precio_cierre (o remate, puja_maxima, puja_importe) del lote o de su subasta; sin ellas, el resultado se aproxima con el texto de pujas de la ficha en la última consulta (aproximado = 1), y una subasta que dejó de salir antes de su fecha de conclusión cuenta como suspendida o retirada. pct_valor y pct_tasacion son el precio de cierre en % del valor de subasta y de la tasación del lote. lat y lon son su punto en el mapa: el de su inmueble, en la parcela de su referencia catastral (precision = parcela), en su dirección (direccion) o en su calle (calle), buscado con Catastro y CartoCiudad; sin él, precision = municipio. barrio y distrito son los de Madrid, Barcelona o Sevilla en los que cae ese punto (barrios de OpenStreetMap); con un barrio o distrito elegido en el Histórico (sp_h_barrio), solo salen sus lotes. Las subastas que has archivado (sp_archivo) no salen; con «Mostrar: Archivadas» (sp_h_arch) salen solo ellas.',
  inputs: ['sp_subastas', 'sp_lotes', 'sp_bienes', 'sp_capturas', 'sp_cierres', 'barrios', 'sp_archivo', 'sp_resultados'],
  fn: (subastas, lotes, bienes, capturas, cierres, barrios, archivo, resultados) => {
    const p = dash.params() || {};
    return SPH.soloVista(SPH.lotes(subastas, lotes, bienes, capturas, cierres, p, { barrios, resultados }), archivo, p);
  }
});

dash.calc('sp_hist_res', {
  title: 'Resumen del histórico',
  description: 'Lotes terminados con los filtros del Histórico: cuántos quedaron desiertos, tuvieron pujas o se suspendieron; % desiertos sobre los que se celebraron hasta el final (desiertos y con pujas); cuántos tienen precio de cierre y la mediana de ese precio en % del valor de subasta y de la tasación; de_app, cuántos salen de la app de cierres, de_portal, cuántos de la relectura diaria del Portal, y con_adjudicacion, cuántos tienen importe de adjudicación publicado.',
  inputs: ['sp_hist'],
  fn: (hist) => {
    const n = (k) => hist.filter((r) => r.resultado === k).length;
    const orden = (campo) => hist.map((r) => r[campo]).filter((v) => v != null).sort((a, b) => a - b);
    const pv = orden('pct_valor'), pt = orden('pct_tasacion');
    const desiertos = n('desierta'), adjudicados = n('adjudicada');
    return [{
      lotes: hist.length, desiertos, adjudicados, suspendidos: n('suspendida'), sin_dato: n('sin_dato'),
      pct_desiertos: desiertos + adjudicados ? Math.round(desiertos / (desiertos + adjudicados) * 100) : null,
      con_precio: hist.filter((r) => r.precio_cierre != null).length,
      mediana_pct_valor: pv.length ? Math.round(SPH.cuantil(pv, 0.5)) : null,
      mediana_pct_tasacion: pt.length ? Math.round(SPH.cuantil(pt, 0.5)) : null,
      aproximados: hist.filter((r) => r.aproximado === 1).length,
      de_app: hist.filter((r) => r.origen === 'app').length,
      de_portal: hist.filter((r) => r.origen === 'portal').length,
      con_adjudicacion: hist.filter((r) => r.precio_tipo === 'adjudicacion').length
    }];
  }
});

dash.calc('sp_hist_grupos', {
  title: 'Histórico por tipo, administración, provincia o municipio',
  description: 'Los lotes terminados agrupados como se elige en el Histórico: cuántos, % desiertos sobre los celebrados hasta el final, cuántos tienen precio de cierre, su mediana y la mitad central (percentiles 25 y 75) en % del valor de subasta o de la tasación, y el valor de subasta mediano.',
  inputs: ['sp_hist'],
  fn: (hist) => {
    const p = dash.params() || {}, por = SPH.por(p), campo = p.sp_h_base === 'tasacion' ? 'pct_tasacion' : 'pct_valor';
    const m = new Map();
    hist.forEach((r) => { const k = SPH.claveGrupo(r, por); if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
    return Array.from(m, ([nombre, rs]) => {
      const des = rs.filter((r) => r.resultado === 'desierta').length, adj = rs.filter((r) => r.resultado === 'adjudicada').length;
      const pc = rs.map((r) => r[campo]).filter((v) => v != null).sort((a, b) => a - b);
      const val = rs.map((r) => r.valor_subasta).filter((v) => v != null).sort((a, b) => a - b);
      const q = (s, x) => (s.length ? Math.round(SPH.cuantil(s, x)) : null);
      return { nombre, lotes: rs.length, desiertos: des, con_pujas: adj, pct_desiertos: des + adj ? Math.round(des / (des + adj) * 100) : null,
        con_precio: pc.length, mediana_pct: q(pc, 0.5), p25: q(pc, 0.25), p75: q(pc, 0.75), valor_mediano: q(val, 0.5) };
    }).sort((a, b) => b.lotes - a.lotes || a.nombre.localeCompare(b.nombre, 'es'));
  }
});

dash.calc('sp_hist_tiempo', {
  title: 'Lotes terminados en el tiempo',
  description: 'Lotes terminados con los filtros del Histórico por mes, semana o día de la semana de su conclusión (hora de Madrid), por resultado, y % desiertos sobre los que se celebraron hasta el final.',
  inputs: ['sp_hist'],
  fn: (hist) => { const e = (dash.params() || {}).sp_h_eje; return SPH.periodos(hist, e === 'semana' || e === 'dia' ? e : 'mes'); }
});

dash.calc('sp_hist_tipos', {
  title: 'Lotes terminados por tipo de bien',
  description: 'Lotes terminados con la provincia, la administración y el barrio o distrito elegidos que tienen algún bien de cada tipo, para el selector de tipo del Histórico.',
  inputs: ['sp_subastas', 'sp_lotes', 'sp_bienes', 'sp_capturas', 'sp_cierres', 'barrios', 'sp_archivo', 'sp_resultados'],
  fn: (subastas, lotes, bienes, capturas, cierres, barrios, archivo, resultados) => {
    const p = dash.params() || {};
    const rows = SPH.soloVista(SPH.lotes(subastas, lotes, bienes, capturas, cierres, p, { sinTipo: true, barrios, resultados }), archivo, p), cuenta = new Map();
    let inm = 0;
    rows.forEach((r) => { if (!r.inmueble) return; inm += 1; r.subtipos.split(', ').filter(Boolean).forEach((t) => cuenta.set(t, (cuenta.get(t) || 0) + 1)); });
    const tipos = Array.from(cuenta, ([tipo, n]) => ({ valor: 'tipo:' + tipo, tipo, lotes: n })).sort((a, b) => b.lotes - a.lotes || a.tipo.localeCompare(b.tipo, 'es'));
    return [{ valor: '', tipo: 'Todos los inmuebles', lotes: inm }, ...tipos,
      { valor: 'otros', tipo: 'Vehículos y otros bienes', lotes: rows.length - inm }, { valor: 'todos', tipo: 'Todo tipo de bienes', lotes: rows.length }];
  }
});

dash.calc('sp_hist_arch_n', {
  title: 'Subastas archivadas del Histórico',
  description: 'Cuántas subastas has archivado en el Histórico (de todas las provincias): no cuentan en sus cifras, gráficos, mapa ni tabla. Solo tú las ves.',
  inputs: ['sp_archivo'],
  fn: (archivo) => SPH.archivadas(archivo).size
});

(function (H) {
  function pct(v) { return v == null ? '—' : SP.int.format(v) + ' %'; }
  function fmt(v, f) {
    if (v == null || v === '') return '—';
    if (f === 'pct') return pct(v);
    if (f === 'eur') return SP.eur0.format(Number(v));
    return SP.int.format(Number(v));
  }
  function abrir(sub) {
    SP.inmElegido = null;
    dash.setParams({ sp_vista: null, sp_inm: null, sp_sel: sub });
    requestAnimationFrame(function () { requestAnimationFrame(function () { var f = document.getElementById('ficha'); if (f) f.scrollIntoView({ block: 'start' }); }); });
  }
  /* Una subasta que el panel no tiene (solo la ha consultado la app de cierres) se abre en el Portal */
  function verFicha(r) {
    if (r.en_panel !== 0) { abrir(r.sub); return; }
    var u = SP.safeUrl(r.url_ficha);
    if (u) window.open(u, '_blank', 'noopener');
  }
  H.verFicha = verFicha;
  function aviso(box, texto, error) {
    var p = document.createElement('p'); p.className = error ? 'sv-err' : 'sv-empty'; p.textContent = texto; box.appendChild(p);
  }
  function listo(d) { return d.status === 'ok' && Array.isArray(d.data); }

  /* Archivar o recuperar una subasta del Histórico (todos sus lotes), en tu espacio privado del panel */
  var archGuardando = new Set(), archError = new Set();
  async function archivar(sub, si) {
    if (archGuardando.has(sub) || !/^SUB-[A-Z0-9]{2,8}-[0-9]{4}-[A-Z0-9]+$/.test(sub)) return;
    archGuardando.add(sub); archError.delete(sub); dash.draw('sp-h-tabla');
    try {
      var du = await Promise.all([claude.use('db'), claude.use('user')]), db = du[0], uid = du[1] ? await du[1].id() : null;
      if (!db || !uid) throw new Error('sin acceso');
      var ref = db.doc('data/users/' + uid + '/sema/archivo/' + sub);
      if (si) await ref.set({ sub: sub, fecha: new Date().toISOString() }); else await ref.delete();
    } catch (e) { archError.add(sub); }
    archGuardando.delete(sub);
    dash.draw('sp-h-tabla');
  }
  dash.draw('sp-h-arch-n', function (el) {
    var d = dash.data('sp_hist_arch_n');
    el.textContent = d.status === 'ok' && d.data != null ? SP.int.format(Number(d.data)) : '—';
  });

  document.querySelectorAll('[data-sp-hist]').forEach(function (b) {
    b.addEventListener('click', function () {
      var p = dash.params() || {}, o = { sp_vista: 'historico', sp_inm: null };
      if (SP.modoInm(p)) o.sp_sel = null;
      dash.setParams(o);
    });
  });

  /* Mostrar u ocultar la pestaña: va después de los demás onData del panel, así que manda sobre ellos */
  dash.onData(function () {
    var p = dash.params() || {}, hist = p.sp_vista === 'historico';
    document.querySelectorAll('[data-sp-hist]').forEach(function (b) { b.setAttribute('aria-pressed', String(hist)); });
    document.querySelectorAll('[data-sp-hist-sec]').forEach(function (e) { e.hidden = !hist; });
    if (!hist) return;
    document.querySelectorAll('#mapa, #listado, #resumen').forEach(function (e) { e.hidden = true; });
    document.querySelectorAll('[data-sp-vista]').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
    var d = dash.data('sp_hist_res'), r = listo(d) ? d.data[0] : null;
    var hay = !!(r && r.lotes > 0), verA = H.verArchivadas(p);
    var an = dash.data('sp_hist_arch_n'), nArch = an.status === 'ok' ? Number(an.data) || 0 : 0;
    var notaA = { fuera: !verA && nArch > 0, solo: verA && nArch > 0, vacia: verA && an.status === 'ok' && nArch === 0 };
    document.querySelectorAll('[data-sp-h-arch-nota]').forEach(function (e) { e.hidden = !notaA[e.getAttribute('data-sp-h-arch-nota')]; });
    var ver = { conteo: hay, precio: hay && r.con_precio > 0, sin_precio: hay && !r.con_precio, vacio: !!r && !hay && !verA };
    document.querySelectorAll('[data-sp-h-frase]').forEach(function (e) { e.hidden = !ver[e.getAttribute('data-sp-h-frase')]; });
    document.querySelectorAll('[data-sp-h-aprox]').forEach(function (e) { e.hidden = !(r && r.aproximados > 0); });
    var err = ['sp_subastas', 'sp_lotes', 'sp_bienes', 'sp_cierres'].some(function (id) { return dash.data(id).status === 'error'; });
    document.querySelectorAll('[data-sp-h-err]').forEach(function (e) { e.hidden = !err; });
    document.querySelectorAll('[data-sp-h-app]').forEach(function (e) { e.hidden = !(r && r.de_app > 0); });
    document.querySelectorAll('[data-sp-h-portal]').forEach(function (e) { e.hidden = !(r && r.de_portal > 0); });
    var rs = dash.data('sp_resultados');
    document.querySelectorAll('[data-sp-h-res-err]').forEach(function (e) { e.hidden = !(rs.meta && rs.meta.fallo); });
  });

  dash.draw('sp-h-kpi', function (el) {
    var d = dash.data('sp_hist_res');
    if (d.status !== 'loading') el.classList.remove('dash-skeleton');
    var r = listo(d) ? d.data[0] : null;
    el.textContent = r ? fmt(r[el.getAttribute('data-field')], el.getAttribute('data-fmt')) : '—';
  });
  dash.draw('sp-h-color', function (el) { el.style.background = H.color(el.getAttribute('data-k')); });
  dash.draw('sp-h-por-txt', function (el) { el.textContent = H.POR[H.por(dash.params())]; });
  dash.draw('sp-h-base-txt', function (el) { el.textContent = (dash.params() || {}).sp_h_base === 'tasacion' ? 'de la tasación' : 'del valor de subasta'; });

  dash.draw('sp-h-sel-tipo', function (sel) {
    var d = dash.data('sp_hist_tipos'), filas = listo(d) ? d.data : [], p = dash.params() || {};
    sel.replaceChildren();
    var gi = document.createElement('optgroup'); gi.label = 'Inmuebles';
    var go = document.createElement('optgroup'); go.label = 'Otros';
    filas.forEach(function (r) {
      var o = new Option(r.tipo + ' (' + r.lotes + ')', r.valor);
      if (r.valor === '') sel.appendChild(o); else if (r.valor.indexOf('tipo:') === 0) gi.appendChild(o); else go.appendChild(o);
    });
    if (!filas.length) sel.appendChild(new Option('Todos los inmuebles', ''));
    if (gi.children.length) sel.appendChild(gi);
    if (go.children.length) sel.appendChild(go);
    if (p.sp_h_tipo && !filas.some(function (r) { return r.valor === p.sp_h_tipo; })) sel.appendChild(new Option(p.sp_h_tipo.replace(/^tipo:/, '') + ' (0)', p.sp_h_tipo));
    sel.value = p.sp_h_tipo || '';
    sel.onchange = function () { dash.setParams({ sp_h_tipo: sel.value || null }); };
  });

  /* A qué precio se cierran: un punto por lote con precio, en % del valor de subasta o de la tasación, por grupo */
  dash.draw('sp-h-puntos', {
    mount: function (el) {
      var box = document.createElement('div'), tip = document.createElement('div');
      tip.className = 'sv-tip'; tip.hidden = true;
      el.appendChild(box); el.appendChild(tip);
      return { box: box, tip: tip };
    },
    update: function (el, m) {
      var d = dash.data('sp_hist'), g = dash.data('sp_hist_grupos'), p = dash.params() || {};
      m.tip.hidden = true;
      m.box.replaceChildren();
      if (d.status === 'error' || g.status === 'error') { aviso(m.box, 'No se han podido cargar los precios de cierre.', true); return; }
      if (!listo(d) || !listo(g)) return;
      var tas = p.sp_h_base === 'tasacion', campo = tas ? 'pct_tasacion' : 'pct_valor', por = H.por(p);
      var grupos = g.data.filter(function (x) { return x.con_precio > 0; }).slice(0, 12);
      if (!grupos.length) {
        aviso(m.box, !d.data.length ? 'Todavía no hay lotes terminados con estos filtros.'
          : 'Todavía no hay precios de cierre ' + (tas ? 'con tasación ' : '') + 'de estos lotes: cada lote con pujas saldrá aquí como un punto en cuanto se lea en el Portal su puja máxima o su importe de adjudicación.');
        return;
      }
      var porG = new Map(grupos.map(function (x) { return [x.nombre, []]; }));
      d.data.forEach(function (r) { var k = H.claveGrupo(r, por); if (porG.has(k) && r[campo] != null) porG.get(k).push(r); });
      var vals = [];
      porG.forEach(function (a) { a.forEach(function (r) { vals.push(r[campo]); }); });
      var maxV = Math.min(400, Math.max(120, Math.ceil(d3.max(vals) / 25) * 25));
      var W = Math.max(260, el.clientWidth || 600), izq = 8, der = 16, arriba = 24, fila = 52, abajo = 24;
      var alto = arriba + grupos.length * fila + abajo;
      var x = d3.scaleLinear().domain([0, maxV]).range([izq, W - der]);
      var svg = d3.select(m.box).append('svg').attr('viewBox', '0 0 ' + W + ' ' + alto).attr('role', 'img')
        .attr('aria-label', 'Precio de cierre de cada lote con pujas en % ' + (tas ? 'de su tasación' : 'de su valor de subasta') + ', por ' + H.POR[por]
          + ': ' + grupos.map(function (x) { return x.nombre + ', mediana ' + x.mediana_pct + ' %'; }).join('; '));
      var ticks = x.ticks(Math.max(2, Math.min(8, Math.floor((W - izq - der) / 70))));
      svg.append('g').attr('class', 'sv-h-grid').selectAll('line').data(ticks).join('line')
        .attr('x1', x).attr('x2', x).attr('y1', arriba - 4).attr('y2', alto - abajo);
      svg.append('g').selectAll('text').data(ticks).join('text').attr('class', 'sv-h-tick')
        .attr('x', x).attr('y', alto - 6)
        .attr('text-anchor', function (t, i) { return i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : 'middle'; })
        .text(function (t) { return t + ' %'; });
      var x100 = x(100);
      svg.append('line').attr('class', 'sv-h-ref').attr('x1', x100).attr('x2', x100).attr('y1', 14).attr('y2', alto - abajo);
      svg.append('text').attr('class', 'sv-h-tick').attr('x', x100 + (x100 > W * 0.7 ? -4 : 4)).attr('y', 10)
        .attr('text-anchor', x100 > W * 0.7 ? 'end' : 'start').text('100 % = ' + (tas ? 'tasación' : 'valor de subasta'));
      grupos.forEach(function (gr, i) {
        var y0 = arriba + i * fila, yc = y0 + 33, gg = svg.append('g');
        var t = gg.append('text').attr('class', 'sv-h-lbl').attr('x', izq).attr('y', y0 + 13);
        t.append('tspan').text(gr.nombre);
        var extra = t.append('tspan').attr('class', 'm').text('  ·  mediana ' + gr.mediana_pct + ' % · ' + gr.con_precio + (gr.con_precio === 1 ? ' lote' : ' lotes'));
        var tn = t.node();
        if (tn.getComputedTextLength && tn.getComputedTextLength() > W - izq - der) extra.text('  ·  ' + gr.mediana_pct + ' %');
        gg.append('line').attr('class', 'sv-h-pista-svg').attr('x1', x(0)).attr('x2', x(maxV)).attr('y1', yc).attr('y2', yc);
        if (gr.p25 != null && gr.con_precio > 1) {
          gg.append('rect').attr('class', 'sv-h-iqr').attr('x', x(Math.min(maxV, gr.p25))).attr('y', yc - 10).attr('height', 20).attr('rx', 3)
            .attr('width', Math.max(2, x(Math.min(maxV, gr.p75)) - x(Math.min(maxV, gr.p25))));
        }
        gg.selectAll('circle').data(porG.get(gr.nombre)).join('circle').attr('class', 'sv-h-dot').attr('r', 4.5)
          .attr('cx', function (r) { return x(Math.min(maxV, r[campo])); })
          .attr('cy', function (r, j) { return yc + ((j * 7) % 5 - 2) * 2.6; })
          .style('fill', dash.colors[0]).style('fill-opacity', 0.8)
          .on('mousemove', function (e, r) {
            SP.tip(m.tip, el, e, r.sub + (r.lote ? ' · lote ' + r.lote : ''), [
              (r.subtipos || r.tipo) + ' · ' + r.municipio + (r.barrio ? ' · ' + r.barrio : ''),
              (r.precio_tipo === 'puja_maxima' ? 'Puja máxima final ' : r.precio_tipo === 'adjudicacion' ? 'Adjudicada por ' : 'Cierre ')
                + SP.eur0.format(r.precio_cierre) + ' · ' + r[campo] + ' % ' + (tas ? 'de la tasación' : 'del valor de subasta'),
              'Valor de subasta ' + (r.valor_subasta != null ? SP.eur0.format(r.valor_subasta) : '—') + (r.tasacion != null ? ' · tasación ' + SP.eur0.format(r.tasacion) : ''),
              'Concluyó el ' + SP.fecha(r.fecha_cierre, false) + (r.en_panel === 0 ? ' · pulsa para abrir su ficha en el Portal' : ' · pulsa para ver su ficha')]);
          })
          .on('mouseleave', function () { m.tip.hidden = true; })
          .on('click', function (e, r) { verFicha(r); });
        if (gr.mediana_pct != null) {
          var xm = x(Math.min(maxV, gr.mediana_pct));
          gg.append('line').attr('class', 'sv-h-med').attr('x1', xm).attr('x2', xm).attr('y1', yc - 12).attr('y2', yc + 12);
        }
      });
    }
  });

  /* Cuándo quedan desiertas: barras apiladas por resultado, por mes, semana o día de la semana */
  dash.draw('sp-h-tiempo', {
    mount: function (el) {
      var box = document.createElement('div'), tip = document.createElement('div');
      tip.className = 'sv-tip'; tip.hidden = true;
      el.appendChild(box); el.appendChild(tip);
      return { box: box, tip: tip };
    },
    update: function (el, m) {
      var d = dash.data('sp_hist_tiempo');
      m.tip.hidden = true;
      m.box.replaceChildren();
      if (d.status === 'error') { aviso(m.box, 'No se han podido cargar las subastas terminadas.', true); return; }
      if (!listo(d)) return;
      var rows = d.data;
      if (!rows.some(function (r) { return r.total > 0; })) { aviso(m.box, 'Todavía no hay lotes terminados con estos filtros.'); return; }
      var W = Math.max(260, el.clientWidth || 600), alto = 240, izq = 30, der = 6, arriba = 20, abajo = 24;
      var x = d3.scaleBand().domain(rows.map(function (r) { return r.periodo; })).range([izq, W - der]).padding(0.22);
      var y = d3.scaleLinear().domain([0, d3.max(rows, function (r) { return r.total; }) || 1]).nice(4).range([alto - abajo, arriba]);
      var svg = d3.select(m.box).append('svg').attr('viewBox', '0 0 ' + W + ' ' + alto).attr('role', 'img')
        .attr('aria-label', 'Lotes terminados por periodo y resultado: ' + rows.filter(function (r) { return r.total; }).map(function (r) {
          return r.detalle + ', ' + r.total + ' lotes, ' + r.desierta + ' desiertos';
        }).join('; '));
      var yt = y.ticks(4).filter(function (t) { return Number.isInteger(t); });
      svg.append('g').attr('class', 'sv-h-grid').selectAll('line').data(yt).join('line')
        .attr('x1', izq).attr('x2', W - der).attr('y1', y).attr('y2', y);
      svg.append('g').selectAll('text').data(yt).join('text').attr('class', 'sv-h-tick')
        .attr('x', izq - 6).attr('y', function (t) { return y(t) + 4; }).attr('text-anchor', 'end').text(function (t) { return SP.int.format(t); });
      var bw = x.bandwidth();
      rows.forEach(function (r) {
        var base = 0, gx = x(r.periodo), g = svg.append('g');
        H.RES.forEach(function (k) {
          var n = r[k];
          if (!n) return;
          g.append('rect').attr('x', gx).attr('width', bw).attr('y', y(base + n)).attr('height', Math.max(0, y(base) - y(base + n))).style('fill', H.color(k));
          base += n;
        });
        if (r.pct_desiertos != null && bw >= 20) {
          g.append('text').attr('class', 'sv-h-pct').attr('x', gx + bw / 2).attr('y', y(r.total) - 5).text(r.pct_desiertos + ' %');
        }
        g.append('rect').attr('class', 'sv-h-zona').attr('x', gx - (x.step() - bw) / 2).attr('width', x.step()).attr('y', arriba).attr('height', alto - abajo - arriba)
          .on('mousemove', function (e) {
            SP.tip(m.tip, el, e, r.detalle, [
              SP.int.format(r.total) + (r.total === 1 ? ' lote terminado' : ' lotes terminados'),
              'Desiertos: ' + r.desierta + ' · con pujas: ' + r.adjudicada,
              'Suspendidos o retirados: ' + r.suspendida + (r.sin_dato ? ' · sin dato: ' + r.sin_dato : ''),
              r.pct_desiertos == null ? 'Ninguno se celebró hasta el final' : r.pct_desiertos + ' % desiertos de los que se celebraron hasta el final']);
          })
          .on('mouseleave', function () { m.tip.hidden = true; });
      });
      svg.append('line').attr('class', 'sv-h-base').attr('x1', izq).attr('x2', W - der).attr('y1', alto - abajo).attr('y2', alto - abajo);
      var paso = Math.max(1, Math.ceil(rows.length * 44 / (W - izq - der)));
      svg.append('g').selectAll('text').data(rows.filter(function (r, i) { return i % paso === 0; })).join('text').attr('class', 'sv-h-tick')
        .attr('x', function (r) { return x(r.periodo) + bw / 2; }).attr('y', alto - 6).attr('text-anchor', 'middle').text(function (r) { return r.etiqueta; });
    }
  });

  dash.draw('sp-h-grupos', function (tb) {
    var d = dash.data('sp_hist_grupos');
    tb.replaceChildren();
    if (!listo(d)) return;
    d.data.forEach(function (g) {
      var tr = document.createElement('tr');
      tr.setAttribute('data-key', g.nombre);
      var td = function (texto, clase) { var c = document.createElement('td'); if (clase) c.className = clase; c.textContent = texto; tr.appendChild(c); return c; };
      td(g.nombre);
      td(SP.int.format(g.lotes), 'num');
      var cd = document.createElement('td'), cel = document.createElement('span'), pista = document.createElement('span'), barra = document.createElement('span');
      cel.className = 'sv-h-celda'; pista.className = 'sv-h-pista';
      barra.style.width = (g.pct_desiertos || 0) + '%';
      pista.appendChild(barra); cel.appendChild(pista); cel.appendChild(document.createTextNode(pct(g.pct_desiertos)));
      cd.appendChild(cel); tr.appendChild(cd);
      td(SP.int.format(g.con_precio), 'num');
      td(pct(g.mediana_pct), 'num');
      td(g.p25 != null && g.con_precio > 1 ? g.p25 + '–' + g.p75 + ' %' : '—', 'num');
      td(g.valor_mediano != null ? SP.eur0.format(g.valor_mediano) : '—', 'num');
      tb.appendChild(tr);
    });
  });

  dash.draw('sp-h-tabla', function (tb) {
    var d = dash.data('sp_hist');
    tb.replaceChildren();
    if (!listo(d)) return;
    d.data.forEach(function (r) {
      var tr = document.createElement('tr');
      tr.setAttribute('data-key', r.clave);
      /* Una subasta que el panel no tiene se abre en el Portal desde su código; las demás, en su ficha al pulsar la fila */
      var fuera = r.en_panel === 0, portal = fuera ? SP.safeUrl(r.url_ficha) : null;
      if (!fuera) { tr.className = 'is-click'; tr.tabIndex = 0; tr.setAttribute('aria-label', 'Ver la ficha de ' + r.sub); }
      var td = function (texto, clase) { var c = document.createElement('td'); if (clase) c.className = clase; c.textContent = texto; tr.appendChild(c); return c; };
      td(SP.fecha(r.fecha_cierre, false), 'sv-nowrap');
      var cs = document.createElement('td'), s = document.createElement('span');
      s.className = 'sv-sub'; s.textContent = r.sub + (r.lote ? ' · ' + r.lote : '');
      if (portal) {
        var a = document.createElement('a');
        a.href = portal; a.target = '_blank'; a.rel = 'noopener';
        a.setAttribute('aria-label', 'Abrir en el Portal de Subastas la ficha de ' + r.sub);
        a.append(s, document.createTextNode(' ↗'));
        cs.appendChild(a);
      } else cs.appendChild(s);
      tr.appendChild(cs);
      td(r.tipo);
      td(r.municipio);
      td(r.barrio ? r.barrio : r.distrito ? 'Distrito ' + r.distrito : '—');
      td(r.grupo);
      td(r.valor_subasta != null ? SP.eur0.format(r.valor_subasta) : '—', 'num');
      td(r.tasacion != null ? SP.eur0.format(r.tasacion) : '—', 'num');
      var cr = document.createElement('td'), rs = document.createElement('span'), dot = document.createElement('span');
      rs.className = 'sv-h-res'; dot.className = 'sv-dot'; dot.style.background = H.color(r.resultado);
      rs.appendChild(dot); rs.appendChild(document.createTextNode(r.resultado_txt)); cr.appendChild(rs); tr.appendChild(cr);
      var cp = td(r.precio_cierre != null ? SP.eur0.format(r.precio_cierre) : '—', 'num');
      if (r.precio_tipo === 'puja_maxima') cp.title = 'Puja máxima final: el Portal no ha publicado el importe de adjudicación';
      else if (r.precio_tipo === 'adjudicacion') cp.title = 'Importe de adjudicación publicado en el Portal';
      td(pct(r.pct_valor), 'num');
      var ca = document.createElement('td'), ba = document.createElement('button'), enArch = H.verArchivadas(dash.params());
      ba.type = 'button'; ba.className = 'sv-btn';
      ba.textContent = archGuardando.has(r.sub) ? 'Guardando…' : archError.has(r.sub) ? 'No se guardó: reintentar' : enArch ? 'Recuperar' : 'Archivar';
      ba.disabled = archGuardando.has(r.sub);
      ba.setAttribute('aria-label', (enArch ? 'Devolver al análisis la subasta ' : 'Archivar la subasta ') + r.sub + ' (todos sus lotes)');
      ba.addEventListener('click', function (e) { e.stopPropagation(); archivar(r.sub, !enArch); });
      ba.addEventListener('keydown', function (e) { e.stopPropagation(); });
      ca.appendChild(ba); tr.appendChild(ca);
      if (!fuera) {
        tr.addEventListener('click', function () { abrir(r.sub); });
        tr.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(r.sub); } });
      }
      tb.appendChild(tr);
    });
  });
})(window.SPH);
