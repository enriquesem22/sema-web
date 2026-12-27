// Prueba, sin red, las cuentas de la Pizarra: qué toca, qué está parado y el calendario de precios. Uso: node prueba_pizarra.js
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const HOY = '2026-06-15T10:00:00Z', dia = n => new Date(Date.parse(HOY) + n * 864e5).toISOString();
const c = { console, Intl, Date, document: { querySelector: () => null }, localStorage: { getItem: () => null, setItem: () => {} }, matchMedia: () => ({ matches: false }) };
c.window = c; c.SEMA_ALMACEN = {}; vm.createContext(c);
['nucleo.js', 'plan.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, '../../docs/app/js', f), 'utf8'), c));
const S = c.S; S.ahora = () => Date.parse(HOY); S.yo = { id: 'ana' }; S.equipo = []; S.editor = true;
const igual = (a, b, que) => { assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b, que); console.log('ok  ', que); };

const fase = (id, tras, x) => ({ id, pizarra_id: 'p', titulo: id, orden: 0, tras, precios: null, creada: dia(-90), ...x });
const paso = (id, fase_id, orden, x) => ({ id, fase_id, pizarra_id: 'p', titulo: id, orden, estado: 'pendiente', responsable: null, responsable_texto: null, fecha: null, movido: dia(-1), hecho_en: null, ...x });
const hecho = n => ({ estado: 'hecho', hecho_en: dia(n), movido: dia(n) });
const armar = (fases, pasos) => S.armarPizarra({ id: 'p' }, { fases, pasos, personas: [] });
const toca = z => S.tocaAhora(z).map(t => (t.x ? t.x.id : 'precio ' + t.pr.toca.precio) + (t.parado ? ' parado' : ''));
const FASES = [fase('preparar', []), fase('vender', ['preparar']), fase('comprar', ['vender']), fase('obra', ['vender'])];

let z = armar(FASES, [paso('hablar', 'preparar', 0), paso('fotos', 'preparar', 1), paso('publicar', 'vender', 0)]);
igual(z.columnas.map(x => x.map(f => f.id)), [['preparar'], ['vender'], ['comprar', 'obra']], 'dos fases que esperan a la misma van en paralelo');
igual(toca(z), ['hablar'], 'solo toca el primer paso de la fase abierta');
igual(toca(armar(FASES, [paso('hablar', 'preparar', 0, hecho(-2)), paso('fotos', 'preparar', 1, { movido: dia(-60) })])), ['fotos'], 'los días cuentan desde que le tocó, no desde que se escribió');
igual(toca(armar(FASES, [paso('hablar', 'preparar', 0, { movido: dia(-7) })])), ['hablar parado'], 'a los siete días sin moverse está parado');
igual(toca(armar(FASES, [paso('hablar', 'preparar', 0, { movido: dia(-6) })])), ['hablar'], 'a los seis, todavía no');
igual(toca(armar(FASES, [paso('hablar', 'preparar', 0, { fecha: '2026-06-14' })])), ['hablar parado'], 'también si se le ha pasado la fecha');
igual(toca(armar(FASES, [paso('hablar', 'preparar', 0, { fecha: '2026-06-15' })])), ['hablar'], 'el mismo día aún está a tiempo');
igual(toca(armar(FASES, [paso('hablar', 'preparar', 0), paso('fotos', 'preparar', 1, { estado: 'en_marcha' }), paso('publicar', 'vender', 0, { estado: 'esperando' })])), ['hablar', 'fotos', 'publicar'], 'lo ya empezado sale aunque no sea su turno');
igual(toca(armar(FASES, [paso('hablar', 'preparar', 0, hecho(-3)), paso('publicar', 'vender', 0, hecho(-2)), paso('elegir', 'comprar', 0), paso('presupuesto', 'obra', 0)])), ['elegir', 'presupuesto'], 'al acabar la venta se abren las dos');
igual(toca(armar([fase('a', ['b']), fase('b', ['a'])], [paso('x', 'a', 0), paso('y', 'b', 0)])), [], 'dos fases que se esperan entre sí no cuelgan la página');

const P = { entrada: 200000, desde: '2026-05-01', cada: 30, baja: 5, unidad: 'pct', minimo: 175000, aplicadas: 0 }, filas = x => S.planPrecios(x).filas.map(f => [f.fecha, f.precio]);
igual(filas(P), [['2026-05-01', 200000], ['2026-05-31', 190000], ['2026-06-30', 180500], ['2026-07-30', 175000]], 'baja sobre el precio anterior y se para en el mínimo');
igual(filas({ ...P, unidad: 'eur', baja: 10000, minimo: 180000 }), [['2026-05-01', 200000], ['2026-05-31', 190000], ['2026-06-30', 180000]], 'también en euros');
igual(filas({ ...P, unidad: 'eur', baja: 90000, minimo: null }), [['2026-05-01', 200000], ['2026-05-31', 110000], ['2026-06-30', 20000]], 'sin mínimo no llega a cero');
igual([S.planPrecios({ ...P, minimo: null }).filas.length, S.planPrecios({ ...P, minimo: null }).corta], [25, true], 'sin mínimo y en porcentaje, se corta y lo dice');
igual(filas({ ...P, minimo: 200000 }), [['2026-05-01', 200000]], 'con el mínimo igual a la entrada no hay bajadas');
igual([S.planPrecios({}), S.planPrecios({ entrada: 1 })], [null, null], 'sin precio o sin fecha no hay calendario');
const venta = x => armar([fase('vender', [], { precios: x })], [paso('visitas', 'vender', 0)]);
igual(toca(venta(P)), ['precio 190000 parado', 'visitas'], 'avisa de la bajada que ha llegado');
igual(toca(venta({ ...P, aplicadas: 1 })), ['visitas'], 'y deja de avisar al hacerla');
igual(S.sumaDias('2026-10-20', 10), '2026-10-30', 'el cambio de hora no mueve las fechas');
