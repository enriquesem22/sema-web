/* Ventanas emergentes, avisos con «Deshacer», menús y direcciones (#pagina). El botón Atrás del móvil cierra la ventana. */
(function (S) {
  'use strict';
  const D = document, pila = []; let porVolver = 0, ignorar = 0, zona = null;

  const hist = (f, prof, ruta) => { try { history[f]({ sema: prof }, '', ruta ? '#' + ruta : '#' + (S.paginaRuta || 'hoy')); return true; } catch (e) { return false; } };
  const volver = n => { porVolver += n; setTimeout(() => { if (porVolver > 0) { const k = porVolver; porVolver = 0; ignorar++; setTimeout(() => { ignorar = 0; }, 400); try { history.go(-k); } catch (e) { ignorar = 0; } } }, 0); };

  /* o: { clase, titulo, etiqueta, cuerpo, pie, ruta, alCerrar, alAbrir, sinMarco } */
  S.ventana = o => {
    const el = D.createElement('dialog'); el.className = 'ventana ' + (o.clase || '');
    const idT = 'v' + Date.now().toString(36) + pila.length;
    S.pon(el, o.sinMarco ? o.cuerpo : S.h`<div class="v-marco"><header class="v-cab"><h2 id="${idT}">${o.titulo}</h2><button type="button" class="b-ico" data-cerrar aria-label="Cerrar">${S.i('cerrar')}</button></header><div class="v-cuerpo">${o.cuerpo}</div>${o.pie ? S.h`<footer class="v-pie">${o.pie}</footer>` : ''}</div>`);
    if (o.sinMarco) el.setAttribute('aria-label', o.etiqueta || o.titulo || ''); else el.setAttribute('aria-labelledby', idT);
    D.body.appendChild(el);
    const v = { el, o, cerrar(desdeAtras) {
      const i = pila.indexOf(v); if (i < 0) return;
      const fuera = pila.splice(i), conHist = fuera.filter(x => x.hist).length;
      fuera.reverse().forEach(x => { if (x.el.open) x.el.close(); if (x.o.alCerrar) x.o.alCerrar(); llevarAvisos(); x.el.remove(); });
      D.documentElement.classList.toggle('con-ventana', pila.length > 0); if (!pila.length) setTimeout(() => { if (!pila.length) S.emitir('sin-ventanas'); }, 0);
      if (!desdeAtras) { if (conHist) volver(conHist); else hist('replaceState', pila.length, (pila[pila.length - 1] || { o: {} }).o.ruta); }
    } };
    if (porVolver > 0) { porVolver--; v.hist = hist('replaceState', pila.length + 1, o.ruta); }
    else v.hist = o.sinHistorial ? (hist('replaceState', pila.length + 1, o.ruta), false) : hist('pushState', pila.length + 1, o.ruta);
    pila.push(v);
    el.addEventListener('cancel', e => { if (e.target !== el) return; e.preventDefault(); v.cerrar(); });
    let abajo = null; el.addEventListener('pointerdown', e => { abajo = e.target; });
    el.addEventListener('click', e => { if (e.target === el && abajo === el) return v.cerrar(); const c = e.target.closest('[data-cerrar]'); if (c && c.closest('dialog') === el) v.cerrar(); });
    el.tabIndex = -1; el.showModal(); if (!S.$('[autofocus]', el)) el.focus(); D.documentElement.classList.add('con-ventana'); llevarAvisos();
    if (o.alAbrir) o.alAbrir(v); S.cargarFotos(el);
    S.conTeclado(v); return v;
  };
  /* Si el contenido no cabe y no lleva nada que se pueda pulsar, se puede bajar con las flechas del teclado */
  S.conTeclado = v => { const cu = S.$('.v-cuerpo', v.el); if (!cu) return; if (cu.scrollHeight > cu.clientHeight + 2 && !S.$('a,button,input,select,textarea', cu)) cu.tabIndex = 0; else cu.removeAttribute('tabindex'); };
  S.ventanaArriba = () => pila[pila.length - 1] || null;
  /* Las teclas van a la ventana de arriba aunque el foco se haya quedado sin sitio */
  D.addEventListener('keydown', e => { const v = S.ventanaArriba(); if (v && v.tecla && !e.defaultPrevented && !e.ctrlKey && !e.metaKey && !/^(INPUT|SELECT|TEXTAREA|CANVAS)$/.test(e.target.tagName) && e.target.getAttribute('role') !== 'tab') v.tecla(e); });
  S.cerrarTodas = () => { if (pila.length) pila[0].cerrar(); };

  /* --- páginas --- */
  S.paginas = {};
  S.ir = (ruta, o) => {
    o = o || {}; const profundidad = pila.length; if (profundidad) S.cerrarTodas();
    if (porVolver > 0) { porVolver--; hist('replaceState', 0, ruta); } else hist(o.reemplazar ? 'replaceState' : 'pushState', 0, ruta);
    S.mostrar(ruta, o);
  };
  const porHash = () => (location.hash || '').replace(/^#/, '');
  window.addEventListener('popstate', e => {
    if (ignorar) { ignorar = 0; return; }
    const prof = (e.state && e.state.sema) || 0;
    if (pila.length > prof) { pila[prof].cerrar(true); if (pila.length || porHash() === S.paginaRuta) return; }
    const r = porHash(); if (r && r !== S.paginaRuta && S.paginas[r.split('-')[0]]) S.mostrar(r, { atras: true }); else if (r) S.abrirRuta(r);
  });
  /* --- avisos --- */
  const llevarAvisos = () => { if (!zona) { zona = S.nodo(S.h`<div class="avisos" role="status" aria-live="polite"></div>`); } const a = pila.length ? pila[pila.length - 1].el : D.body; if (zona.parentNode !== a) a.appendChild(zona); };
  S.aviso = (texto, o) => {
    o = o || {}; llevarAvisos(); while (zona.children.length > 1) zona.firstChild.remove();
    const n = S.nodo(S.h`<div class="aviso">${o.icono ? S.i(o.icono) : ''}<span>${texto}</span>${o.accion ? S.h`<button type="button">${o.accion}</button>` : ''}</div>`);
    const fuera = () => n.remove(); let t = setTimeout(fuera, o.ms || (o.accion ? 7000 : 4000));
    n.addEventListener('pointerenter', () => clearTimeout(t)); n.addEventListener('pointerleave', () => { t = setTimeout(fuera, 3000); });
    const b = S.$('button', n); if (b) b.addEventListener('click', () => { fuera(); o.hacer(); });
    zona.appendChild(n); return n;
  };

  /* --- preguntas --- */
  S.confirmar = o => new Promise(ok => {
    let r = false;
    const v = S.ventana({ clase: 'v-chica', titulo: o.titulo, cuerpo: S.h`<p>${o.texto}</p>`, pie: S.h`<button type="button" class="b" data-no>${o.no || 'Cancelar'}</button><button type="button" class="b ${o.peligro ? 'b-peligro' : 'b-fuerte'}" data-si>${o.si}</button>`, alCerrar: () => ok(r) });
    S.$('[data-si]', v.el).addEventListener('click', () => { r = true; v.cerrar(); }); S.$('[data-no]', v.el).addEventListener('click', () => v.cerrar()); S.$('[data-si]', v.el).focus();
  });

  /* --- formularios: guarda, enseña el fallo si lo hay y se cierra. leer(form) comprueba lo escrito y devuelve cómo guardarlo --- */
  S.formulario = (o, leer) => {
    const idf = 'f' + Date.now().toString(36), v = S.ventana({ clase: o.clase || 'v-chica', titulo: o.titulo, cuerpo: S.h`<form id="${idf}" class="pz-form" novalidate>${o.cuerpo}<p class="pasa" data-mal role="alert" hidden></p></form>`, pie: S.h`${o.izq || ''}<button type="button" class="b" data-cerrar>Cancelar</button><button type="submit" form="${idf}" class="b b-fuerte">${o.si || 'Guardar'}</button>` });
    const f = S.$('form', v.el), mal = S.$('[data-mal]', f);
    f.addEventListener('submit', async e => { e.preventDefault(); const b = S.$('.v-pie .b-fuerte', v.el); mal.hidden = true; let r; try { r = leer(f); } catch (x) { mal.textContent = x.message; mal.hidden = false; return; } b.disabled = true; const ok = await r(); b.disabled = false; if (ok) v.cerrar(); });
    return { v, f };
  };
  S.obligado = (t, que) => { t = t.trim().replace(/\s+/g, ' '); if (!t) throw new Error(que); return t; };

  /* --- menús: junto al botón en pantalla grande, desde abajo en el móvil. Tocar fuera los cierra: la ventana ocupa toda la
     pantalla, transparente, y lo que se ve es .menu, porque en el iPhone y el iPad el fondo de un <dialog> no avisa del toque --- */
  S.menu = (boton, ops, o) => {
    o = o || {};
    const v = S.ventana({ clase: 'v-menu', sinMarco: true, etiqueta: o.titulo || boton.getAttribute('aria-label') || boton.textContent, cuerpo: S.h`<div class="menu">${o.titulo ? S.h`<p class="menu-t">${o.titulo}</p>` : ''}${ops.map((x, i) => x === '-' ? S.crudo('<hr>') : S.h`<button type="button" data-n="${i}" class="${x.elegido ? 'elegido' : ''}" ${x.elegido ? S.crudo('aria-current="true"') : ''} ${x.no ? S.crudo('disabled') : ''}>${x.icono ? S.i(x.icono) : x.elegido !== undefined ? S.h`<span class="ico-hueco">${x.elegido ? S.i('ok') : ''}</span>` : ''}<span>${x.t}${x.nota ? S.h`<small>${x.nota}</small>` : ''}</span>${x.n != null ? S.h`<b class="cif">${S.num(x.n)}</b>` : ''}</button>`)}</div>` });
    boton.setAttribute('aria-expanded', 'true'); const fin = v.o.alCerrar; v.o.alCerrar = () => { boton.setAttribute('aria-expanded', 'false'); if (fin) fin(); };
    if (!S.movil()) {
      const r = boton.getBoundingClientRect(), m = S.$('.menu', v.el), w = m.offsetWidth, h = m.offsetHeight;
      const x = Math.max(8, Math.min(o.izq ? r.left : r.right - w, innerWidth - w - 8)), y = r.bottom + 6 + h > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6;
      m.style.left = x + 'px'; m.style.top = y + 'px';
    }
    v.el.addEventListener('click', e => { if (e.target === v.el) return v.cerrar(); const b = e.target.closest('[data-n]'); if (!b) return; const x = ops[+b.dataset.n]; v.cerrar(); if (x.hacer) x.hacer(); });
    v.el.addEventListener('keydown', e => { if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; e.preventDefault(); const bs = S.$$('button:not(:disabled)', v.el), i = bs.indexOf(D.activeElement); bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length].focus(); });
    const el = S.$('.elegido', v.el); if (el) el.focus();
    return v;
  };

  /* --- pestañas dentro de una ventana --- */
  S.pestanas = (raiz, alCambiar) => {
    const bs = S.$$('[role=tab]', raiz);
    const ir = b => { bs.forEach(x => { const s = x === b; x.setAttribute('aria-selected', s); x.tabIndex = s ? 0 : -1; const p = D.getElementById(x.getAttribute('aria-controls')); if (p) p.hidden = !s; }); if (alCambiar) alCambiar(b.dataset.p); };
    bs.forEach((b, i) => { b.addEventListener('click', () => ir(b)); b.addEventListener('keydown', e => { const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!k) return; e.preventDefault(); e.stopPropagation(); const n = bs[(i + k + bs.length) % bs.length]; n.focus(); ir(n); }); });
    return { ir: p => { const b = bs.find(x => x.dataset.p === p); if (b) ir(b); } };
  };
})(window.S);
