// Prueba, sin red, que una subasta en revisión pasa a «Archivadas» al terminar. Uso: node prueba_archivadas.js
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const html = fs.readFileSync(path.join(__dirname, '../../docs/pagina.html'), 'utf8');
const guiones = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const calcs = {}, c = { console, Intl, Date, params: {} };
c.dash = { calc: (id, def) => { calcs[id] = def; }, params: () => c.params, colors: ['#000'] };
c.window = c;
vm.createContext(c);
['/* Utilidades compartidas */', '/* Valores calculados a partir de las tablas */'].forEach((t) => {
  const g = guiones.filter((x) => x.includes(t));
  assert.strictEqual(g.length, 1, t);
  vm.runInContext(g[0], c);
});

const HACE_1H = new Date(Date.now() - 36e5).toISOString(), HACE_18D = new Date(Date.now() - 18 * 864e5).toISOString();
const MANANA = new Date(Date.now() + 864e5).toISOString();
const S = (n) => 'SUB-JA-2026-' + n;
const subastas = [
  { sub: S(1), activa: 0, fecha_conclusion: HACE_1H },    // terminada
  { sub: S(2), activa: 1, fecha_conclusion: MANANA },     // en plazo
  { sub: S(3), activa: 1, fecha_conclusion: HACE_1H },    // en prórroga: el Portal la sigue celebrando
  { sub: S(4), activa: 1, fecha_conclusion: HACE_18D },   // suspendida y reanudada, con la fecha antigua
  { sub: S(5), activa: 0, fecha_conclusion: MANANA },     // ya no sale, pero su fecha no ha pasado
  { sub: S(6), activa: 0, fecha_conclusion: null },       // sin fecha
  { sub: S(7), activa: 0, fecha_conclusion: HACE_18D },   // terminada, con la marca antigua de subasta entera
  { sub: S(8), activa: 0, fecha_conclusion: HACE_18D }    // terminada y descartada
].map((r) => ({ ...r, provincias_busqueda: '41' }));
const bienes = subastas.flatMap((r) => [1, 2].map((b) => ({ sub: r.sub, lote: '', bien: b, clase: 'Inmueble', municipio_ine: '41091' })));
const guardadas = [1, 2, 3, 4, 5, 6].map((n) => ({ id: S(n) + '_0_1', sub: S(n), estado: 'revision' }))
  .concat({ id: S(7), estado: 'revision' }, { id: S(8) + '_0_1', sub: S(8), estado: 'descartada' }, { id: S(99) + '_0_1', sub: S(99), estado: 'revision' });
const antes = JSON.stringify(guardadas);

const marcas = calcs.sp_marcas.fn(guardadas, subastas);
const lista = (vista) => { c.params = { sp_vista: vista }; return calcs.sp_lista.fn(subastas, bienes, marcas); };
const codigos = (vista) => Array.from(lista(vista), (r) => r.sub.replace('SUB-JA-2026-', '')).sort().join(' ');
assert.strictEqual(codigos('archivada'), '1 7');
assert.strictEqual(codigos('revision'), '2 3 4 5 6 99');   // la 99 ya no está en los datos: no se sabe si ha terminado
assert.strictEqual(codigos('descartada'), '8');
const uno = lista('archivada').find((r) => r.sub === S(1));
assert.deepStrictEqual([uno.n_archivados, uno.n_revision, uno.n_bienes], [1, 0, 2]);
assert.strictEqual(lista('archivada').find((r) => r.sub === S(7)).n_archivados, 2);
c.params = {};
assert.deepStrictEqual(Array.from(calcs.sp_vistas.fn(subastas, bienes, marcas), (v) => v.vista + ' ' + v.n),
  ['listado 3', 'revision 6', 'archivada 2', 'descartada 1']);
assert.strictEqual(JSON.stringify(guardadas), antes);      // no toca lo guardado

// Si se reanuda, vuelve sola a «En revisión»
const reanudada = subastas.map((r) => r.sub === S(1) ? { ...r, activa: 1 } : r);
assert.strictEqual(calcs.sp_marcas.fn(guardadas, reanudada)[0].estado, 'revision');
console.log('Archivadas: correcto');
