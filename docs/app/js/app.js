/* Armazón: entrada con contraseña, menú, buscador, cuenta y arranque. */
(function (S) {
  'use strict';
  const h = S.h, D = document, A = window.SEMA_ALMACEN;
  const MENU = [['hoy', 'Hoy'], ['subastas', 'Subastas'], ['revision', 'En revisión'], ['mis', 'Mis pujas'], '-', ['pizarra', 'Pizarra'], ['gastos', 'Gastos'], ['calendario', 'Calendario'], ['historico', 'Histórico'], ['descartadas', 'Descartadas']];
  let actual = null;

  const iniciales = n => String(n || '').split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase() || '?';
  const contar = () => ({ subastas: S.listas.subastas().length, revision: S.listas.revision().filter(S.viva).length, mis: S.misPujas().filter(p => p.estado !== 'archivada').length, pizarra: S.tocaAMi() });
  const pintarMenu = () => {
    const n = contar(), aqui = (S.paginaRuta || 'hoy').split('-')[0], que = { subastas: 'sin clasificar', revision: 'sin cerrar', mis: 'preparadas', pizarra: 'que te tocan ahora' };
    S.pon(S.$('.lateral nav'), MENU.map(m => m === '-' ? S.crudo('<hr>') : h`<a href="#${m[0]}" data-ir="${m[0]}" ${aqui === m[0] ? S.crudo('aria-current="page"') : ''}>${S.i(m[0])}<span>${m[1]}</span>${n[m[0]] ? h`<b class="n" title="${n[m[0]]} ${que[m[0]]}">${n[m[0]]}<span class="oculto"> ${que[m[0]]}</span></b>` : ''}</a>`));
    const fuera = ['pizarra', 'gastos', 'calendario', 'historico', 'descartadas'].includes(aqui);
    S.pon(S.$('.abajo'), h`${MENU.slice(0, 4).map(m => h`<a href="#${m[0]}" data-ir="${m[0]}" ${aqui === m[0] ? S.crudo('aria-current="page"') : ''}>${S.i(m[0])}<span>${m[1]}</span>${n[m[0]] ? h`<b class="n">${n[m[0]]}</b>` : ''}</a>`)}<button type="button" data-mas-menu ${fuera ? S.crudo('aria-current="page"') : ''}>${S.i('mas')}<span>Más</span></button>`);
    S.$('.barra b').textContent = S.paginas[aqui].t; const n1 = S.yo.nombre || S.correo; S.pon(S.$('.cuenta'), h`<span class="inicial">${iniciales(n1)}</span><span class="pb-t">${n1}<small>${S.editor ? 'Puede editar' : 'Solo consulta'}</small></span>`);
  };

  S.mostrar = (ruta, o) => {
    o = o || {}; const [p] = ruta.split('-'), pag = S.paginas[p] ? p : 'hoy', arg = S.paginas[p] && ruta.length > p.length ? ruta.slice(p.length + 1) : null;
    if (actual && S.paginas[actual].salir) S.paginas[actual].salir(); S.listasFicha = {};
    const viejo = S.$('#pagina'), m = viejo.cloneNode(false); m.className = 'p-' + pag + (arg ? ' p-arg' : ''); viejo.replaceWith(m);
    actual = pag; S.paginaRuta = S.paginas[p] ? ruta : 'hoy'; D.title = S.paginas[pag].t + ', SeMá Deal Finder';
    S.paginas[pag].pintar(m, arg); S.cargarFotos(m); pintarMenu(); if (!o.quieto) { scrollTo(0, 0); if (!o.primera) m.focus({ preventScroll: true }); }
  };
  /* #ficha-SUB… abre la ficha encima de la página en la que estés */
  S.abrirRuta = r => { if (r.startsWith('ficha-') && S.sub.has(r.slice(6))) { if (!S.fichaAbierta()) S.abrirFicha(r.slice(6), { sinHistorial: true }); return true; } return false; };

  S.on('marcas', () => { pintarMenu(); const p = S.paginas[actual]; if (p.marcas) p.marcas(); else { const y = scrollY; S.mostrar(S.paginaRuta, { quieto: true }); scrollTo(0, y); } });
  S.on('pujas', () => { pintarMenu(); const p = S.paginas[actual]; if (p.pujas) p.pujas(); });
  S.on('pizarra', () => { if (!actual) return; pintarMenu(); const p = S.paginas[actual]; if (p.pizarra) p.pizarra(); });
  S.on('gastos', () => { const p = S.paginas[actual]; if (p && p.gastos) p.gastos(); });
  S.on('yo', () => pintarMenu());
  S.on('archivo', () => { const p = S.paginas[actual]; if (p.archivo) p.archivo(); });

  /* --- buscador (Ctrl o ⌘ + K) --- */
  S.abrirBuscador = () => {
    const v = S.ventana({ clase: 'v-busca', sinMarco: true, etiqueta: 'Buscar', cuerpo: h`<div class="busca"><div class="con-ico">${S.i('buscar')}<input type="search" class="in" placeholder="Calle, municipio, referencia catastral o código SUB" aria-label="Buscar" autocomplete="off"><button type="button" class="b-ico" data-cerrar aria-label="Cerrar">${S.i('cerrar')}</button></div><div class="busca-r"></div></div>` });
    const i = S.$('input', v.el), r = S.$('.busca-r', v.el);
    const pintar = () => {
      const w = S.norm(i.value).split(/\s+/).filter(Boolean); if (!w.length) { S.pon(r, h`<p class="gris busca-v">Busca en las ${S.num(S.subs.length)} subastas del panel, abiertas o cerradas, y en el Histórico.</p>`); return; }
      const xs = S.subs.filter(s => { const t = S.norm(s.sub + ' ' + (s.aut || '') + ' ' + s.lotes.map(l => l.b.map(b => [b.t, b.dir, b.mun, b.cp, b.rc].join(' ')).join(' ')).join(' ')); return w.every(q => t.includes(q)); }).sort((a, b) => S.viva(b) - S.viva(a) || (S.viva(a) ? S.porCierre(a, b) : b.fcT - a.fcT));
      const hs = S.hist.filter(x => !S.sub.has(x.sub) && w.every(q => S.norm(x.sub + ' ' + x.t + ' ' + x.mun).includes(q)));
      S.listasFicha.busca = xs.map(s => s.sub); const a = xs.filter(S.viva), z = xs.filter(s => !S.viva(s));
      S.pon(r, xs.length || hs.length ? h`${a.length ? h`<h3>Sin cerrar <span class="cif gris">${a.length}</span></h3><ul class="filas" data-lista="busca">${a.slice(0, 12).map(s => S.fila(s, { botones: false }))}</ul>` : ''}${z.length ? h`<h3>Cerradas <span class="cif gris">${z.length}</span></h3><ul class="filas" data-lista="busca">${z.slice(0, 8).map(s => { const q = S.resultado(s.lotes[0]); return S.fila(s, { botones: false, dcha: h`<b class="cif">${q ? q.txt : 'Sin leer'}</b>${q && q.pct ? h`<span>${S.pct(q.pct)} del valor</span>` : ''}` }); })}</ul>` : ''}${hs.length ? h`<h3>Solo en el Histórico <span class="cif gris">${hs.length}</span></h3><ul class="cerca">${hs.slice(0, 10).map(x => h`<li><button type="button" data-h="${x.id}"><span>${S.tipo(x.t)} en ${x.mun}<small>${x.sub}, ${S.fechaAnio(x.fc)}</small></span><b class="cif">${x.r === 'des' ? 'Desierta' : x.p != null ? S.eur(x.p) : '—'}</b></button></li>`)}</ul>` : ''}` : h`<p class="gris busca-v">Nada con «${i.value}». Prueba con el municipio o con parte de la calle.</p>`); S.cargarFotos(r);
    };
    i.addEventListener('input', S.esperar(pintar, 120)); v.el.addEventListener('click', e => { const b = e.target.closest('[data-h]'); if (b) S.fichaHistorica(S.histDe.get(b.dataset.h)); });
    i.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return v.cerrar(); } if (e.key === 'Enter') { const a = S.$('[data-ficha]', r); if (a) a.click(); } }); pintar(); i.focus();
  };

  /* --- ventanas de información --- */
  const ventanaFuentes = () => {
    const b = S.mio.busquedas, ult = b.reduce((a, x) => a > x.en ? a : x.en, ''), hs = S.histVista().filter(x => x.i), d0 = hs.reduce((a, x) => x.d && (!a || x.d < a) ? x.d : a, null);
    S.ventana({ titulo: 'De dónde salen los datos', cuerpo: h`<dl class="fi-tx fu"><div><dt>Subastas y fichas</dt><dd>Portal de Subastas del BOE, cada noche. Última búsqueda, ${ult ? S.fechaHora(ult) : 'sin dato'}: ${S.ORDEN_PROV.map(p => { const x = b.find(y => y.pv === p); return x ? S.PROV[p] + ' ' + x.n : ''; }).filter(Boolean).join(', ')}.</dd></div><div><dt>Pujas</dt><dd>El portal solo enseña el importe con sesión. Sin ella se sabe si hay pujas, no de cuánto. Por eso cada puja lleva la fecha en que se leyó, y se pone al día con «Descargar del BOE».</dd></div><div><dt>Anuncios</dt><dd>Texto oficial, leído del BOE al abrirlo.</dd></div><div><dt>Situación en el mapa</dt><dd>Parcela del Catastro o dirección en CartoCiudad (IGN). Si la calle del anuncio no coincide con la del Catastro, la ficha lo avisa.</dd></div><div><dt>Fotos aéreas</dt><dd>Ortofoto PNOA y nombres del mapa base, © Instituto Geográfico Nacional. Planos y parcelas, Dirección General del Catastro.</dd></div><div><dt>Calles y barrios</dt><dd>© colaboradores de OpenStreetMap.</dd></div><div><dt>Histórico</dt><dd>${S.num(hs.length)} lotes de inmuebles cerrados${d0 ? ' desde ' + S.minus(S.mes(d0 + 'T12:00:00')) : ''}. El precio de cierre es la puja más alta que publica el portal, que no siempre acaba en adjudicación.</dd></div></dl>` });
  };
  const ventanaEquipo = () => {
    const lista = () => h`${S.equipo.length ? h`<ul class="boe eq">${S.equipo.map(p => h`<li><span class="inicial">${iniciales(p.nombre)}</span><span><b>${p.nombre}</b><small>${p.user_id === S.yo.id ? 'Tú, ' + S.correo : ''}</small></span></li>`)}</ul>` : h`<p class="gris">No se ha podido leer el equipo.</p>`}<p class="nota">Salen todas las cuentas. Las crea el titular en Supabase, que les pone nombre en la tabla «perfiles» y decide quién edita. Cada persona puede cambiar su nombre desde el menú.</p>`;
    const leer = () => { if (!D.hidden) S.leerEquipo().then(() => S.pon(S.$('.v-cuerpo', v.el), lista()), () => { }); };
    const v = S.ventana({ clase: 'v-chica', titulo: 'Equipo', cuerpo: lista(), alCerrar: () => D.removeEventListener('visibilitychange', leer) }); D.addEventListener('visibilitychange', leer); leer();
  };
  const salir = async () => { if (S.paginas.mis.ocupada() && !await S.confirmar({ titulo: 'Hay cambios sin guardar', texto: 'Los últimos números de esta puja aún no se han guardado.', si: 'Salir igualmente', peligro: true })) return; saliendo = true; try { await A.salir(); } catch (e) { } location.reload(); };
  const cuenta = () => [{ t: 'Equipo', icono: 'equipo', hacer: ventanaEquipo }, { t: S.yo.nombre ? 'Cambiar mi nombre' : 'Poner mi nombre', icono: 'persona', hacer: () => S.pedirNombre() }, { t: 'De dónde salen los datos', icono: 'info', hacer: ventanaFuentes }, { t: 'Abrir la versión anterior', nota: 'Los mismos datos, con el diseño de antes', icono: 'deshacer', hacer: () => window.open('anterior.html', '_blank', 'noopener') }].concat(A.modo === 'local' ? [] : ['-', { t: 'Salir', icono: 'salir', hacer: salir }]);
  D.addEventListener('click', e => {
    const c = x => e.target.closest(x);
    if (c('[data-buscar]')) S.abrirBuscador(); else if (c('[data-cuenta]')) S.menu(c('[data-cuenta]'), cuenta(), { izq: true, titulo: S.yo.nombre || S.correo });
    else if (c('[data-mas-menu]')) S.menu(c('[data-mas-menu]'), [{ t: 'Pizarra', icono: 'pizarra', n: S.tocaAMi() || null, hacer: () => S.ir('pizarra') }, { t: 'Gastos', icono: 'gastos', hacer: () => S.ir('gastos') }, { t: 'Calendario', icono: 'calendario', hacer: () => S.ir('calendario') }, { t: 'Histórico', icono: 'historico', hacer: () => S.ir('historico') }, { t: 'Descartadas', icono: 'descartadas', n: S.listas.descartadas().length, hacer: () => S.ir('descartadas') }, '-'].concat(cuenta()));
  });
  D.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && arrancada) { e.preventDefault(); if (!S.ventanaArriba() || !S.ventanaArriba().el.classList.contains('v-busca')) S.abrirBuscador(); } });

  /* --- datos nuevos: se repinta sin mover la pantalla, y nunca debajo de una ventana ni mientras se escribe --- */
  let arrancada = false, saliendo = false, debe = 0, leido = 0;
  const escribiendo = () => /^(INPUT|TEXTAREA|SELECT)$/.test((D.activeElement || {}).tagName) || (D.activeElement || {}).isContentEditable;
  /* 1: solo se rehacen las listas, y así no se pierde el sitio en el mapa ni lo elegido; 2: la página entera */
  const repintar = n => {
    n = Math.max(n || 1, debe); if (S.ventanaArriba()) { debe = n; return; } debe = 0; pintarMenu(); if (/^mis-/.test(S.paginaRuta) || (n < 2 && escribiendo())) return;
    const y = scrollY, p = S.paginas[actual]; if (n < 2 && p.marcas) p.marcas(); else S.mostrar(S.paginaRuta, { quieto: true }); scrollTo(0, y);
  };
  S.on('sin-ventanas', () => { if (debe) repintar(); });
  S.on('datos', nuevo => { repintar(); if (nuevo) S.aviso('Hay datos nuevos del portal, leídos el ' + S.fechaHora(S.mio.generado), { icono: 'ok' }); });
  const alDia = () => { leido = Date.now(); S.refrescar().catch(() => { leido = 0; }); };
  D.addEventListener('visibilitychange', () => { if (arrancada && !D.hidden && Date.now() - leido > 3 * 6e4) alDia(); });
  window.addEventListener('online', () => { if (arrancada) alDia(); });
  /* Las cuentas atrás se repasan al cambiar la hora; los datos, cada media hora si la página sigue a la vista */
  let hora = Math.floor(Date.now() / 36e5); setInterval(() => { if (!arrancada || D.hidden) return; if (Date.now() - leido > 18e5) return alDia(); const n = Math.floor(Date.now() / 36e5); if (n !== hora) { hora = n; repintar(); } }, 60000);

  /* Al girar la tableta o cambiar el ancho de la ventana, el mapa de las listas pasa de ir al lado a ir en una ventana, o al revés */
  window.matchMedia('(min-width:1100px)').addEventListener('change', () => { if (arrancada) repintar(2); });

  /* Direcciones de la versión anterior (#sp_vista=revision&sp_sel=SUB-…) */
  const deAntes = r => { if (!/(^|&)sp_/.test(r)) return r; const p = new URLSearchParams(r), v = p.get('sp_vista') || '', sub = p.get('sp_sel'), inm = p.get('sp_inm'); if (v === 'mis' && inm) return 'mis-' + inm.split('_').slice(0, 2).join('--'); if (sub) return 'ficha-' + sub; return { revision: 'revision', descartada: 'descartadas', mis: 'mis', calendario: 'calendario', historico: 'historico' }[v] || 'subastas'; };

  /* --- entrada --- */
  const entrada = D.getElementById('entrada'), app = D.getElementById('app');
  const pedirClave = () => { app.hidden = true; entrada.hidden = false; D.title = 'Entrar, SeMá Deal Finder'; };
  const fallo = (e, otra) => { if (window.console) console.error(e); S.pon(S.$('#pagina'), h`<div class="vacio"><h3>No se han podido abrir los datos</h3><p>${navigator.onLine === false ? 'No hay conexión a internet.' : 'La base de datos no ha respondido: ' + String((e && e.message) || e).slice(0, 180)}</p><button type="button" class="b b-fuerte" data-otra-vez>Volver a intentarlo</button></div>`); S.$('[data-otra-vez]').addEventListener('click', () => { S.pon(S.$('#pagina'), h`<div class="cargando" role="status">${S.marcaSvg()}<span class="oculto">Abriendo las subastas</span></div>`); otra(); }); };
  const arrancar = async s => {
    entrada.hidden = true; app.hidden = false; window.SEMA_SESION = s; S.correo = s.email;
    try {
      /* «No es editor» puede ser que la consulta haya fallado: se comprueba otra vez antes de dejarlo en solo consulta */
      S.editor = !!s.editor; if (!S.editor && A.cliente) { const r = await A.cliente.from('editores').select('user_id').eq('user_id', s.id).maybeSingle(); if (r.error) throw new Error(r.error.message); S.editor = !!r.data; } s.editor = S.editor;
      await S.cargar();
    } catch (e) { return fallo(e, () => arrancar(s)); }
    arrancada = true; leido = Date.now(); D.body.classList.add('listo'); D.body.classList.toggle('solo-mira', !S.editor);
    const r = deAntes(decodeURIComponent((location.hash || '').replace(/^#/, ''))), p = r.split('-')[0], pag = S.paginas[p] ? r : p === 'ficha' ? 'subastas' : 'hoy'; S.paginaRuta = pag; try { history.replaceState({ sema: 0 }, '', location.pathname + '#' + pag); } catch (e) { }
    S.mostrar(pag, { primera: true }); if (r && !S.paginas[p]) S.abrirRuta(r); S.boeAlEntrar();
    if (S.faltan.length) S.aviso('No se han podido leer ' + S.faltan.join(', ') + '. Lo demás está al día', { icono: 'alerta', accion: 'Reintentar', ms: 15000, hacer: () => location.reload() });
  };
  S.$('form', entrada).addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target, b = S.$('button', f), m = S.$('[data-mal]', f); b.disabled = true; b.textContent = 'Entrando…'; m.hidden = true;
    try { const s = await A.entrar(f.email.value.trim(), f.clave.value); f.clave.value = ''; await arrancar(s); }
    catch (x) { m.textContent = /invalid/i.test(x.message) ? 'El correo o la contraseña no coinciden.' : /fetch|network|load failed/i.test(x.message) ? 'No hay conexión con la base de datos. Prueba otra vez.' : 'No se ha podido entrar: ' + x.message; m.hidden = false; f.clave.focus(); }
    b.disabled = false; b.textContent = 'Entrar';
  });
  if (A.cliente) A.cliente.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT' && arrancada && !saliendo) location.reload(); });
  A.sesion().then(s => s ? arrancar(s) : pedirClave(), () => pedirClave());
})(window.S);
