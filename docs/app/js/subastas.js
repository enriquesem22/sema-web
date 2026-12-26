/* Subastas: tarjetas o tabla con el mapa al lado, filtros en una ventana, elección múltiple y clasificación de una en una. */
(function (S) {
  'use strict';
  const h = S.h;
  const NUEVO = () => ({ q: '', pv: '', tipos: [], mun: '', min: null, max: null, dias: '', g: '', puja: '', vh: '', oc: '', est: '', orden: 'cierre' });
  let F = NUEVO(), el = null, mapa = null, sel = new Set(), enMapa = null, lim = 24, soloMapa = false;
  S.filtroSubastas = x => { F = Object.assign(NUEVO(), x); };
  const munDe = s => (S.vivos(s).find(b => b.mun) || {}).mun || 'zz';
  const ORDEN = { cierre: ['Cierra antes', S.porCierre], barata: ['Valor, de menos a más', (a, b) => ((S.valores(a) || {}).min || 9e12) - ((S.valores(b) || {}).min || 9e12)], cara: ['Valor, de más a menos', (a, b) => ((S.valores(b) || {}).max || 0) - ((S.valores(a) || {}).max || 0)], nueva: ['Las más nuevas', (a, b) => (a.reg < b.reg ? 1 : -1)], mun: ['Municipio', (a, b) => munDe(a).localeCompare(munDe(b), 'es') || S.porCierre(a, b)] };
  const universo = f => (f.tipos.length && f.tipos.every(t => t === '_otros') ? [] : S.listas.subastas()).concat(f.tipos.includes('_otros') ? S.listas.otros() : []);

  /* Un filtro se aplica a los inmuebles vivos de la subasta: basta con que uno cumpla */
  const pasa = (s, f, sin) => {
    const bs = S.vivos(s), v = S.valores(s);
    if (sin !== 'pv' && f.pv && !(bs.length ? bs.some(b => b.pv === f.pv) : (s.pb || []).includes(f.pv))) return false;
    if (sin !== 'tipos' && f.tipos.length && !(bs.length ? bs.some(b => f.tipos.includes(b.t)) : f.tipos.includes('_otros'))) return false;
    if (f.mun && !bs.some(b => b.mun === f.mun)) return false;
    if (f.min != null && !(v && v.max >= f.min)) return false; if (f.max != null && !(v && v.min <= f.max)) return false;
    if (f.dias && !(S.enPlazo(s) && s.fcT - S.ahora() <= +f.dias * 864e5)) return false;
    if (f.g && s.g !== f.g) return false;
    if (f.puja) { const e = S.lotesVivos(s).map(l => S.puja(l).e); if (f.puja === 'con' ? !e.includes('con') : f.puja === 'sin' ? !e.every(x => x === 'sin') : e.some(x => x === 'con' || x === 'sin')) return false; }
    if (f.vh && !bs.some(b => f.vh === 'si' ? b.vh === 1 : b.vh === 0)) return false;
    if (f.oc && !bs.some(b => f.oc === 'sin' ? b.oc === 'sin' : f.oc === 'ocupada' ? ['conderecho', 'sinderecho', 'desconocido'].includes(b.oc) : (b.oc || 'nc') === 'nc')) return false;
    if (f.est === 'sin' && !S.sinClasificar(s)) return false; if (f.est === 'rev' && !S.mia(s)) return false;
    if (f.q) { const t = S.norm([s.sub, s.aut, ...bs.map(b => [b.dir, b.mun, b.t, b.cp, b.rc].join(' '))].join(' ')); if (!S.norm(f.q).split(/\s+/).every(w => t.includes(w))) return false; }
    return true;
  };
  const activos = f => [f.tipos.length ? ['tipos', f.tipos.map(t => t === '_otros' ? 'Vehículos y otros bienes' : S.mayus(S.tipos(t, 2))).join(', ')] : 0, f.mun ? ['mun', f.mun] : 0, f.min != null || f.max != null ? ['precio', f.min != null && f.max != null ? 'De ' + S.corto(f.min) + ' a ' + S.corto(f.max) : f.min != null ? 'Desde ' + S.corto(f.min) : 'Hasta ' + S.corto(f.max)] : 0, f.dias ? ['dias', 'Cierran en ' + f.dias + ' días'] : 0, f.g ? ['g', S.GRUPO[f.g]] : 0, f.puja ? ['puja', { con: 'Con pujas', sin: 'Sin pujas', nc: 'Sin dato de pujas' }[f.puja]] : 0, f.vh ? ['vh', f.vh === 'si' ? 'Vivienda habitual' : 'No es vivienda habitual'] : 0, f.oc ? ['oc', { sin: 'Sin ocupantes', ocupada: 'Ocupada', nc: 'Ocupación sin dato' }[f.oc]] : 0, f.est ? ['est', { sin: 'Sin clasificar', rev: 'En revisión' }[f.est]] : 0].filter(Boolean);
  const quitar = k => { const n = NUEVO(); if (k === 'precio') { F.min = F.max = null; } else F[k] = n[k]; };

  const lista = () => { const c = ORDEN[F.orden][1], xs = universo(F).filter(s => pasa(s, F)); return { plazo: xs.filter(S.enPlazo).sort(c), pasadas: xs.filter(s => !S.enPlazo(s)).sort(S.porCierre) }; };
  const tabla = xs => h`<div class="tabla-c"><table class="t"><thead><tr><th><span class="oculto">Elegir</span></th><th>Cierra</th><th>Inmueble</th><th class="der">Valor</th><th>Pujas</th><th>Quién la lleva</th><th><span class="oculto">Clasificar</span></th></tr></thead><tbody>${xs.map(s => { const c = S.cierre(s), p = S.pujaSub(s); return h`<tr data-ficha="${s.sub}" data-sub="${s.sub}"><td>${S.editor ? h`<input type="checkbox" class="marca" data-sel="${s.sub}" ${sel.has(s.sub) ? S.crudo('checked') : ''} aria-label="Elegir ${S.titulo(s)}">` : ''}</td><td class="nowrap">${c.c}<small>${c.f}</small></td><td><a href="#ficha-${s.sub}" data-ficha="${s.sub}"><b>${S.titulo(s)}</b></a><small>${S.direccion(s)}</small></td><td class="der">${S.textoValor(s)}</td><td>${S.textoPuja(p)}<small>${p.t ? 'el ' + S.fecha(p.t) : ''}</small></td><td>${S.GRUPO[s.g]}</td><td class="nowrap"><span class="tar-m">${S.botonesMarca(s)}</span></td></tr>`; })}</tbody></table></div>`;

  const pintarLista = () => {
    if (!el) return; const L = lista(), abiertas = S.subs.filter(s => S.enPlazo(s) && s.inm.length).length; let xs = L.plazo; if (soloMapa && enMapa) xs = xs.filter(s => enMapa.has(s.sub));
    const todas = xs.concat(soloMapa ? [] : L.pasadas), vista = S.memoria.ver('vista') || 'tarjetas', act = activos(F); S.listasFicha.subastas = todas.map(s => s.sub);
    [...sel].forEach(x => { if (!todas.some(s => s.sub === x)) sel.delete(x); });
    S.pon(S.$('[data-n]', el), h`${S.varios(L.plazo.length, 'subasta en plazo', 'subastas en plazo')}${act.length || F.pv || F.q ? ' con estos filtros' : ' sin descartar, de ' + abiertas + ' abiertas'}${L.pasadas.length ? h`, y ${L.pasadas.length} que ya ${L.pasadas.length === 1 ? 'ha llegado' : 'han llegado'} a su hora` : ''}`);
    const base = universo(F).filter(s => pasa(s, F, 'pv'));
    S.pon(S.$('[data-provs]', el), [['', 'Todas']].concat(S.ORDEN_PROV.map(p => [p, S.PROV[p]])).map(([k, t]) => { const n = k ? base.filter(s => s.inm.length ? S.vivos(s).some(b => b.pv === k) : (s.pb || []).includes(k)).length : base.length; return h`<button type="button" class="chip" data-pv="${k}" aria-pressed="${F.pv === k}">${t} <span class="cif">${n}</span></button>`; }));
    S.pon(S.$('[data-act]', el), act.length ? h`${act.map(a => h`<button type="button" class="quita" data-quita="${a[0]}" aria-label="Quitar filtro: ${a[1]}">${a[1]}${S.i('cerrar')}</button>`)}<button type="button" class="b-texto" data-quita="todo">Quitar filtros</button>` : ''); S.$('[data-act]', el).hidden = !act.length;
    const bf = S.$('[data-filtros]', el); S.pon(bf, h`${S.i('filtros')}Filtros${act.length ? h` <span class="cif">${act.length}</span>` : ''}`);
    S.pon(S.$('[data-orden]', el), h`${ORDEN[F.orden][0]}${S.i('abajo')}`); S.$$('[data-vista]', el).forEach(b => b.setAttribute('aria-pressed', b.dataset.vista === vista));
    const caja = S.$('[data-res]', el), pinta = ys => vista === 'tabla' && !S.movil() ? tabla(ys) : h`<div class="tarjetas">${ys.map(s => S.tarjeta(s, { sel }))}</div>`;
    S.pon(caja, todas.length ? h`${xs.length ? pinta(xs.slice(0, lim)) : h`<div class="vacio"><h3>Ninguna en esta parte del mapa</h3><button type="button" class="b" data-solomapa>Volver a ver todas</button></div>`}${xs.length > lim ? h`<button type="button" class="b mas" data-mas>Ver ${Math.min(24, xs.length - lim)} más, de ${xs.length - lim}</button>` : ''}${!soloMapa && L.pasadas.length && xs.length <= lim ? h`<div class="sec-c ya"><h2>Ya han llegado a su hora</h2><p>El portal aún las daba por abiertas en la última lectura, el ${S.fechaHora(S.mio.generado)}.</p></div>${pinta(L.pasadas)}` : ''}` : h`<div class="vacio"><h3>Ninguna subasta con estos filtros</h3><p>Quita alguno para ver más.</p><button type="button" class="b" data-quita="todo">Quitar filtros</button></div>`);
    S.cargarFotos(caja); if (mapa) mapa.puntos(S.aPuntos(L.plazo)); S.pon(S.$('[data-solo]', el), h`<input type="checkbox" class="marca" data-solomapa ${soloMapa ? S.crudo('checked') : ''}><span>Solo lo que se ve aquí</span>`); pintarSel();
  };
  /* Barra de lo elegido */
  const pintarSel = () => {
    const b = S.$('.elegidas', el); b.hidden = !sel.size; if (!sel.size) return; const total = (S.listasFicha.subastas || []).length;
    S.pon(b, h`<b class="cif">${S.varios(sel.size, 'elegida', 'elegidas')}</b>${sel.size < total ? h`<button type="button" class="b-texto" data-seltodo>Elegir las ${total}</button>` : ''}<span class="hueco-f"></span><button type="button" class="b" data-lote="des">${S.i('descartadas')}Descartar</button><button type="button" class="b" data-lote="rev">${S.i('revision')}Revisar</button><button type="button" class="b-ico" data-selfin aria-label="Quitar la selección">${S.i('cerrar')}</button>`);
  };

  /* --- ventana de filtros con el número de resultados en vivo --- */
  const ventanaFiltros = () => {
    const f = JSON.parse(JSON.stringify(F)), base = S.listas.subastas(), cuenta = k => (k === 'tipos' ? base : universo(f)).filter(s => pasa(s, f, k)), nOtros = () => S.listas.otros().filter(s => pasa(s, f, 'tipos')).length;
    const v = S.ventana({ clase: 'v-filtros', titulo: 'Filtros', cuerpo: h`<div class="filtros"></div>`, pie: h`<button type="button" class="b-texto izq" data-limpia>Quitar todos</button><button type="button" class="b b-fuerte" data-ver></button>` }), c = S.$('.filtros', v.el);
    const op = (k, xs) => h`<div class="chips" role="group">${xs.map(([val, t]) => h`<button type="button" class="chip" data-k="${k}" data-v="${val}" aria-pressed="${f[k] === val}">${t}</button>`)}</div>`;
    const pintar = () => {
      const muns = new Map(); cuenta().concat(f.mun ? base : []).forEach(s => S.vivos(s).forEach(b => { if (b.mun && (!f.pv || b.pv === f.pv)) muns.set(b.mun, (muns.get(b.mun) || new Set()).add(s.sub)); }));
      const ct = {}; cuenta('tipos').forEach(s => new Set(S.vivos(s).map(b => b.t)).forEach(t => { ct[t] = (ct[t] || 0) + 1; }));
      S.pon(c, h`<fieldset><legend class="leyenda">Tipo de inmueble</legend><div class="chips">${S.TIPOS.filter(t => ct[t] || f.tipos.includes(t)).map(t => h`<button type="button" class="chip" data-tipo="${t}" aria-pressed="${f.tipos.includes(t)}">${S.mayus(S.tipos(t, 2))} <span class="cif">${ct[t] || 0}</span></button>`)}<button type="button" class="chip" data-tipo="_otros" aria-pressed="${f.tipos.includes('_otros')}">Vehículos y otros <span class="cif">${nOtros()}</span></button></div></fieldset>
      <fieldset class="dos-c"><legend class="leyenda">Valor de subasta</legend><label class="campo"><span>Desde</span><input class="in cif" inputmode="numeric" data-num="min" value="${f.min == null ? '' : S.num(f.min)}" placeholder="0 €"></label><label class="campo"><span>Hasta</span><input class="in cif" inputmode="numeric" data-num="max" value="${f.max == null ? '' : S.num(f.max)}" placeholder="Sin límite"></label></fieldset>
      <fieldset><legend class="leyenda">Cierre</legend>${op('dias', [['', 'Cualquier día'], ['3', 'En 3 días'], ['7', 'En 7 días'], ['14', 'En 14 días']])}</fieldset>
      <fieldset class="dos-c"><legend class="oculto">Dónde y quién</legend><label class="campo"><span>Municipio</span><select class="in" data-sel-f="mun"><option value="">Todos</option>${[...muns].sort((a, b) => a[0].localeCompare(b[0], 'es')).map(m => h`<option value="${m[0]}" ${f.mun === m[0] ? S.crudo('selected') : ''}>${m[0]} (${m[1].size})</option>`)}</select></label><label class="campo"><span>Quién la lleva</span><select class="in" data-sel-f="g"><option value="">Cualquiera</option>${Object.keys(S.GRUPO).map(k => h`<option value="${k}" ${f.g === k ? S.crudo('selected') : ''}>${S.GRUPO[k]}</option>`)}</select></label></fieldset>
      <fieldset><legend class="leyenda">Pujas en la última lectura</legend>${op('puja', [['', 'Todas'], ['con', 'Con pujas'], ['sin', 'Sin pujas'], ['nc', 'Sin dato o secretas']])}</fieldset>
      <fieldset><legend class="leyenda">Ocupación</legend>${op('oc', [['', 'Todas'], ['sin', 'Sin ocupantes'], ['ocupada', 'Ocupada'], ['nc', 'No consta']])}</fieldset>
      <fieldset><legend class="leyenda">Vivienda habitual</legend>${op('vh', [['', 'Todas'], ['si', 'Sí'], ['no', 'No']])}</fieldset>
      <fieldset><legend class="leyenda">Tu clasificación</legend>${op('est', [['', 'Todas sin descartar'], ['sin', 'Sin clasificar'], ['rev', 'En revisión']])}</fieldset>`); contar();
    };
    const contar = () => { const n = cuenta().length; S.$('[data-ver]', v.el).textContent = n ? 'Ver ' + S.varios(n, 'subasta', 'subastas') : 'Ninguna con estos filtros'; };
    c.addEventListener('click', e => { const t = e.target.closest('[data-tipo]'), k = e.target.closest('[data-k]'); if (t) { const x = t.dataset.tipo; f.tipos = f.tipos.includes(x) ? f.tipos.filter(y => y !== x) : f.tipos.concat(x); } else if (k) f[k.dataset.k] = k.dataset.v; else return; const y = S.$('.v-cuerpo', v.el).scrollTop, q = t ? '[data-tipo="' + t.dataset.tipo + '"]' : '[data-k="' + k.dataset.k + '"][data-v="' + k.dataset.v + '"]'; pintar(); S.$('.v-cuerpo', v.el).scrollTop = y; const b = S.$(q, c); if (b) b.focus({ preventScroll: true }); });
    c.addEventListener('input', e => { const n = e.target.dataset.num; if (n) { f[n] = S.leerNum(e.target.value); contar(); } });
    c.addEventListener('change', e => { const k = e.target.dataset.selF; if (k) { f[k] = e.target.value; contar(); } const n = e.target.dataset.num; if (n && f[n] != null) e.target.value = S.num(f[n]); });
    S.$('[data-limpia]', v.el).addEventListener('click', () => { Object.assign(f, NUEVO(), { orden: f.orden, q: f.q, pv: f.pv }); pintar(); });
    S.$('[data-ver]', v.el).addEventListener('click', () => { F = f; lim = 24; v.cerrar(); pintarLista(); });
    pintar();
  };
  /* Mapa en ventana para el móvil */
  const ventanaMapa = () => {
    let m = null; const L = lista().plazo; S.listasFicha.mapa = L.map(s => s.sub);
    const v = S.ventana({ clase: 'v-mapa', titulo: S.varios(L.length, 'subasta', 'subastas') + ' en el mapa', cuerpo: h`<div class="vm"></div><div class="vm-f" hidden></div>`, alCerrar: () => m && m.destruir() }), ficha = S.$('.vm-f', v.el);
    m = new S.Mapa(S.$('.vm', v.el), { alTocar: ps => { ficha.hidden = !ps; if (!ps) return m.elegir(null); m.elegir(ps[0].id); S.pon(ficha, h`<ul class="filas" data-lista="mapa">${ps.slice(0, 6).map(p => S.fila(S.sub.get(p.id), { botones: false }))}</ul>`); S.cargarFotos(ficha); } });
    m.puntos(S.aPuntos(L)); m.listo.then(() => m.verTodo());
  };

  S.paginas.subastas = {
    t: 'Subastas',
    pintar(caja) {
      el = caja; sel = new Set(); soloMapa = false; enMapa = null; lim = 24; const ancha = innerWidth >= 1100, conMapa = ancha && S.memoria.ver('conMapa') !== false;
      S.pon(el, h`<header class="cab"><div class="cab-t"><h1>Subastas</h1><p data-n></p></div><div class="cab-b">${S.editor ? h`<button type="button" class="b b-fuerte" data-clasificar>Clasificar una a una</button>` : ''}</div></header>
      <div class="ex-h"><div class="con-ico ex-q">${S.i('buscar')}<input class="in" type="search" placeholder="Calle, municipio o código SUB" aria-label="Buscar en la lista" value="${F.q}" data-q></div><button type="button" class="b" data-filtros></button><button type="button" class="b" data-orden aria-haspopup="menu" aria-label="Ordenar"></button><span class="grupo-b solo-pc"><button type="button" class="b-ico" data-vista="tarjetas" aria-label="Ver tarjetas" title="Tarjetas">${S.i('tarjetas')}</button><button type="button" class="b-ico" data-vista="tabla" aria-label="Ver tabla" title="Tabla">${S.i('tabla')}</button></span><button type="button" class="b" data-vermapa aria-pressed="${conMapa}">${S.i('mapa')}Mapa</button></div>
      <div class="chips ex-p" data-provs role="group" aria-label="Provincia"></div><div class="ex-a" data-act hidden></div>
      <div class="ex${conMapa ? ' con-mapa' : ''}"><section data-lista="subastas"><h2 class="oculto">Lista</h2><div data-res></div></section><aside class="ex-m" aria-label="Mapa">${conMapa ? h`<div class="ex-mc"></div><label class="ex-solo" data-solo></label>` : ''}</aside></div><div class="elegidas" hidden role="region" aria-label="Subastas elegidas"></div>`);
      if (conMapa) { mapa = new S.Mapa(S.$('.ex-mc', el), { alTocar: ps => ps && S.abrirFicha(ps[0].id, { lista: S.listasFicha.subastas }), alPasar: ps => S.$$('.tar.sobre', el).forEach(x => x.classList.remove('sobre')) || (ps && ps.forEach(p => { const t = S.$('.tar[data-sub="' + p.id + '"]', el); if (t) t.classList.add('sobre'); })), alMover: () => { enMapa = mapa.dentro(); if (soloMapa) pintarLista(); } }); mapa.listo.then(() => mapa && (F.pv ? mapa.verProv(F.pv) : mapa.verTodo())); }
      pintarLista();
      const q = S.$('[data-q]', el); q.addEventListener('input', S.esperar(() => { F.q = q.value.trim(); lim = 24; pintarLista(); }, 160));
      el.onclick = e => {
        const c = x => e.target.closest(x); let b;
        if ((b = c('[data-pv]'))) { F.pv = b.dataset.pv; F.mun = ''; lim = 24; soloMapa = false; pintarLista(); if (mapa) F.pv ? mapa.verProv(F.pv, 500) : mapa.verTodo(500); const n = S.$('[data-pv="' + F.pv + '"]', el); if (n) n.focus({ preventScroll: true }); }
        else if (c('[data-filtros]')) ventanaFiltros();
        else if ((b = c('[data-orden]'))) S.menu(b, Object.keys(ORDEN).map(k => ({ t: ORDEN[k][0], elegido: F.orden === k, hacer: () => { F.orden = k; pintarLista(); } })), { titulo: 'Ordenar' });
        else if ((b = c('[data-vista]'))) { S.memoria.poner('vista', b.dataset.vista); pintarLista(); }
        else if (c('[data-vermapa]')) { if (!ancha) ventanaMapa(); else { S.memoria.poner('conMapa', !conMapa); S.paginas.subastas.salir(); S.paginas.subastas.pintar(el); } }
        else if ((b = c('[data-quita]'))) { if (b.dataset.quita === 'todo') { F = Object.assign(NUEVO(), { orden: F.orden }); q.value = ''; } else quitar(b.dataset.quita); lim = 24; pintarLista(); }
        else if (c('[data-mas]')) { lim += 24; const y = scrollY; pintarLista(); scrollTo(0, y); }
        else if (c('[data-solomapa]')) { soloMapa = !soloMapa; enMapa = mapa ? mapa.dentro() : null; pintarLista(); }
        else if (c('[data-seltodo]')) { (S.listasFicha.subastas || []).forEach(x => sel.add(x)); S.$$('[data-sel]', el).forEach(x => { x.checked = true; }); pintarSel(); }
        else if (c('[data-selfin]')) { sel.clear(); S.$$('[data-sel]', el).forEach(x => { x.checked = false; }); pintarSel(); }
        else if ((b = c('[data-lote]'))) { const ss = [...sel].map(x => S.sub.get(x)); sel.clear(); S.clasificarVarias(ss, b.dataset.lote); }
      };
      el.onchange = e => { const x = e.target.dataset.sel; if (x) { e.target.checked ? sel.add(x) : sel.delete(x); pintarSel(); } };
      el.onpointerover = e => { const t = e.target.closest('.tar,tr[data-sub]'); if (mapa) mapa.resaltar(t ? t.dataset.sub : null); };
    },
    marcas() { const y = scrollY; pintarLista(); scrollTo(0, y); },
    salir() { if (mapa) { mapa.destruir(); mapa = null; } if (el) { el.onchange = el.onpointerover = null; } el = null; }
  };

  /* --- una a una: teclado (← descartar, ↓ luego, → revisar) o deslizando en el móvil --- */
  S.abrirClasificar = o => {
    if (S.soloMira()) return; let cola = S.listas.pendientes().sort(S.porCierre).map(s => s.sub), n = 0, hechas = [], pv = ''; const total0 = cola.length;
    if (!cola.length) return S.aviso('No te queda ninguna por clasificar');
    const cta = { des: 0, rev: 0, luego: 0 };
    const v = S.ventana({ clase: 'v-clas', sinMarco: true, etiqueta: 'Clasificar una a una', cuerpo: h`<div class="clas"><header><b>Clasificar</b><span class="cif clas-n" aria-live="polite"></span><span class="clas-b"><i></i></span><button type="button" class="b-ico" data-atras aria-label="Deshacer la última" title="Deshacer (Z)">${S.i('deshacer')}</button><button type="button" class="b-ico" data-cerrar aria-label="Cerrar">${S.i('cerrar')}</button></header><div class="clas-c"></div><footer><button type="button" class="b" data-d="des">${S.i('descartadas')}Descartar</button><button type="button" class="b" data-d="luego">Luego</button><button type="button" class="b b-oro" data-d="rev">${S.i('revision')}Revisar</button></footer><p class="clas-t solo-pc">Con el teclado: flecha izquierda descarta, abajo deja para luego y derecha pone en revisión. Z deshace.</p></div>`, alCerrar: () => { const h2 = cta.des + cta.rev; if (h2) S.aviso(S.varios(h2, 'clasificada', 'clasificadas') + ': ' + cta.rev + ' en revisión y ' + cta.des + ' descartadas'); } });
    const caja = S.$('.clas-c', v.el);
    const pintar = async () => {
      S.$('.clas-n', v.el).textContent = Math.min(n + 1, cola.length) + ' de ' + cola.length; S.$('.clas-b i', v.el).style.width = n / cola.length * 100 + '%'; S.$('[data-atras]', v.el).disabled = !hechas.length;
      S.$('footer', v.el).hidden = n >= cola.length;
      if (n >= cola.length) { S.pon(caja, h`<div class="vacio"><h3>Has llegado al final</h3><p>${cta.rev} en revisión, ${cta.des} descartadas${cta.luego ? ' y ' + cta.luego + ' para luego' : ''}.</p><button type="button" class="b b-fuerte" data-cerrar>Volver</button></div>`); return; }
      const s = S.sub.get(cola[n]), b = s.inm.find(x => x.f) || s.inm[0], c = S.cierre(s), p = S.pujaSub(s), l = S.lotesVivos(s)[0], ref = b.pv ? S.referencia(b.t, b.pv) : null, val = S.valores(s);
      S.pon(caja, h`<article class="cl" data-s="${s.sub}"><div class="cl-f">${S.fotoHtml(b, { alt: '' })}<span class="tar-c${c.urge ? ' urge' : ''}">${c.c}</span><span class="cl-s des">Descartar</span><span class="cl-s rev">Revisar</span></div><div class="cl-t"><h2>${S.titulo(s, s.inm)}</h2><p class="gris">${S.direccion(s, s.inm)}</p><div class="cl-v"><p><b class="cif">${S.textoValor(s)}</b><span>valor de subasta</span></p>${ref && ref.np >= 5 && val ? h`<p><b class="cif">${S.eur(val.min * ref.med / 100)}</b><span>al ${S.pct(ref.med)} habitual</span></p>` : ''}</div><p>${S.pujaCorta(p)}${l && l.d ? h`. Depósito, ${S.eur(l.d)}` : ''}</p>${S.avisosDe(s).length ? h`<p class="tar-a">${S.avisosDe(s).map(x => h`<span>${x}</span>`)}</p>` : ''}<div class="cl-d gris" data-desc></div><button type="button" class="b-texto" data-ficha="${s.sub}">Ver la ficha completa</button></div></article>`);
      S.cargarFotos(caja); const sig = S.sub.get(cola[n + 1]); if (sig) { const b2 = sig.inm.find(x => x.f); if (b2) S.foto(b2, 'aerea').catch(() => { }); }
      deslizar(S.$('.cl', caja)); try { const f = await S.fichaDe(s.sub), x = f.bienes[b.id]; const d = S.$('[data-s="' + s.sub + '"] [data-desc]', caja); if (d && x && x.desc) d.textContent = x.desc; } catch (e) { }
    };
    const hacer = d => {
      const s = S.sub.get(cola[n]); if (!s) return; const bs = s.inm.filter(b => !S.marca(b)), volver = d === 'luego' ? () => { } : S.marcar(bs, d, false); cta[d]++; hechas.push({ d, volver }); n++; pintar();
      if (d === 'rev' && new Set(bs.map(b => b.lt)).size > 1) S.aviso('Sus ' + new Set(bs.map(b => b.lt)).size + ' lotes están en revisión', { accion: 'Elegir lotes', hacer: () => S.elegirLotes(s) });
    };
    const atras = () => { const x = hechas.pop(); if (!x) return; if (x.volver) x.volver(); cta[x.d]--; n--; pintar(); };
    const deslizar = c => {
      let x0 = null, y0 = 0, dx = 0; if (!c) return;
      c.addEventListener('pointerdown', e => { if (e.pointerType !== 'touch') return; x0 = e.clientX; y0 = e.clientY; dx = 0; });
      c.addEventListener('pointermove', e => { if (x0 == null) return; dx = e.clientX - x0; if (Math.abs(dx) < 12 || Math.abs(e.clientY - y0) > Math.abs(dx)) return; c.style.transform = 'translateX(' + dx + 'px) rotate(' + dx / 40 + 'deg)'; c.dataset.va = dx > 70 ? 'rev' : dx < -70 ? 'des' : ''; });
      const fin = () => { if (x0 == null) return; x0 = null; const va = c.dataset.va; c.style.transform = ''; c.dataset.va = ''; if (va) hacer(va); }; c.addEventListener('pointerup', fin); c.addEventListener('pointercancel', () => { x0 = null; c.style.transform = ''; c.dataset.va = ''; });
    };
    v.el.addEventListener('click', e => { const d = e.target.closest('[data-d]'); if (d) hacer(d.dataset.d); if (e.target.closest('[data-atras]')) atras(); });
    v.tecla = e => { const d = { ArrowLeft: 'des', ArrowRight: 'rev', ArrowDown: 'luego' }[e.key]; if (d) { e.preventDefault(); hacer(d); } else if (e.key === 'z' || e.key === 'Z') atras(); };
    pintar();
  };
  document.addEventListener('click', e => { if (e.target.closest('[data-clasificar]')) S.abrirClasificar(); });
})(window.S);
