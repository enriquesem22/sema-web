/* Pizarra: el plan dibujado por fases, qué toca ahora, quién lo hace y qué está parado. Las cuentas, en plan.js. */
(function (S) {
  'use strict';
  const h = S.h, D = document, EST = Object.fromEntries(S.ESTADOS_PASO), ICO = { en_marcha: 'reloj', esperando: 'parar' };
  let el = null, id = null, alMedir = null;
  const medio = d => d + 'T12:00:00', on = (v, q, ev, f) => S.$$(q, v.el || v).forEach(x => x.addEventListener(ev, f));

  /* ---------- piezas ---------- */
  const casilla = x => {
    const ok = x.estado === 'hecho';
    return S.puedeMarcar(x) ? h`<button type="button" class="pz-ok" data-hecho="${x.id}" aria-pressed="${ok}" aria-label="${ok ? 'Volver a abrir' : 'Dar por hecho'}: ${x.titulo}" title="${ok ? 'Volver a abrir' : 'Dar por hecho'}"><i>${ok ? S.i('ok') : ''}</i></button>` : h`<span class="pz-ok fijo"><i>${ok ? S.i('ok') : ''}</i><span class="oculto">${ok ? 'Hecho' : 'Sin hacer'}</span></span>`;
  };
  const persona = (x, urge) => { const q = S.quien(x); return q ? h`<span class="pz-q">${S.i('persona')}${S.esMio(x) ? q + ' (tú)' : q}</span>` : h`<span class="pz-q${urge ? ' pasa' : ''}">${S.i('persona')}Sin asignar</span>`; };
  const comoVa = t => t.vencido ? h`<span class="pasa">Tenía que estar ${S.fechaPaso(t.x.fecha)}</span>` : t.parado ? h`<span class="pasa">Lleva ${S.varios(t.dias, 'día parado', 'días parado')}</span>` : t.x.fecha ? h`<span>Para ${S.fechaPaso(t.x.fecha)}</span>` : h`<span class="gris">Sin fecha</span>`;
  const estado = x => ICO[x.estado] ? h`<span class="est">${S.i(ICO[x.estado])}${EST[x.estado]}</span>` : '';

  /* Fila de «Ahora toca», aquí y en Hoy */
  const filaToca = (t, conPizarra) => t.tipo === 'precio'
    ? h`<li class="tc parado"><span class="pz-ok fijo"><i>${S.i('bajar')}</i></span><div class="tc-t"><button type="button" data-precios="${t.f.id}"><b>Bajar el precio a ${S.eur(t.pr.toca.precio)}</b></button><small>${conPizarra ? t.z.titulo + ', ' : ''}${t.f.titulo}</small></div><div class="tc-c"><span class="pasa">Tocaba ${S.fechaPaso(t.pr.toca.fecha)}</span></div>${S.editor ? h`<button type="button" class="b" data-bajado="${t.f.id}" data-n="${t.pr.toca.n}">Ya está cambiado</button>` : ''}</li>`
    : h`<li class="tc${t.parado ? ' parado' : ''}">${casilla(t.x)}<div class="tc-t"><button type="button" data-paso="${t.x.id}"><b>${t.x.titulo}</b></button><small>${conPizarra ? t.z.titulo + ', ' : ''}${t.f.titulo}</small></div><div class="tc-c">${comoVa(t)}${estado(t.x)}</div>${!t.x.responsable && !t.x.responsable_texto && S.editor ? h`<button type="button" class="b" data-paso="${t.x.id}">${S.i('persona')}Asignar</button>` : persona(t.x, true)}</li>`;

  const bloquePrecios = f => {
    if (!f.precios) return ''; const p = S.planPrecios(f.precios);
    if (!p) return h`<button type="button" class="pz-pr" data-precios="${f.id}"><b>Plan de precios</b><span class="${f.abierta ? 'pasa' : 'gris'}">Falta ${f.precios.entrada > 0 ? 'la fecha de salida' : 'el precio de entrada'}</span></button>`;
    const linea = !p.haSalido ? 'Sale ' + S.fechaPaso(p.actual.fecha) : p.toca ? null : p.sigue ? 'Baja a ' + S.eur(p.sigue.precio) + ' ' + S.fechaPaso(p.sigue.fecha) : 'No hay más bajadas previstas';
    return h`<button type="button" class="pz-pr" data-precios="${f.id}"><span>${p.haSalido ? 'Precio de ahora' : 'Precio de entrada'}</span><b class="cif">${S.eur(p.actual.precio)}</b>${p.haSalido && !f.abierta ? h`<span class="pasa">La fecha de salida ya ha pasado y esta fase no ha empezado</span>` : linea ? h`<span>${linea}</span>` : h`<span class="pasa">Tocaba bajar a ${S.eur(p.toca.precio)} ${S.fechaPaso(p.toca.fecha)}</span>`}</button>`;
  };
  const paso = (x, toca) => {
    const t = toca.get(x.id);
    return h`<li class="pz-p ${x.estado}${t ? ' toca' : ''}${t && t.parado ? ' parado' : ''}" data-x="${x.id}" ${S.editor ? S.crudo('draggable="true"') : ''}>${casilla(x)}<div><button type="button" class="pz-pt" data-paso="${x.id}">${x.titulo}</button><p class="pz-m">${x.estado === 'hecho' ? h`<span>${S.quien(x) || (x.hecho_por ? S.quien({ responsable: x.hecho_por }) : 'Hecho')}, ${S.hace(x.hecho_en)}</span>` : h`${persona(x, !!t)}${t ? comoVa(t) : x.fecha ? h`<span>Para ${S.fechaPaso(x.fecha)}</span>` : ''}${estado(x)}`}</p></div></li>`;
  };
  const fase = (f, toca) => {
    const n = f.pasos.length, k = f.pasos.filter(x => x.estado === 'hecho').length, faltan = f.antes.filter(x => !x.hecha);
    return h`<article class="pz-f ${f.hecha ? 'hecha' : f.abierta ? 'abierta' : 'espera'}" data-f="${f.id}" aria-labelledby="t${f.id}"><header><h3 id="t${f.id}">${f.titulo}</h3><span class="cif gris" title="${k} de ${n} pasos hechos">${n ? k + '/' + n : ''}</span>${S.editor ? h`<button type="button" class="b-ico" data-menu-fase="${f.id}" aria-haspopup="menu" aria-label="Cambiar la fase ${f.titulo}">${S.i('puntos')}</button>` : ''}</header>
      ${n ? h`<div class="pz-s" aria-hidden="true">${f.pasos.map(x => h`<i class="${x.estado}${toca.has(x.id) ? ' toca' : ''}"></i>`)}</div>` : ''}${faltan.length ? h`<p class="pz-e">Empieza cuando acabe ${faltan.map((x, i) => (i ? (i === faltan.length - 1 ? ' y ' : ', ') : '') + '«' + x.titulo + '»')}</p>` : ''}
      ${bloquePrecios(f)}<ul>${f.pasos.map(x => paso(x, toca))}</ul>${!n && !S.editor ? h`<p class="gris pz-v">Sin pasos todavía.</p>` : ''}
      ${S.editor ? h`<form class="pz-n" data-nuevo="${f.id}"><input class="in" name="t" maxlength="200" placeholder="Añadir un paso" aria-label="Añadir un paso a ${f.titulo}" autocomplete="off" enterkeyhint="done"><button type="submit" class="b-ico" aria-label="Añadir el paso">${S.i('acercar')}</button></form>` : ''}</article>`;
  };

  /* ---------- la página ---------- */
  const elegida = arg => { const zs = S.pizarras(); return (arg && S.pizarra(arg)) || zs.find(z => z.id === S.memoria.ver('pizarra')) || zs[0] || null; };
  const pintar = () => {
    if (!el || !el.isConnected) return; const zs = S.pizarras(), z = elegida(id);
    /* Al repintar no se pierde lo que se estaba escribiendo ni el sitio */
    const a = D.activeElement, foco = a && el.contains(a) && a.closest('[data-nuevo]') ? a.closest('[data-nuevo]').dataset.nuevo : null, escrito = new Map(S.$$('[data-nuevo]', el).map(f => [f.dataset.nuevo, f.t.value])), vieja = S.$('.pz', el), x0 = vieja ? vieja.scrollLeft : 0;
    if (!z) {
      S.pon(el, h`<header class="cab"><div class="cab-t"><h1>Pizarra</h1></div></header><div class="vacio"><h3>${S.editor ? 'Empieza tu primera pizarra' : 'No tienes ninguna pizarra'}</h3><p>${S.editor ? 'Dibuja un plan por fases, pon quién hace cada paso y para cuándo, y aquí verás qué toca y qué se ha quedado parado.' : 'Saldrán aquí las que compartan contigo.'}</p>${S.editor ? h`<button type="button" class="b b-fuerte" data-nueva>Crear una pizarra</button>` : ''}</div>`); return;
    }
    const ts = S.tocaAhora(z), toca = new Map(ts.filter(t => t.x).map(t => [t.x.id, t])), n = z.pasos.length, parados = ts.filter(t => t.parado).length, solos = z.pasos.filter(x => x.estado !== 'hecho' && !S.quien(x)).length;
    S.pon(el, h`${zs.length > 1 ? h`<nav class="chips pz-zs" aria-label="Pizarras">${zs.map(y => h`<a class="chip" href="#pizarra-${y.id}" data-ir="pizarra-${y.id}" ${y.id === z.id ? S.crudo('aria-current="true"') : ''}>${y.titulo}</a>`)}</nav>` : ''}
      <header class="cab"><div class="cab-t"><h1>${z.titulo}</h1>${z.objetivo ? h`<p>${z.objetivo}</p>` : ''}</div>${S.editor ? h`<div class="cab-b"><button type="button" class="b" data-personas>${S.i('equipo')}Quién la ve</button><button type="button" class="b" data-nueva-fase>${S.i('acercar')}Añadir fase</button><button type="button" class="b-ico con" data-menu-pizarra aria-haspopup="menu" aria-label="Más opciones de la pizarra">${S.i('puntos')}</button></div>` : ''}</header>
      ${z.archivada ? h`<p class="fi-ojo info">${S.i('archivo')}<span>Esta pizarra está archivada. <button type="button" class="b-texto" data-recuperar="${z.id}">Recuperarla</button></span></p>` : ''}
      ${ts.length ? h`<section class="sec pz-a"><div class="sec-c"><h2>Ahora toca</h2>${parados ? h`<p class="pasa">${parados === 1 ? 'Hay algo parado' : 'Hay ' + parados + ' cosas paradas'}</p>` : ''}</div><ul class="tcs">${ts.map(t => filaToca(t))}</ul></section>` : n && z.hechos === n ? h`<div class="vacio"><h3>Está todo hecho</h3><p>${S.editor ? 'Puedes archivar la pizarra o añadir otra fase.' : 'No queda ningún paso por hacer.'}</p></div>` : ''}
      <section class="sec"><div class="sec-c"><h2>El plan</h2>${n ? h`<p>${z.hechos} de ${S.varios(n, 'paso hecho', 'pasos hechos')}${solos ? ', ' + S.num(solos) + ' sin asignar' : ''}</p>` : ''}</div>${z.fases.length ? h`<div class="pz" tabindex="0" role="group" aria-label="Fases del plan"><div class="pz-d"><svg class="pz-l" aria-hidden="true"></svg>${z.columnas.map(c => h`<div class="pz-c">${c.map(f => fase(f, toca))}</div>`)}</div></div>` : h`<div class="vacio"><h3>Todavía no hay fases</h3><p>Una fase agrupa los pasos que van seguidos, como «Preparar la venta».</p>${S.editor ? h`<button type="button" class="b b-fuerte" data-nueva-fase>Añadir la primera fase</button>` : ''}</div>`}</section>`);
    S.$$('[data-nuevo]', el).forEach(f => { if (escrito.get(f.dataset.nuevo)) f.t.value = escrito.get(f.dataset.nuevo); if (f.dataset.nuevo === foco) f.t.focus({ preventScroll: true }); });
    const pz = S.$('.pz', el); if (pz) { pz.scrollLeft = x0; if (alMedir) alMedir.disconnect(); alMedir = new ResizeObserver(() => lineas(z)); alMedir.observe(S.$('.pz-d', pz)); lineas(z); }
  };
  /* Flechas entre fases: del borde de la que acaba al de la que empieza */
  const lineas = z => {
    const d = S.$('.pz-d', el), svg = d && S.$('.pz-l', d); if (!svg) return; if (S.movil()) { svg.innerHTML = ''; return; }
    const r0 = d.getBoundingClientRect(), caja = f => { const r = S.$('[data-f="' + f.id + '"]', d).getBoundingClientRect(); return { x: r.left - r0.left, y: r.top - r0.top + 28, w: r.width }; };
    svg.setAttribute('width', d.scrollWidth); svg.setAttribute('height', d.scrollHeight); let t = '';
    z.fases.forEach(f => f.antes.forEach(a => {
      if (a.nivel >= f.nivel) return; const p = caja(a), q = caja(f), x1 = p.x + p.w, x2 = q.x - 7, m = q.x - 22;
      t += '<path class="' + (a.hecha ? 'ok' : '') + '" d="M' + x1 + ' ' + p.y + 'H' + m + 'V' + q.y + 'H' + x2 + '"/><path class="pu' + (a.hecha ? ' ok' : '') + '" d="M' + (x2 - 1) + ' ' + (q.y - 5) + 'l7 5-7 5z"/>';
    })); svg.innerHTML = t;
  };

  S.paginas.pizarra = {
    t: 'Pizarra',
    pintar(m, arg) {
      el = m; id = arg; const z = elegida(arg); if (z && !z.archivada) S.memoria.poner('pizarra', z.id); pintar();
      m.addEventListener('submit', e => { const f = e.target.closest('[data-nuevo]'); if (!f) return; e.preventDefault(); const t = f.t.value.trim(); if (!t) return; f.t.value = ''; const z = elegida(id), g = z.fases.find(x => x.id === f.dataset.nuevo); S.pizarraCrear('pasos', { pizarra_id: z.id, fase_id: g.id, titulo: t, orden: g.pasos.length ? g.pasos[g.pasos.length - 1].orden + 1 : 0 }).then(x => { if (!x) { const o = S.$('[data-nuevo="' + g.id + '"]', el); if (o && !o.t.value) o.t.value = t; } }); });
      m.addEventListener('click', e => {
        const c = q => e.target.closest(q), z = elegida(id); if (c('[data-nueva]')) return ventanaPizarra(); if (!z) return;
        if (c('[data-personas]')) ventanaPersonas(z.id); else if (c('[data-nueva-fase]')) ventanaFase(z); else if (c('[data-menu-pizarra]')) menuPizarra(c('[data-menu-pizarra]'), z); else if (c('[data-menu-fase]')) menuFase(c('[data-menu-fase]'), z, z.fases.find(f => f.id === c('[data-menu-fase]').dataset.menuFase));
        else if (c('[data-recuperar]')) S.pizarraCambiar('pizarras', z.id, { archivada: false });
      });
      if (S.editor) arrastrar(m);
    },
    marcas() { }, pizarra() { pintar(); }, salir() { if (alMedir) alMedir.disconnect(); el = null; }
  };

  /* En Hoy: lo que toca de todas las pizarras (quien no edita, solo lo suyo) */
  S.tocaHoy = () => {
    const ts = S.tocaEnTotal(); if (!ts.length) return ''; const n = S.movil() ? 3 : 4, zs = new Set(ts.map(t => t.z.id)), parados = ts.filter(t => t.parado).length;
    return h`<div class="sec-c"><h2>${S.editor ? 'Lo que toca del plan' : 'Lo que te toca'}</h2>${parados ? h`<p class="pasa">${parados === 1 ? 'Hay algo parado' : 'Hay ' + parados + ' cosas paradas'}</p>` : ''}<a class="b-texto" href="#pizarra" data-ir="pizarra">${ts.length > n ? 'Ver ' + (ts.length === n + 1 ? 'la que falta' : 'las ' + (ts.length - n) + ' que faltan') : 'Ver la pizarra'}</a></div><ul class="tcs">${ts.slice(0, n).map(t => filaToca(t, zs.size > 1))}</ul>`;
  };

  /* ---------- acciones que valen en cualquier página ---------- */
  D.addEventListener('click', e => {
    const c = q => e.target.closest(q), b = c('[data-hecho]');
    if (b) { const x = S.pasoSuelto(b.dataset.hecho); if (!x) return; const antes = x.estado, nuevo = antes === 'hecho' ? 'pendiente' : 'hecho'; S.pizarraCambiar('pasos', x.id, { estado: nuevo }).then(r => { if (r) S.aviso(nuevo === 'hecho' ? 'Paso hecho' : 'Paso abierto otra vez', { accion: 'Deshacer', hacer: () => S.pizarraCambiar('pasos', x.id, { estado: antes }) }); }); return; }
    if (c('[data-paso]')) return ventanaPaso(c('[data-paso]').dataset.paso); if (c('[data-precios]')) return ventanaPrecios(c('[data-precios]').dataset.precios);
    const j = c('[data-bajado]'); if (j) bajado(j.dataset.bajado, +j.dataset.n);
  });
  const laFase = f => { for (const z of S.pizarras().concat(S.pizarrasArchivadas().map(p => S.pizarra(p.id)))) { const x = z.fases.find(y => y.id === f); if (x) return { z, f: x }; } return null; };
  const bajado = (f, n) => { const x = laFase(f); if (!x) return; const antes = x.f.precios; S.pizarraCambiar('fases', f, { precios: Object.assign({}, antes, { aplicadas: n }) }).then(r => { if (r) S.aviso('Precio cambiado', { accion: 'Deshacer', hacer: () => S.pizarraCambiar('fases', f, { precios: antes }) }); }); };
  /* Reparte los números de orden de una fase y guarda solo los que cambian */
  const ordenar = (faseId, ids, extra) => Promise.all(ids.map((x, i) => { const p = S.pasoSuelto(x), c = {}; if (p.orden !== i) c.orden = i; if (p.fase_id !== faseId) c.fase_id = faseId; if (extra && extra.id === x) Object.assign(c, extra.c); return Object.keys(c).length ? S.pizarraCambiar('pasos', x, c) : p; }));

  /* Arrastrar pasos, con ratón. En el móvil y con el teclado se mueven desde la ventana del paso */
  const arrastrar = m => {
    let quien = null; const quitar = () => S.$$('.pz-aqui', m).forEach(x => x.classList.remove('pz-aqui')), sitio = e => { const f = e.target.closest('.pz-f'); if (!f) return null; const li = S.$$('.pz-p', f).find(x => { const r = x.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; }); return { f, li }; };
    m.addEventListener('dragstart', e => { const li = e.target.closest && e.target.closest('.pz-p'); if (!li) return; quien = li.dataset.x; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', S.pasoSuelto(quien).titulo); });
    m.addEventListener('dragover', e => { if (!quien) return; const s = sitio(e); if (!s) return; e.preventDefault(); quitar(); (s.li || S.$('.pz-n', s.f)).classList.add('pz-aqui'); });
    m.addEventListener('dragend', () => { quien = null; quitar(); });
    m.addEventListener('drop', e => { const s = quien && sitio(e); if (!s) return; e.preventDefault(); quitar(); const ids = S.$$('.pz-p', s.f).map(x => x.dataset.x), antes = s.li && s.li.dataset.x; if (antes === quien) return; const xs = ids.filter(x => x !== quien); xs.splice(antes ? xs.indexOf(antes) : xs.length, 0, quien); ordenar(s.f.dataset.f, xs); quien = null; });
  };

  /* ---------- ventanas ---------- */
  /* Formulario en una ventana: guarda, enseña el fallo si lo hay y se cierra */
  const formulario = (o, leer) => {
    const idf = 'f' + Date.now().toString(36), v = S.ventana({ clase: o.clase || 'v-chica', titulo: o.titulo, cuerpo: h`<form id="${idf}" class="pz-form" novalidate>${o.cuerpo}<p class="pasa" data-mal role="alert" hidden></p></form>`, pie: h`${o.izq || ''}<button type="button" class="b" data-cerrar>Cancelar</button><button type="submit" form="${idf}" class="b b-fuerte">${o.si || 'Guardar'}</button>` });
    const f = S.$('form', v.el), mal = S.$('[data-mal]', f);
    f.addEventListener('submit', async e => { e.preventDefault(); const b = S.$('.v-pie .b-fuerte', v.el); mal.hidden = true; let r; try { r = leer(f); } catch (x) { mal.textContent = x.message; mal.hidden = false; return; } b.disabled = true; const ok = await r(); b.disabled = false; if (ok) v.cerrar(); });
    return { v, f };
  };
  const obligado = (t, que) => { t = t.trim().replace(/\s+/g, ' '); if (!t) throw new Error(que); return t; };

  const ventanaPizarra = z => formulario({
    titulo: z ? 'Cambiar la pizarra' : 'Nueva pizarra', si: z ? 'Guardar' : 'Crear',
    cuerpo: h`<label class="campo"><span>Nombre</span><input class="in" name="t" maxlength="120" value="${z ? z.titulo : ''}" autofocus></label><label class="campo"><span>Para qué</span><textarea class="in" name="o" rows="3" maxlength="2000">${z ? z.objetivo : ''}</textarea></label>${z ? '' : h`<p class="nota">Al crearla solo la ves tú. Después eliges a quién enseñársela.</p>`}`
  }, f => { const c = { titulo: obligado(f.t.value, 'Ponle un nombre'), objetivo: f.o.value.trim() }; return async () => { if (z) return S.pizarraCambiar('pizarras', z.id, c); const x = await S.pizarraCrear('pizarras', c); if (x) setTimeout(() => S.ir('pizarra-' + x.id), 0); return x; }; });

  const ventanaFase = (z, f) => {
    const no = f ? S.fasesDetras(z, f.id) : new Set(), ops = z.fases.filter(x => !no.has(x.id)), ult = z.fases[z.fases.length - 1], tras = f ? f.antes.map(x => x.id) : ult ? [ult.id] : [];
    formulario({
      titulo: f ? 'Cambiar la fase' : 'Nueva fase', si: f ? 'Guardar' : 'Añadir',
      cuerpo: h`<label class="campo"><span>Nombre</span><input class="in" name="t" maxlength="120" value="${f ? f.titulo : ''}" autofocus></label>${ops.length ? h`<fieldset class="campo pz-tras"><legend class="leyenda">Empieza cuando acabe</legend>${ops.map(x => h`<label><input type="checkbox" class="marca" name="tras" value="${x.id}" ${tras.includes(x.id) ? S.crudo('checked') : ''}><span>${x.titulo}</span></label>`)}</fieldset><p class="nota">Sin marcar ninguna, empieza desde el principio. Dos fases que esperan a la misma van en paralelo.</p>` : ''}`
    }, g => { const c = { titulo: obligado(g.t.value, 'Ponle un nombre a la fase'), tras: S.$$('[name=tras]:checked', g).map(x => x.value) }; return () => f ? S.pizarraCambiar('fases', f.id, c) : S.pizarraCrear('fases', Object.assign({ pizarra_id: z.id, orden: ult ? ult.orden + 1 : 0 }, c)); });
  };

  const menuPizarra = (b, z) => { const ar = S.pizarrasArchivadas(); S.menu(b, [{ t: 'Cambiar nombre y objetivo', icono: 'lapiz', hacer: () => ventanaPizarra(z) }, { t: 'Nueva pizarra', icono: 'acercar', hacer: () => ventanaPizarra() }, z.archivada ? { t: 'Recuperarla', icono: 'deshacer', hacer: () => S.pizarraCambiar('pizarras', z.id, { archivada: false }) } : { t: 'Archivar', icono: 'archivo', hacer: async () => { if (await S.pizarraCambiar('pizarras', z.id, { archivada: true })) { S.ir('pizarra', { reemplazar: true }); S.aviso('Pizarra archivada', { accion: 'Deshacer', hacer: () => S.pizarraCambiar('pizarras', z.id, { archivada: false }) }); } } }].concat(ar.length ? ['-'].concat(ar.map(p => ({ t: p.titulo, nota: 'Archivada', icono: 'archivo', hacer: () => S.ir('pizarra-' + p.id) }))) : []), { titulo: z.titulo }); };
  const menuFase = (b, z, f) => {
    const hs = z.columnas.find(c => c.includes(f)), i = hs.indexOf(f), cambia = j => { const xs = hs.slice(); xs.splice(j, 0, xs.splice(i, 1)[0]); const os = hs.map(x => x.orden).sort((a, c) => a - c); xs.forEach((x, k) => { const o = os[0] + k; if (x.orden !== o) S.pizarraCambiar('fases', x.id, { orden: o }); }); };
    S.menu(b, [{ t: 'Cambiar la fase', icono: 'lapiz', hacer: () => ventanaFase(z, f) }, { t: 'Plan de precios', icono: 'historico', hacer: () => ventanaPrecios(f.id) }].concat(i > 0 ? [{ t: 'Subir', icono: 'subir', hacer: () => cambia(i - 1) }] : [], i < hs.length - 1 ? [{ t: 'Bajar', icono: 'bajar', hacer: () => cambia(i + 1) }] : [], ['-', { t: 'Borrar la fase', icono: 'descartadas', hacer: async () => { const n = f.pasos.length; if (!n || await S.confirmar({ titulo: 'Borrar «' + f.titulo + '»', texto: (n === 1 ? 'Se borra también su paso' : 'Se borran también sus ' + n + ' pasos') + ', y no se puede deshacer.', si: 'Borrar', peligro: true })) S.pizarraBorrar('fases', { id: f.id }); } }]), { titulo: f.titulo });
  };

  /* Quién ve la pizarra. A quien tiene pasos sin hacer no se le puede quitar: dejaría de verlos */
  const ventanaPersonas = zid => {
    const lista = () => { const z = S.pizarra(zid), xs = S.equipo.filter(p => p.user_id !== S.yo.id); return h`<ul class="pz-per"><li><label><input type="checkbox" class="marca" checked disabled><span><b>${S.yo.nombre || S.correo} (tú)</b><small>Quien puede editar ve todas las pizarras</small></span></label></li>${xs.map(p => { const n = z.pasos.filter(x => x.responsable === p.user_id && x.estado !== 'hecho').length; return h`<li><label><input type="checkbox" class="marca" value="${p.user_id}" ${z.personas.includes(p.user_id) ? S.crudo('checked') : ''} ${n && z.personas.includes(p.user_id) ? S.crudo('disabled') : ''}><span><b>${p.nombre}</b>${n ? h`<small>Tiene ${S.varios(n, 'paso', 'pasos')} por hacer</small>` : ''}</span></label></li>`; })}</ul>`; };
    const v = S.ventana({ clase: 'v-chica', titulo: 'Quién la ve', cuerpo: h`<p class="nota">Solo las personas marcadas ven esta pizarra, entera. Cada una puede marcar sus propios pasos; lo demás lo cambia quien puede editar.</p><div data-l>${lista()}</div>`, pie: h`<button type="button" class="b b-fuerte" data-cerrar>Listo</button>`, alCerrar: () => S.off('pizarra', pon) });
    const pon = () => S.pon(S.$('[data-l]', v.el), lista()); S.on('pizarra', pon);
    v.el.addEventListener('change', e => { const i = e.target.closest('input[value]'); if (!i) return; i.disabled = true; const q = { pizarra_id: zid, user_id: i.value }; if (i.checked) S.pizarraCrear('personas', q); else S.pizarraBorrar('personas', q); });
    S.leerEquipo().then(pon, () => { });
  };

  const ventanaPaso = pid => {
    const x = S.pasoSuelto(pid); if (!x) return; const z = S.pizarra(x.pizarra_id), f = z.fases.find(y => y.id === x.fase_id), ed = S.editor, puede = S.puedeMarcar(x), gente = S.equipo.length ? S.equipo : S.yo.id ? [{ user_id: S.yo.id, nombre: S.yo.nombre || 'Tú' }] : [];
    const pie = h`<p class="nota">${x.estado === 'hecho' ? 'Hecho el ' + S.fecha(x.hecho_en) + (x.hecho_por ? ', lo marcó ' + S.quien({ responsable: x.hecho_por }) : '') : 'Último movimiento, ' + S.hace(x.movido)}.</p>`;
    if (!puede) return S.ventana({ clase: 'v-chica', titulo: x.titulo, cuerpo: h`<dl class="fi-tx fu"><div><dt>Fase</dt><dd>${f.titulo}</dd></div><div><dt>Quién</dt><dd>${S.quien(x) || 'Sin asignar'}</dd></div><div><dt>Para cuándo</dt><dd>${x.fecha ? S.fechaLarga(medio(x.fecha)) : 'Sin fecha'}</dd></div><div><dt>Cómo va</dt><dd>${EST[x.estado]}</dd></div>${x.nota ? h`<div><dt>Nota</dt><dd class="pz-nota">${x.nota}</dd></div>` : ''}</dl>${pie}` });
    const { v, f: fo } = formulario({
      clase: 'v-paso', titulo: ed ? 'Paso' : x.titulo, izq: ed ? h`<button type="button" class="b izq" data-borrar>Borrar</button>` : '',
      cuerpo: h`${ed ? h`<label class="campo"><span>Qué hay que hacer</span><input class="in" name="t" maxlength="200" value="${x.titulo}"></label>
        <div class="pz-2"><label class="campo"><span>Quién</span><select class="in" name="q"><option value="">Sin asignar</option>${gente.map(p => h`<option value="${p.user_id}" ${x.responsable === p.user_id ? S.crudo('selected') : ''}>${p.nombre}</option>`)}<option value="otra" ${x.responsable_texto ? S.crudo('selected') : ''}>Alguien sin cuenta…</option></select></label><label class="campo"><span>Para cuándo</span><input class="in" type="date" name="d" value="${x.fecha || ''}"></label></div>
        <label class="campo" data-otra ${x.responsable_texto ? '' : S.crudo('hidden')}><span>Nombre</span><input class="in" name="qt" maxlength="60" value="${x.responsable_texto || ''}" placeholder="Por ejemplo, la notaría"></label><p class="fi-ojo info" data-vera hidden>${S.i('ver')}<span></span></p>` : ''}
        <fieldset class="campo"><legend class="leyenda">Cómo va</legend><div class="pz-es">${S.ESTADOS_PASO.map(([k, t]) => h`<label class="chip"><input type="radio" name="e" value="${k}" ${x.estado === k ? S.crudo('checked') : ''}>${t}</label>`)}</div></fieldset>
        <label class="campo"><span>Nota</span><textarea class="in" name="n" rows="4" maxlength="5000" placeholder="Qué se ha hablado, qué falta o a qué se espera">${x.nota}</textarea></label>
        ${ed ? h`<div class="pz-2"><label class="campo"><span>Fase</span><select class="in" name="f">${z.fases.map(y => h`<option value="${y.id}" ${y.id === f.id ? S.crudo('selected') : ''}>${y.titulo}</option>`)}</select></label><label class="campo"><span>Va</span><select class="in" name="p"></select></label></div>` : ''}${pie}`
    }, g => {
      const c = { estado: g.e.value, nota: g.n.value.trim() };
      if (ed) { const q = g.q.value; Object.assign(c, { titulo: obligado(g.t.value, 'Escribe qué hay que hacer'), fecha: g.d.value || null, responsable: q && q !== 'otra' ? q : null, responsable_texto: q === 'otra' ? obligado(g.qt.value, 'Escribe el nombre de esa persona') : null }); }
      Object.keys(c).forEach(k => { if (c[k] === x[k]) delete c[k]; });
      return async () => {
        if (!ed) return Object.keys(c).length ? S.pizarraCambiar('pasos', pid, c) : true; const y = z.fases.find(a => a.id === g.f.value), xs = y.pasos.map(a => a.id).filter(a => a !== pid), tras = g.p.value; xs.splice(tras ? xs.indexOf(tras) + 1 : 0, 0, pid);
        const mueve = y.id !== f.id || xs.some((a, i) => a !== f.pasos[i].id); if (!mueve) return Object.keys(c).length ? S.pizarraCambiar('pasos', pid, c) : true; return (await ordenar(y.id, xs, { id: pid, c })).every(Boolean);
      };
    });
    if (!ed) return;
    const posiciones = () => { const y = z.fases.find(a => a.id === fo.f.value), xs = y.pasos.filter(a => a.id !== pid), i = y.id === f.id ? f.pasos.findIndex(a => a.id === pid) : xs.length; S.pon(fo.p, h`<option value="">El primero</option>${xs.map((a, k) => h`<option value="${a.id}" ${k === i - 1 ? S.crudo('selected') : ''}>Después de «${a.titulo.length > 40 ? a.titulo.slice(0, 38) + '…' : a.titulo}»</option>`)}`); }; posiciones();
    const quien = () => { const q = fo.q.value; S.$('[data-otra]', fo).hidden = q !== 'otra'; const p = gente.find(a => a.user_id === q), o = S.$('[data-vera]', fo); o.hidden = !p || p.user_id === S.yo.id || z.personas.includes(q); if (p) S.$('span', o).textContent = p.nombre + ' aún no ve esta pizarra. Al darle un paso podrá verla entera.'; };
    fo.f.addEventListener('change', posiciones); fo.q.addEventListener('change', () => { quien(); if (fo.q.value === 'otra') fo.qt.focus(); }); quien();
    S.$('[data-borrar]', v.el).addEventListener('click', async () => { if (await S.confirmar({ titulo: 'Borrar el paso', texto: '«' + x.titulo + '» se borra con su nota, y no se puede deshacer.', si: 'Borrar', peligro: true }) && await S.pizarraBorrar('pasos', { id: pid })) v.cerrar(); });
  };

  /* Precio de entrada y bajadas. Sin valores por defecto: el calendario sale solo de lo que se escribe */
  const ventanaPrecios = fid => {
    const q = laFase(fid); if (!q) return; const x = q.f.precios || {}, n = v => v == null ? '' : S.num(v), dec = v => v == null ? '' : String(v).replace('.', ',');
    const tabla = y => {
      const p = S.planPrecios(y); if (!p) return h`<p class="gris">Escribe el precio de entrada y la fecha de salida, y aquí saldrá el calendario.</p>`;
      const ul = p.filas[p.filas.length - 1]; return h`<div class="tabla-c"><table class="t"><thead><tr><th>Desde</th><th class="der">Precio</th><th class="der">Sobre la entrada</th></tr></thead><tbody>${p.filas.map(f => h`<tr class="${f === p.actual && p.haSalido ? 'pz-hoy' : ''}"><td>${S.fechaAnio(medio(f.fecha))}${f === p.actual && p.haSalido ? h`<small>Precio de ahora</small>` : p.toca && f.n > p.actual.n && f.n <= p.toca.n ? h`<small class="pasa">Sin cambiar</small>` : ''}</td><td class="der">${S.eur(f.precio)}</td><td class="der">${f.n ? '−' + S.pct((1 - f.precio / y.entrada) * 100, 1) : '—'}</td></tr>`)}</tbody></table></div>${p.filas.length === 1 ? h`<p class="nota">Sin bajadas: faltan cada cuánto se cambia y cuánto baja.</p>` : p.corta ? h`<p class="nota">Se enseñan las primeras ${ul.n} bajadas. Pon un precio mínimo para que el plan tenga final.</p>` : y.minimo > 0 ? h`<p class="nota">Llega al mínimo el ${S.fechaAnio(medio(ul.fecha))}.</p>` : ''}`;
    };
    if (!S.editor) return S.ventana({ clase: 'v-chica', titulo: 'Plan de precios', cuerpo: tabla(x) });
    const leer = g => { const y = { entrada: S.leerNum(g.entrada.value), desde: g.desde.value || null, cada: S.leerNum(g.cada.value), baja: S.leerNum(g.baja.value), unidad: g.unidad.value, minimo: S.leerNum(g.minimo.value) }; if (y.cada != null) y.cada = Math.round(y.cada); return y; };
    const { v, f: g } = formulario({
      clase: 'v-paso', titulo: 'Plan de precios', izq: q.f.precios ? h`<button type="button" class="b izq" data-quitar>Quitar</button>` : '',
      cuerpo: h`<div class="pz-2"><label class="campo"><span>Precio de entrada</span><span class="uni"><input class="in cif" name="entrada" inputmode="decimal" autocomplete="off" value="${n(x.entrada)}"><i>€</i></span></label><label class="campo"><span>Sale a la venta el</span><input class="in" type="date" name="desde" value="${x.desde || ''}"></label>
        <label class="campo"><span>Se cambia cada</span><span class="uni pz-dias"><input class="in cif" name="cada" inputmode="numeric" autocomplete="off" value="${n(x.cada)}"><i>días</i></span></label><div class="campo"><label for="${'b' + fid}">Cada vez baja</label><div class="pz-baja"><input class="in cif" id="${'b' + fid}" name="baja" inputmode="decimal" autocomplete="off" value="${x.unidad === 'eur' ? n(x.baja) : dec(x.baja)}"><select class="in" name="unidad" aria-label="En qué baja"><option value="pct">%</option><option value="eur" ${x.unidad === 'eur' ? S.crudo('selected') : ''}>€</option></select></div></div>
        <label class="campo"><span>Precio mínimo</span><span class="uni"><input class="in cif" name="minimo" inputmode="decimal" autocomplete="off" value="${n(x.minimo)}"><i>€</i></span></label></div><div data-tabla>${tabla(x)}</div>`
    }, g => {
      const y = leer(g); if (y.minimo > 0 && y.entrada > 0 && y.minimo > y.entrada) throw new Error('El precio mínimo no puede ser mayor que el de entrada'); if (y.baja > 0 && y.unidad === 'pct' && y.baja >= 100) throw new Error('La bajada tiene que ser menor del 100 %'); if (y.cada != null && y.cada < 1) throw new Error('Tiene que haber al menos un día entre bajadas'); if ([y.entrada, y.baja, y.minimo].some(a => a < 0)) throw new Error('Los importes no pueden ser negativos');
      /* Con otras cifras el calendario es otro, y vuelve a empezar desde el precio de entrada */
      y.aplicadas = Object.keys(y).every(k => (y[k] == null ? null : y[k]) === (x[k] == null ? (k === 'unidad' ? 'pct' : null) : x[k])) ? x.aplicadas || 0 : 0; return () => S.pizarraCambiar('fases', fid, { precios: y });
    });
    g.addEventListener('input', () => { const y = leer(g); y.aplicadas = x.aplicadas; S.pon(S.$('[data-tabla]', g), tabla(y)); });
    const b = S.$('[data-quitar]', v.el); if (b) b.addEventListener('click', async () => { if (await S.confirmar({ titulo: 'Quitar el plan de precios', texto: 'Se borran sus cifras y dejará de avisar de las bajadas.', si: 'Quitar', peligro: true }) && await S.pizarraCambiar('fases', fid, { precios: null })) v.cerrar(); });
  };
})(window.S);
