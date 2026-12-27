// Prueba, sin red, qué subastas salen en cada lista de la web y cuáles cuentan como cerradas. Uso: node prueba_listas.js
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const AHORA = Date.parse('2026-06-15T10:00:00Z'), en = d => new Date(AHORA + d * 864e5).toISOString(), nada = () => {};
const c = { console, Intl, Date, setTimeout, clearTimeout, document: { addEventListener: nada, querySelector: () => null, querySelectorAll: () => [] }, localStorage: { getItem: () => null, setItem: nada }, matchMedia: () => ({ matches: false }) };
c.window = c; c.SEMA_ALMACEN = { titular: 'titular', ponerDoc: async () => {}, borrarDoc: async () => {} }; c.SEMA_EQUIPO = {}; vm.createContext(c);
['nucleo.js', 'direcciones.js', 'datos.js', 'piezas.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, '../../docs/app/js', f), 'utf8'), c));
const S = c.S; S.ahora = () => AHORA; S.editor = true;
const igual = (a, b, que) => { assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b, que); console.log('ok  ', que); };

/* n: nombre corto; fc: cierre o null; lotes: marca de cada lote ('rev', 'des' o null); act: si el portal aún la lista */
const nueva = (n, fc, lotes, o) => {
  o = o || {}; const sub = 'SUB-JA-2026-' + n, s = { sub, act: o.act == null ? 1 : o.act, fc, fcT: fc ? Date.parse(fc) : NaN, raw: { estado_portal: fc ? 'Celebrándose' : 'Próxima apertura' }, inm: [] };
  s.lotes = lotes.map((m, i) => { const l = { id: sub + '_' + (i + 1), s, l: String(i + 1), v: 1000 * (i + 1) }, b = { id: sub + '_' + (i + 1) + '_1', s, lt: l, raw: { bien: 1 }, t: 'Garaje', mun: 'Sevilla', pv: '41', lat: 37.4 + i / 100, lon: -6 }; l.b = [b]; if (!o.muebles) s.inm.push(b); S.lote.set(l.id, l); return l; });
  S.subs.push(s); S.sub.set(sub, s); s.lotes.forEach((l, i) => { if (lotes[i]) S.marcar(l.b, lotes[i], false); }); if (o.puja) S.mis.set(s.lotes[0].id, { id: s.lotes[0].id, estado: o.puja }); return s;
};
nueva('sinver', en(3), [null]); nueva('anunciada', null, [null]); nueva('revision', en(3), ['rev']); nueva('descartada', en(3), ['des']); nueva('acaba', en(-.1), [null]); nueva('retirada', en(3), [null], { act: 0 });
nueva('conpuja', en(3), [null], { puja: 'a_punto' }); nueva('archivada', en(3), [null], { puja: 'archivada' }); nueva('unlote', en(3), ['rev', null]); nueva('parte', en(3), ['des', null]); nueva('coche', en(3), [null], { muebles: 1 });
nueva('revsinabrir', null, ['rev']); nueva('revcerrada', en(-5), ['rev'], { act: 0 });
const nombres = ss => ss.map(s => s.sub.replace('SUB-JA-2026-', '')).sort();

igual(nombres(S.listas.subastas()), ['anunciada', 'archivada', 'parte', 'sinver'], 'Subastas: ni en revisión (tampoco un solo lote), ni con puja, ni descartadas, ni cerradas');
igual(nombres(S.listas.otros()), ['coche'], 'los vehículos van aparte');
igual(nombres(S.listas.revision().filter(S.viva)), ['revision', 'revsinabrir', 'unlote'], 'en revisión y sin cerrar: también la que aún no se ha abierto');
igual(nombres(S.listas.revision().filter(s => !S.viva(s))), ['revcerrada'], 'y solo está cerrada la que ha cerrado');
igual(S.recuento(S.listas.revision()), '2 subastas en plazo, 1 por abrir y 1 ya cerrada', 'el recuento lo dice con palabras');
igual([S.recuento([]), S.recuento(S.listas.revision().filter(S.enPlazo)), S.recuento([S.sub.get('SUB-JA-2026-anunciada')])], ['0 subastas en plazo', '2 subastas en plazo', '1 subasta por abrir'], 'también cuando solo hay de una clase');
igual([S.cierre(S.sub.get('SUB-JA-2026-anunciada')).c, !!S.cierre(S.sub.get('SUB-JA-2026-anunciada')).fin], ['Próxima apertura', false], 'una anunciada no pone que ha cerrado');
igual(S.aPuntos([S.sub.get('SUB-JA-2026-unlote')], S.inmRev).map(p => [p.lat, p.txt, p.cl]), [[37.4, '1 k', 'rev']], 'el punto del mapa es el del lote que se sigue, con su valor');
igual(S.aPuntos([S.sub.get('SUB-JA-2026-parte')]).map(p => [p.lat, p.txt, p.cl]), [[37.41, '2 k', 'sin']], 'y el de los lotes sin descartar');
