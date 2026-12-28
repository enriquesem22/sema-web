// Prueba, sin red, las cuentas de los Gastos: de qué lote es cada uno y cuánto ha pagado cada persona. Uso: node prueba_gastos.js
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const nada = () => {}, guardado = new Map(), doc = { addEventListener: nada, querySelector: () => null, querySelectorAll: () => [] };
const c = { console, Intl, Date, setTimeout, clearTimeout, document: doc, addEventListener: nada, location: { hash: '' }, crypto: { randomUUID: nada }, localStorage: { getItem: k => guardado.get(k) || null, setItem: (k, v) => guardado.set(k, v) }, matchMedia: () => ({ matches: false }) };
c.window = c; c.SEMA_ALMACEN = { titular: 'titular' }; c.SEMA_EQUIPO = {}; vm.createContext(c);
['nucleo.js', 'direcciones.js', 'datos.js', 'plan.js', 'ventanas.js', 'piezas.js', 'gastos.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, '../../docs/app/js', f), 'utf8'), c));
const S = c.S; S.yo = { id: 'ana' }; S.equipo = [{ user_id: 'ana', nombre: 'Ana' }, { user_id: 'bea', nombre: 'Bea' }];
const igual = (a, b, que) => { assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b, que); console.log('ok  ', que); };

let n = 0; const gasto = (concepto, importe, o) => ({ id: 'g' + (++n), sub: 'SUB-JA-2026-1', lote: null, bien: null, concepto, importe, fecha: '2026-06-01', pagado_por: 'ana', pagado_por_texto: null, autor: 'ana', creado: '2026-06-01T10:00:0' + n + 'Z', ...o });
guardado.set('sema-web-gastos', JSON.stringify([
  gasto('Certificación', 30.1), gasto('Nota simple', 9.02, { lote: '1', pagado_por: 'bea' }), gasto('Tasación', 0.2, { lote: '2', fecha: '2026-06-03' }),
  gasto('Mensajero', 5, { lote: '2', pagado_por: null, pagado_por_texto: 'la gestoria' }), gasto('Sello', 1, { lote: '2', pagado_por: null, pagado_por_texto: 'La gestoría' }), gasto('Otra subasta', 7, { sub: 'SUB-JA-2026-2' })]));

S.leerGastos().then(() => {
  const nombres = xs => xs.map(g => g.concepto), todos = S.gastosDe('SUB-JA-2026-1');
  igual(nombres(todos), ['Tasación', 'Sello', 'Mensajero', 'Nota simple', 'Certificación'], 'los de una subasta, del más reciente al más antiguo');
  igual([nombres(S.gastosDe('SUB-JA-2026-1', '1')), nombres(S.gastosDe('SUB-JA-2026-1', '2'))], [['Nota simple', 'Certificación'], ['Tasación', 'Sello', 'Mensajero', 'Certificación']], 'cada lote, los suyos y los de toda la subasta');
  igual(S.sumaGastos(todos), 45.32, 'la suma va al céntimo');
  igual(S.porPagador(todos), [{ quien: 'Ana', n: 2, t: 30.3 }, { quien: 'Bea', n: 1, t: 9.02 }, { quien: 'La gestoría', n: 2, t: 6 }], 'lo de cada persona; un nombre escrito con o sin tilde es el mismo');
  const lote = (l, ...tipos) => { const L = { l }; L.b = tipos.map((t, i) => ({ t, raw: { bien: i + 1 }, mun: 'Sevilla', dir: 'Calle Mayor 1', lt: L })); return L; }, sub = (...lotes) => { const s = { lotes, inm: [].concat(...lotes.map(l => l.b)) }; lotes.forEach(l => { l.s = s; }); return s; };
  igual(S.partesDe(sub(lote(null, 'Garaje'))), [], 'con un solo inmueble no hay nada que elegir');
  igual(S.partesDe(sub(lote(null, 'Vivienda', 'Garaje'))).map(p => p.t), ['Toda la subasta', 'Vivienda, Calle Mayor 1', 'Garaje, Calle Mayor 1'], 'con dos, se elige cuál');
  igual(S.partesDe(sub(lote('1', 'Local comercial'), lote('2', 'Vivienda', 'Garaje'))).map(p => [p.lote, p.bien, p.t]), [[null, null, 'Toda la subasta'], ['1', null, 'Lote 1: local en Sevilla'], ['2', null, 'Lote 2: vivienda y garaje en Sevilla'], ['2', '1', 'Vivienda, Calle Mayor 1 (lote 2)'], ['2', '2', 'Garaje, Calle Mayor 1 (lote 2)']], 'y con lotes, también el lote entero');
}).catch(e => { console.error(e); process.exit(1); });
