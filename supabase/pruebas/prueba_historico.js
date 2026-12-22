// Prueba, sin red, cómo usa el Histórico los resultados de Supabase (sp_resultados). Uso: node prueba_historico.js
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const docs = path.join(__dirname, '../../docs');
const nada = () => {};
const c = { console, Intl, Date, URLSearchParams, requestAnimationFrame: nada,
  document: { querySelectorAll: () => [], getElementById: () => null },
  dash: { calc: nada, draw: nada, onData: nada, loader: nada, params: () => ({}), colors: ['#000'] } };
c.window = c;
vm.createContext(c);
c.SP = { norm: (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(),
  safeUrl: (u) => u || null, provBien: () => '41', nombreProv: () => 'Sevilla', contiene: () => true,
  porSubasta: (bs) => { const m = new Map(); bs.forEach((b) => m.set(b.sub, (m.get(b.sub) || []).concat(b))); return m; } };
vm.runInContext(fs.readFileSync(path.join(docs, 'historico.js'), 'utf8'), c);

const AYER = new Date(Date.now() - 864e5).toISOString(), HOY = new Date(Date.now() - 36e5).toISOString();
const MANANA = new Date(Date.now() + 864e5).toISOString();
const S = (n) => 'SUB-JA-2026-' + n;
const sub = (n, activa, fin, extra) => ({ sub: S(n), activa, fecha_conclusion: fin, ...extra });
const lote = (n, l, extra) => ({ sub: S(n), lote: l, valor_subasta: 1000, tasacion: 2000, ...extra });
const res = (n, l, resultado, precio) => ({ id: S(n) + '_' + l, sub: S(n), lote: String(l), resultado, precio_cierre: precio || null, fecha_conclusion: HOY });
const cierre = (n, l, resultado, precio) => ({ sub: S(n), lote: l, resultado, precio_cierre: precio || null, precio_tipo: 'puja_maxima', fecha_conclusion: AYER, valor_subasta: 1000, subtipos: 'Vivienda' });
const subastas = [sub(1, 0, AYER), sub(2, 0, AYER), sub(3, 0, MANANA), sub(4, 1, MANANA), sub(5, 0, AYER), sub(6, 0, AYER), sub(7, 1, AYER)];
const lotes = [lote(1, '', { puja: 'La subasta no ha recibido pujas.' }), lote(2, '1'), lote(2, '2'), lote(3, ''), lote(4, ''), lote(5, ''), lote(6, '1'), lote(6, '2'), lote(7, '')];
const cierres = [cierre(5, '0', 'desierta'), cierre(6, '1', 'con_pujas', 400), cierre(6, '2', 'desierta'), cierre(9, '0', 'con_pujas', 300)];
const resultados = [res(1, 0, 'con_pujas', 700), res(2, 1, 'desierta'), res(2, 2, 'con_pujas', 500), res(3, 0, 'cancelada'), res(5, 0, 'con_pujas', 800), res(6, 1, 'con_pujas', 999)];
const ver = (r) => Object.fromEntries(c.SPH.lotes(subastas, lotes, [], [], cierres, {}, { sinTipo: true, resultados: r })
  .map((x) => [x.clave.replace('SUB-JA-2026-', ''), [x.resultado_txt, x.precio_cierre, x.pct_valor, x.origen, x.aproximado]]));

const con = ver(resultados);
assert.deepStrictEqual(con, {
  1: ['Con pujas', 700, 70, 'portal', 0],            // el resultado real corrige la aproximación («no ha recibido pujas»)
  '2_1': ['Desierta', null, null, 'portal', 0], '2_2': ['Con pujas', 500, 50, 'portal', 0],
  3: ['Cancelada', null, null, 'portal', 0],
  5: ['Con pujas', 800, 80, 'portal', 0],            // manda sobre la app
  '6_1': ['Con pujas', 400, 40, 'app', 0], '6_2': ['Desierta', null, null, 'app', 0],   // falta un lote: sigue la app
  7: ['Sin dato', null, null, 'panel', 0],
  9: ['Con pujas', 300, 30, 'app', 0]                // fuera del panel; la 4 sigue abierta y no sale
});
const fechas = c.SPH.lotes(subastas, lotes, [], [], [], {}, { sinTipo: true, resultados });
assert.strictEqual(fechas.find((x) => x.sub === S(1)).fecha_cierre, HOY);
assert.deepStrictEqual(ver([])[1], ['Desierta (última consulta)', null, null, 'panel', 1]);   // sin resultados, como antes
console.log('Histórico: correcto');
