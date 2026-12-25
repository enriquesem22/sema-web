// Prueba, sin red, que «En revisión» y «Descartadas» solo enseñan subastas activas y que las terminadas están en el
// Histórico. Uso: node prueba_marcas.js
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const docs = path.join(__dirname, '../../docs'), nada = () => {};
const html = fs.readFileSync(path.join(docs, 'pagina.html'), 'utf8');
const guiones = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const calcs = {}, c = { console, Intl, Date, URLSearchParams, requestAnimationFrame: nada, params: {},
  document: { querySelectorAll: () => [], getElementById: () => null } };
c.dash = { calc: (id, def) => { calcs[id] = def; }, draw: nada, onData: nada, params: () => c.params, colors: ['#000'] };
c.window = c;
vm.createContext(c);
['/* Utilidades compartidas */', '/* Valores calculados a partir de las tablas */'].forEach((t) => {
  const g = guiones.filter((x) => x.includes(t));
  assert.strictEqual(g.length, 1, t);
  vm.runInContext(g[0], c);
});
vm.runInContext(fs.readFileSync(path.join(docs, 'historico.js'), 'utf8'), c);

const HACE_1H = new Date(Date.now() - 36e5).toISOString(), HACE_18D = new Date(Date.now() - 18 * 864e5).toISOString();
const MANANA = new Date(Date.now() + 864e5).toISOString();
const S = (n) => 'SUB-JA-2026-' + n;
const subastas = [
  { sub: S(1), activa: 0, fecha_conclusion: HACE_1H },    // terminada
  { sub: S(2), activa: 1, fecha_conclusion: MANANA },     // en plazo
  { sub: S(3), activa: 1, fecha_conclusion: HACE_1H },    // en prórroga: el Portal la sigue celebrando
  { sub: S(4), activa: 1, fecha_conclusion: HACE_18D },   // suspendida y reanudada, con la fecha antigua
  { sub: S(5), activa: 0, fecha_conclusion: MANANA },     // retirada antes de su fecha
  { sub: S(6), activa: 1, fecha_conclusion: null },       // próxima apertura
  { sub: S(7), activa: 0, fecha_conclusion: HACE_18D }    // terminada
].map((r) => ({ ...r, provincias_busqueda: '41' }));
const bienes = subastas.flatMap((r) => [1, 2].map((b) => ({ sub: r.sub, lote: '', bien: b, clase: 'Inmueble', municipio_ine: '41091' })));
const nums = (rs) => Array.from(new Set(Array.from(rs, (r) => r.sub.replace('SUB-JA-2026-', '')))).sort().join(' ');
const lista = (vista, marcas, subs = subastas) => { c.params = { sp_vista: vista }; return nums(calcs.sp_lista.fn(subs, bienes, marcas)); };

for (const estado of ['revision', 'descartada']) {
  // la 7, con una marca antigua de subasta entera; la 99 ya no está en los datos: no se sabe si ha terminado
  const guardadas = [1, 2, 3, 4, 5, 6].map((n) => ({ id: S(n) + '_0_1', sub: S(n), estado })).concat({ id: S(7), estado }, { id: S(99) + '_0_1', sub: S(99), estado });
  const antes = JSON.stringify(guardadas), marcas = calcs.sp_marcas.fn(guardadas, subastas);
  assert.strictEqual(lista(estado, marcas), '2 3 4 6 99');
  assert.strictEqual(lista(estado === 'revision' ? 'descartada' : 'revision', marcas), '');
  c.params = {};
  assert.strictEqual(calcs.sp_vistas.fn(subastas, bienes, marcas).find((v) => v.vista === estado).n, 5);
  assert.strictEqual(JSON.stringify(guardadas), antes);
  // si la 1 se reanuda, vuelve a su pestaña
  const otra = subastas.map((r) => r.sub === S(1) ? { ...r, activa: 1 } : r);
  assert.strictEqual(lista(estado, calcs.sp_marcas.fn(guardadas, otra), otra), '1 2 3 4 6 99');
}
// Ninguna se queda sin salir: las que dejan las pestañas están en el Histórico
const hist = nums(c.SPH.lotes(subastas, [], bienes, [], [], {}, {})).split(' ');
['1', '5', '7'].forEach((n) => assert(hist.includes(n), n));
// Una descartada ya terminada sigue sin salir en el calendario («Todas»)
const desc = calcs.sp_marcas.fn([1, 2].map((b) => ({ id: S(1) + '_0_' + b, sub: S(1), estado: 'descartada' })), subastas);
c.params = {};
assert.strictEqual(nums(calcs.sp_cal.fn(subastas, bienes, desc, [])), '2 3 4 5 6 7');
console.log('Marcas: correcto');
