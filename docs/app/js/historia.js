/* Subastas terminadas, lote a lote, con las mismas reglas que la web anterior (docs/historico.js, SPH.lotes):
   - manda el resultado leído en el portal tras el cierre (tablas de Supabase, vista_lotes);
   - las que consultó la app de cierres (sp_cierres) salen de ella, salvo que el portal ya dé todos sus lotes;
   - si el portal ya no la lista y no hay ninguno de los dos, se aproxima con lo que decía la ficha la última vez;
   - si el portal aún la lista como abierta, no entra hasta que se lee cómo acabó (la web anterior la daba por desierta
     con una lectura de antes del cierre).
   Los barrios y distritos se ponen después (S.situarHist), cuando hacen falta, porque su mapa pesa medio mega. */
(function (S) {
  'use strict';
  const OFICIAL = { con_pujas: ['con', null], adjudicada: ['con', 'Adjudicada'], desierta: ['des', null], cancelada: ['sus', 'Cancelada'], suspendida: ['sus', 'Suspendida'] };
  const SITIO = { parcela: 1, direccion: 1, calle: 1 }, GRUPO = { 'Judicial': 'J', 'Agencia Tributaria': 'A' };
  const num = v => { if (v == null || v === '') return null; const n = Number(v); return isFinite(n) ? n : null; };
  const primero = (os, k) => { for (const o of os) { const n = o && num(o[k]); if (n != null && n > 0) return n; } return null; };
  const dePujas = t => { const s = S.norm(t).trim(); return !s ? null : s.includes('no ha recibido') || s === 'sin puja' ? 'des' : s.includes('ha recibido alguna puja') || s.startsWith('con puja') ? 'con' : null; };
  const NOMBRE_PROV = { '28': 'Madrid', '08': 'Barcelona', '41': 'Sevilla', '21': 'Huelva' }, PROV = { sevilla: '41', madrid: '28', barcelona: '08', huelva: '21' };
  S.provBien = b => b.municipio_ine ? String(b.municipio_ine).slice(0, 2) : PROV[S.norm(b.provincia).trim()] || null;
  const dia = v => { const d = v ? new Date(v) : null; return d && !isNaN(d) ? S.diaIso(d) : null; };
  const punto = (o, lat, lon, precision, ine) => { lat = num(lat); lon = num(lon); const pr = precision ? String(precision) : 'direccion', ok = lat != null && lon != null && pr !== 'municipio'; o.lat = ok ? +lat.toFixed(5) : null; o.lon = ok ? +lon.toFixed(5) : null; o.pr = ok ? (SITIO[pr] ? pr : 'direccion') : 'municipio'; o.ine = ine ? String(ine) : null; };
  const limpio = m => String(m || '').replace(/[. ]+$/, '');
  const agrupar = xs => { const m = new Map(); xs.forEach(x => { if (!x || !x.sub) return; const g = m.get(x.sub); if (g) g.push(x); else m.set(x.sub, [x]); }); return m; };

  /* d: { subastas, lotes, bienes, capturas, cierres, resultados } tal como vienen de la base */
  S.calcularHist = d => {
    const ahora = S.ahora(), bm = agrupar(d.bienes), lm = agrupar(d.lotes), cm = agrupar(d.cierres), momento = new Map(d.capturas.map(c => [c.captura, c.fecha_captura])), rm = new Map(), conRes = new Set(), out = [];
    d.resultados.forEach(x => { if (OFICIAL[x.resultado]) { rm.set(x.id, x); conRes.add(x.sub); } });
    /* La app de cierres solo cede una subasta si el portal ya da todos los lotes que ella consultó */
    cm.forEach((cs, sub) => { if (cs.every(c => rm.has(sub + '_' + (c.lote || 0)))) cm.delete(sub); });
    const enPanel = new Set(d.subastas.map(r => r.sub));
    d.subastas.forEach(r => {
      if (cm.has(r.sub)) return;
      const fc = r.fecha_conclusion ? Date.parse(r.fecha_conclusion) : NaN, activa = Number(r.activa) === 1;
      if (activa && !conRes.has(r.sub)) return;   // abierta, o ya ha llegado su hora y aún no se ha leído cómo acabó: no se adivina
      const retirada = !activa && fc > ahora, ls = lm.get(r.sub) || [{ sub: r.sub, lote: '' }], unico = ls.length <= 1, todos = bm.get(r.sub) || [];
      const vistas = String(r.vista_en || '').split(',').map(v => momento.get(v.trim())).filter(Boolean).sort((a, b) => new Date(a) - new Date(b));
      ls.forEach(l => {
        const lk = String(l.lote == null ? '' : l.lote), R = rm.get(r.sub + '_' + (lk || '0')), of = R ? OFICIAL[R.resultado] : null; if (activa && !R) return;
        let bs = todos.filter(b => String(b.lote == null ? '' : b.lote) === lk); if (!bs.length) bs = todos;
        const inm = bs.filter(b => b.clase === 'Inmueble'), subtipos = [...new Set(inm.map(b => b.subtipo || 'Otros inmuebles'))], fuentes = unico ? [l, r] : [l];
        const valor = primero(fuentes, 'valor_subasta'), tasacion = primero(fuentes, 'tasacion');
        let precio = primero(fuentes, 'puja_importe'), res = null, rt = null; if (R) { res = of[0]; rt = of[1]; precio = num(R.precio_cierre); }
        if (!res && precio) res = 'con';
        if (!res) { res = retirada ? 'sus' : dePujas(l.puja) || (unico ? dePujas(r.pujas) : null) || 'nc'; if (res !== 'nc') rt = { des: 'Desierta', con: 'Con pujas', sus: 'Suspendida o retirada' }[res] + ' (última consulta)'; else rt = 'Sin dato'; }
        let fecha = retirada ? vistas[vistas.length - 1] || r.fecha_conclusion : r.fecha_conclusion; if (R && res !== 'sus') fecha = R.fecha_conclusion || fecha;   // la real, con las prórrogas
        const b0 = bs[0] || {}, pv = S.provBien(b0) || String(r.provincias_busqueda || '').split(',')[0].trim();
        const o = { sub: r.sub, l: lk || null, fc: fecha || null, d: dia(fecha), g: GRUPO[r.grupo] || 'O', t: inm.length ? (subtipos.length === 1 ? subtipos[0] : 'Varios inmuebles') : 'Vehículos y otros bienes', ts: subtipos.length > 1 ? subtipos.join(', ') : null, i: inm.length ? 1 : 0, mun: limpio(b0.municipio || S.sitio(b0.localidad)) || 'Sin municipio', pv: NOMBRE_PROV[pv] || (pv ? 'Provincia ' + pv : 'Sin provincia'), v: valor, ta: tasacion, p: precio || null, r: res, rt, en: 1 };
        const bp = inm.find(b => num(b.lat) != null && num(b.lon) != null) || inm[0] || b0; punto(o, bp.lat, bp.lon, bp.ubicacion_precision, bp.municipio_ine || b0.municipio_ine); out.push(o);
      });
    });
    cm.forEach((cs, sub) => cs.forEach(c => {
      const subtipos = String(c.subtipos || '').split(', ').filter(Boolean), res = c.resultado === 'con_pujas' ? 'con' : c.resultado === 'desierta' ? 'des' : 'nc'; let precio = num(c.precio_cierre); if (!(precio > 0)) precio = null;
      const lk = c.lote != null && String(c.lote) !== '0' ? String(c.lote) : '', o = { sub, l: lk || null, fc: c.fecha_conclusion || null, d: dia(c.fecha_conclusion), g: GRUPO[c.grupo] || 'O', t: subtipos.length ? (subtipos.length === 1 ? subtipos[0] : 'Varios inmuebles') : 'Vehículos y otros bienes', ts: subtipos.length > 1 ? subtipos.join(', ') : null, i: subtipos.length ? 1 : 0, mun: limpio(c.municipio) || 'Sin municipio', pv: NOMBRE_PROV[c.provincia] || (c.provincia ? 'Provincia ' + c.provincia : 'Sin provincia'), v: num(c.valor_subasta), ta: num(c.tasacion), p: precio, r: res, rt: c.precio_tipo === 'adjudicacion' ? 'Adjudicada' : res === 'nc' ? 'Sin dato' : null, en: enPanel.has(sub) ? 1 : 0 };
      punto(o, c.lat, c.lon, c.ubicacion_precision, c.municipio_ine); out.push(o);
    }));
    out.forEach(o => { o.k = o.sub + (o.l ? '_' + o.l : ''); }); return out.sort((a, b) => (new Date(b.fc) - new Date(a.fc)) || (a.k < b.k ? -1 : 1));
  };

  /* Barrio y distrito en los que cae cada lote (Madrid, Barcelona y Sevilla, contornos de OpenStreetMap) */
  const caja = g => { const b = [Infinity, Infinity, -Infinity, -Infinity], ver = c => { if (typeof c[0] === 'number') { b[0] = Math.min(b[0], c[0]); b[2] = Math.max(b[2], c[0]); b[1] = Math.min(b[1], c[1]); b[3] = Math.max(b[3], c[1]); } else c.forEach(ver); }; ver(g.coordinates); return b; };
  let indice = null;
  S.situarHist = (fc, filas) => {
    if (!indice) {
      const sin = s => String(s || '').replace(/^distrito\s+/i, ''), xs = fc.features.filter(f => f.properties && f.properties.id && f.geometry && Array.isArray(f.geometry.coordinates)).map(f => ({ f, id: String(f.properties.id), nivel: f.properties.nivel, ine: String(f.properties.municipio_ine || ''), nombre: f.properties.nivel === 'distrito' ? sin(f.properties.nombre) : f.properties.nombre, distrito: sin(f.properties.distrito), caja: caja(f.geometry) }));
      const dm = new Map(xs.filter(x => x.nivel === 'distrito').map(x => [x.ine + '|' + x.nombre, x.id])); indice = { barrios: xs.filter(x => x.nivel === 'barrio'), distritos: xs.filter(x => x.nivel === 'distrito') }; indice.barrios.forEach(x => { x.di = dm.get(x.ine + '|' + x.distrito) || null; });
    }
    const en = (ys, lo, la) => ys.find(x => lo >= x.caja[0] && lo <= x.caja[2] && la >= x.caja[1] && la <= x.caja[3] && d3.geoContains(x.f, [lo, la]));
    filas.forEach(o => { if (o.situado) return; o.situado = 1; if (o.lat == null) return; const b = en(indice.barrios, o.lon, o.lat); if (b) { o.b = b.id; o.di = b.di; } else { const d = en(indice.distritos, o.lon, o.lat); if (d) o.di = d.id; } });
  };
})(window.S);
