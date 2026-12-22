/* Pestaña «Mis subastas» (solo en la web propia): las subastas a las que se va a pujar.
   Cada una es un lote (se puja por lote) y tiene su estado, su proforma, tablas libres, comentarios firmados por quien los
   escribe y archivos; debajo, la ficha completa del panel. Los datos, en motor/equipo.js.
   URL: sp_vista=mis y, con una abierta, sp_sel=<SUB> y sp_inm=<clave de uno de los bienes del lote>. */
(function () {
  var E = window.SEMA_EQUIPO, editor = !!(window.SEMA_SESION && window.SEMA_SESION.editor);
  var ESTADOS = [['a_punto', 'A punto de pujar'], ['pujando', 'Pujando'], ['ganada', 'Ganada'], ['perdida', 'No adjudicada'], ['archivada', 'Archivada']];
  function nombreEstado(e) { var x = ESTADOS.find(function (y) { return y[0] === e; }); return x ? x[1] : e; }

  /* ---------- utilidades ---------- */
  function el(tag, props, hijos) {
    var n = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      var v = props[k];
      if (v == null || v === false) return;
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
      else if (k === 'value') n.value = v; else n.setAttribute(k, v === true ? '' : v);
    });
    [].concat(hijos || []).forEach(function (h) { if (h != null) n.append(h); });
    return n;
  }
  function $(s) { return document.querySelector('#mis-subastas ' + s); }
  function msg(e) { return String((e && e.message) || e).slice(0, 300); }
  function filas(id) { var d = dash.data(id); return d.status === 'ok' && Array.isArray(d.data) ? d.data : null; }
  function eur(v) { return v == null ? '—' : SP.eur.format(v); }
  function pct(v) { return v == null ? '—' : new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 }).format(v) + ' %'; }
  function red2(v) { return Math.round(v * 100) / 100; }
  function fmtNum(v) { return v == null ? '' : new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2, useGrouping: 'always' }).format(v); }
  /* «37.862,50», «37862.5» y «1.250» (mil doscientos cincuenta). '' → null; si no es un número ≥ 0, NaN */
  function leerNum(t) {
    t = String(t).replace(/[\s€%]/g, '');
    if (!t) return null;
    if (/^\d{1,3}(\.\d{3})+(,\d*)?$/.test(t) || /^\d*,\d*$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
    return /^(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
  }
  function tam(b) { return b < 1024 ? b + ' B' : b < 1048576 ? Math.round(b / 1024) + ' KB' : fmtNum(Math.round(b / 104857.6) / 10) + ' MB'; }
  /* Borrar pide una segunda pulsación en el mismo botón */
  function botonBorrar(texto, clase, etiqueta, hacer) {
    var t = null, b = el('button', { type: 'button', class: clase, text: texto, 'aria-label': etiqueta, title: etiqueta });
    b.addEventListener('click', function () {
      if (t) { clearTimeout(t); t = null; hacer(b); return; }
      b.textContent = '¿Borrar?';
      t = setTimeout(function () { t = null; b.textContent = texto; }, 3000);
    });
    return b;
  }

  /* ---------- página ---------- */
  document.querySelector('[data-sp-vista="descartada"]').insertAdjacentHTML('beforebegin',
    '<button type="button" class="sv-prov" data-ms-ir aria-pressed="false">Mis subastas<span class="sv-tab-n" data-draw="ms-n">—</span></button>');
  document.getElementById('listado').insertAdjacentHTML('beforebegin', `
<section class="ms" id="mis-subastas" aria-label="Mis subastas" hidden>
  <p class="sv-err" data-ms-err hidden></p>
  <div class="ms-parte" data-ms-lista>
    <div class="sv-card">
      <div class="ms-fila"><h2 class="sv-h2">Mis subastas</h2>
        <button type="button" class="ms-link ms-der" data-ms-archivadas hidden></button></div>
      <p class="sv-note">Las subastas a las que vais a pujar. Pulsa una para abrir su proforma, sus comentarios y sus archivos. Las ven todos los usuarios de la web.</p>
      <div class="ms-fila ms-solo-editor">
        <select class="dash-select" data-draw="ms-candidatas" aria-label="Subasta en revisión que quieres añadir"></select>
        <button type="button" class="sv-btn sv-btn-primary" data-ms-anadir disabled>Añadir</button>
      </div>
      <div class="sv-tablewrap" data-ms-tabla><table class="sv-table"><thead><tr><th>Subasta</th><th>Estado</th><th>Termina</th><th class="num">Valor de subasta</th><th class="num">Depósito</th><th class="num">Puja prevista</th><th class="num">Puja máxima</th><th class="num">Rentabilidad</th><th class="num">Comentarios</th><th class="num">Archivos</th></tr></thead><tbody data-draw="ms-tabla"></tbody></table></div>
      <p class="sv-empty" data-ms-vacia hidden></p>
    </div>
  </div>
  <div class="ms-parte" data-ms-ficha hidden>
    <div class="sv-card">
      <div class="ms-fila"><button type="button" class="sv-btn" data-ms-volver>← Mis subastas</button></div>
      <div data-draw="ms-cabecera"></div>
      <p class="sv-err" data-ms-err-estado hidden></p>
      <dl class="ms-datos" data-draw="ms-datos"></dl>
    </div>
    <div class="ms-cols" data-ms-trabajo>
      <div>
        <section class="sv-card" aria-labelledby="ms-pf-t">
          <div class="ms-fila"><h3 class="sv-h2" id="ms-pf-t">Proforma</h3><span class="sv-note ms-der" data-ms-guardado role="status"></span></div>
          <p class="sv-warnbox" data-ms-conflicto hidden>Otra persona ha cambiado la proforma o las tablas mientras las editabas. Tus últimos cambios no se han guardado. <button type="button" class="sv-btn" data-ms-recargar>Cargar la versión guardada</button></p>
          <div class="ms-res" data-ms-res></div>
          <p class="sv-note" data-ms-faltan></p>
          <div class="sv-tablewrap sv-tablewrap-s"><table class="sv-table ms-pf"><tbody data-ms-pf></tbody></table></div>
          <p class="sv-note">Los % se calculan sobre la puja (compra), sobre los importes en euros de la obra (obra), sobre el precio de venta (venta) y sobre la renta anual (alquiler). La puja máxima es la que deja la rentabilidad objetivo con el resto de tus cifras. Son cálculos antes de impuestos sobre el beneficio y sin financiación.</p>
        </section>
        <section class="sv-card" aria-labelledby="ms-tb-t">
          <div class="ms-fila"><h3 class="sv-h2" id="ms-tb-t">Tablas</h3><button type="button" class="sv-btn ms-der ms-solo-editor" data-ms-tabla-nueva>Nueva tabla</button></div>
          <p class="sv-note">Para lo que necesites: comparables, cargas, calendario de pagos… Puedes pegar celdas copiadas de Excel.</p>
          <div class="ms-parte" data-ms-tablas></div>
        </section>
      </div>
      <div>
        <section class="sv-card" aria-labelledby="ms-co-t">
          <h3 class="sv-h2" id="ms-co-t">Comentarios y anotaciones</h3>
          <form class="ms-form" data-ms-comentar>
            <label data-ms-nombre hidden>Tu nombre, con el que firmas en esta web<input class="ms-campo" name="nombre" minlength="2" maxlength="60" autocomplete="name"></label>
            <textarea class="ms-campo" name="texto" maxlength="10000" placeholder="Escribe un comentario…" aria-label="Comentario"></textarea>
            <div class="ms-fila"><span class="sv-note" data-ms-firma></span><button type="submit" class="sv-btn sv-btn-primary ms-der">Comentar</button></div>
            <p class="sv-err" data-ms-err-com hidden></p>
          </form>
          <ul class="ms-coms" data-draw="ms-comentarios"></ul>
        </section>
        <section class="sv-card" aria-labelledby="ms-ar-t">
          <h3 class="sv-h2" id="ms-ar-t">Archivos</h3>
          <div class="ms-soltar" data-ms-soltar><input type="file" multiple hidden data-ms-file><button type="button" class="sv-btn" data-ms-elegir>Subir archivos</button><br>o suéltalos aquí · máximo 50 MB cada uno</div>
          <p class="sv-note" data-ms-subiendo role="status" hidden></p>
          <p class="sv-err" data-ms-err-arch hidden></p>
          <ul class="ms-archs" data-draw="ms-archivos"></ul>
        </section>
      </div>
    </div>
    <h2 class="sv-h2">Ficha completa de la subasta</h2>
  </div>
</section>`);

  function ponerError(sel, e) { var p = $(sel); p.hidden = !e; p.textContent = e ? msg(e) : ''; }

  /* ---------- subasta abierta ---------- */
  var modoAntes = SP.modoInm;
  SP.modoInm = function (p) {
    p = p || {};
    return modoAntes(p) || (p.sp_vista === 'mis' && !!p.sp_inm && !!p.sp_sel && String(p.sp_inm).split('_')[0] === p.sp_sel);
  };
  function esMis(p) { return p.sp_vista === 'mis'; }
  function abierta() { var p = dash.params(); return esMis(p) && SP.modoInm(p) ? E.idDe(p.sp_inm) : null; }
  function filaDe(id) { return (filas('ms_subastas') || []).find(function (s) { return s.id === id; }) || null; }
  /* Lo que el panel sabe de un lote: su subasta, su fila de lote y sus bienes */
  function lote(id) {
    var sub = id.split('_')[0];
    var bs = (filas('sp_bienes') || []).filter(function (b) { return b.sub === sub && E.idDe(SP.claveBien(b)) === id; }).sort(SP.ordenBien);
    var r = (filas('sp_subastas') || []).find(function (x) { return x.sub === sub; }) || {};
    var l = (filas('sp_lotes') || []).find(function (x) { return x.sub === sub && E.idDe(SP.claveBien({ sub: sub, lote: x.lote, bien: 0 })) === id; }) || {};
    var val = function (k) { return l[k] != null ? Number(l[k]) : r[k] != null ? Number(r[k]) : null; };
    var txt = function (k) { return val(k) != null ? eur(val(k)) : l[k + '_texto'] || r[k + '_texto'] || '—'; };
    return { id: id, sub: sub, bienes: bs, r: r, l: l, val: val, txt: txt };
  }
  function titulo(x) {
    var b = x.bienes[0];
    if (!b) return x.sub;
    return [b.subtipo || b.clase, b.direccion || b.municipio || b.localidad].filter(Boolean).join(' · ') + (x.bienes.length > 1 ? ' y ' + (x.bienes.length - 1) + ' más' : '');
  }
  function numLote(id) { var n = id.split('_')[1]; return n === '0' ? '' : 'lote ' + n; }
  function queda(iso) {
    var ms = iso ? new Date(iso) - Date.now() : NaN;
    if (isNaN(ms)) return '';
    if (ms <= 0) return 'terminada';
    var h = Math.floor(ms / 3600000);
    return h < 1 ? 'queda menos de 1 hora' : h < 48 ? 'quedan ' + h + ' h' : 'quedan ' + Math.floor(h / 24) + ' días';
  }
  function abrir(id) {
    var x = lote(id);
    SP.inmElegido = null; SP.inmIr = null;
    dash.setParams({ sp_vista: 'mis', sp_sel: x.sub, sp_inm: x.bienes[0] ? SP.claveBien(x.bienes[0]) : id + '_1' });
    requestAnimationFrame(function () { document.getElementById('sv').scrollIntoView({ block: 'start' }); });
  }
  async function ponerEstado(id, estado) {
    var b = lote(id).bienes[0], s = filaDe(id);
    await E.ponerEstado({ id: id, sub: id.split('_')[0], lote: s ? s.lote : b && b.lote ? String(b.lote) : null }, estado);
    dash.refresh('ms_subastas');
  }

  /* ---------- proforma ---------- */
  var BLOQUES = [['compra', 'Compra', 'Total compra'], ['obra', 'Obra', 'Total obra'], ['venta', 'Venta', 'Venta neta'], ['alquiler', 'Alquiler, al año', 'Renta neta anual']];
  /* Conceptos de partida, sin importes: los pone cada uno. fija: se usa en los cálculos y no se puede quitar */
  function proformaNueva() {
    var n = 0, f = function (bloque, concepto, unidad, fija) { return { id: fija || 'c' + (++n), bloque: bloque, concepto: concepto, unidad: unidad, valor: null, fija: fija ? 1 : 0 }; };
    return { objetivo: null, filas: [
      f('compra', 'Puja prevista', 'eur', 'puja'), f('compra', 'Impuesto de la compra (ITP)', 'pct'), f('compra', 'Notaría, registro y gestoría', 'eur'),
      f('compra', 'Cargas anteriores que subsisten', 'eur'), f('compra', 'Deudas de comunidad e IBI', 'eur'), f('compra', 'Abogado y procurador', 'eur'), f('compra', 'Toma de posesión', 'eur'),
      f('obra', 'Reforma', 'eur'), f('obra', 'Proyecto y licencias', 'eur'), f('obra', 'Imprevistos', 'pct'),
      f('venta', 'Precio de venta', 'eur', 'venta'), f('venta', 'Comisión de venta', 'pct'), f('venta', 'Plusvalía municipal', 'eur'),
      f('alquiler', 'Renta mensual', 'eur', 'renta'), f('alquiler', 'Comunidad, IBI y seguro', 'eur'), f('alquiler', 'Gestión y meses vacíos', 'pct')
    ] };
  }
  function calcular(pf) {
    var v = function (id) { var f = pf.filas.find(function (x) { return x.id === id; }); return f ? f.valor : null; };
    var suma = function (bloque, u) { return pf.filas.reduce(function (t, f) { return t + (f.bloque === bloque && !f.fija && f.unidad === u ? f.valor || 0 : 0); }, 0); };
    var P = v('puja'), V = v('venta'), R = v('renta');
    var cE = suma('compra', 'eur'), cP = suma('compra', 'pct') / 100, oE = suma('obra', 'eur'), oP = suma('obra', 'pct') / 100;
    var base = { compra: P, obra: oE, venta: V, alquiler: R == null ? null : R * 12 }, c = { base: base };
    c.obra = oE * (1 + oP);
    c.compra = P == null ? null : P + cE + cP * P;
    c.inversion = c.compra == null ? null : c.compra + c.obra;
    c.venta = V == null ? null : V - suma('venta', 'eur') - V * suma('venta', 'pct') / 100;
    c.alquiler = base.alquiler == null ? null : base.alquiler - suma('alquiler', 'eur') - base.alquiler * suma('alquiler', 'pct') / 100;
    c.beneficio = c.venta == null || c.inversion == null ? null : c.venta - c.inversion;
    var sobre = function (x) { return x == null || !c.inversion ? null : x / c.inversion * 100; };
    c.roi = sobre(c.beneficio); c.bruta = sobre(base.alquiler); c.neta = sobre(c.alquiler);
    c.maxima = c.venta == null || pf.objetivo == null ? null : (c.venta / (1 + pf.objetivo / 100) - c.obra - cE) / (1 + cP);
    c.importe = function (f) { return f.valor == null ? null : f.id === 'renta' ? f.valor * 12 : f.unidad === 'eur' ? f.valor : base[f.bloque] == null ? null : base[f.bloque] * f.valor / 100; };
    return c;
  }

  /* D: copia de trabajo de {proforma, tablas} de la subasta abierta */
  var D = null, tGuardar = null;
  function decir(t) { $('[data-ms-guardado]').textContent = t; }
  function cargarDatos(s) {
    if (D && D.id === s.id && (D.sucio || D.guardando || D.conflicto || s.version <= D.version)) return;
    if (D && D.id !== s.id && D.sucio) guardar(D);
    var d = JSON.parse(JSON.stringify(s.datos || {}));
    D = { id: s.id, version: s.version, datos: { proforma: d.proforma || proformaNueva(), tablas: d.tablas || [] } };
    decir(''); $('[data-ms-conflicto]').hidden = true;
    pintarProforma(); pintarTablas();
  }
  function cambio() {
    if (!editor || !D) return;
    D.sucio = true;
    if (D.conflicto) return;
    decir('Cambios sin guardar');
    clearTimeout(tGuardar); var q = D; tGuardar = setTimeout(function () { guardar(q); }, 900);
  }
  async function guardar(q) {
    if (q.guardando || q.conflicto || !q.sucio) return;
    q.guardando = true; q.sucio = false;
    if (q === D) decir('Guardando…');
    var fallo = null;
    try {
      var v = await E.guardarDatos(q.id, q.datos, q.version);
      if (v == null) q.conflicto = q.sucio = true; else q.version = v;
    } catch (e) { q.sucio = true; fallo = e; }
    q.guardando = false;
    if (q === D) {
      $('[data-ms-conflicto]').hidden = !q.conflicto;
      decir(q.conflicto ? 'Sin guardar' : fallo ? msg(fallo) + '. Se volverá a intentar.' : 'Guardado');
    }
    if (q.conflicto) return;
    if (q.sucio) { clearTimeout(tGuardar); tGuardar = setTimeout(function () { guardar(q); }, fallo ? 10000 : 300); }
    else dash.refresh('ms_subastas');
  }
  $('[data-ms-recargar]').addEventListener('click', function () { D = null; dash.refresh('ms_subastas'); });
  window.addEventListener('beforeunload', function (e) { if (D && (D.sucio || D.guardando)) e.preventDefault(); });

  function campoNum(valor, etiqueta, poner) {
    var i = el('input', { type: 'text', inputmode: 'decimal', value: fmtNum(valor), 'aria-label': etiqueta, disabled: !editor });
    i.addEventListener('input', function () {
      var n = leerNum(i.value), mal = n !== n;
      i.setAttribute('aria-invalid', String(mal));
      poner(mal ? null : n); cambio(); pintarResultados();
    });
    i.addEventListener('blur', function () { var n = leerNum(i.value); if (n === n) i.value = fmtNum(n); });
    return i;
  }
  function pintarProforma() {
    var pf = D.datos.proforma, tb = $('[data-ms-pf]');
    tb.replaceChildren();
    BLOQUES.forEach(function (bl) {
      tb.append(el('tr', { class: 'ms-bloque' }, [el('th', { colspan: 3, scope: 'rowgroup', text: bl[1] }), el('th', { class: 'num', text: 'Importe' }), el('th')]));
      pf.filas.filter(function (f) { return f.bloque === bl[0]; }).forEach(function (f) {
        var nombre = f.fija ? f.concepto : el('input', { type: 'text', value: f.concepto, maxlength: 120, 'aria-label': 'Concepto', disabled: !editor,
          oninput: function (e) { f.concepto = e.target.value; cambio(); } });
        var uni = f.fija ? '€' : el('select', { class: 'dash-select', 'aria-label': 'Unidad de ' + f.concepto, disabled: !editor,
          onchange: function (e) { f.unidad = e.target.value; cambio(); pintarResultados(); } }, [el('option', { value: 'eur', text: '€' }), el('option', { value: 'pct', text: '%' })]);
        if (!f.fija) uni.value = f.unidad;
        tb.append(el('tr', {}, [el('td', {}, nombre), el('td', { class: 'num ms-val' }, campoNum(f.valor, f.concepto, function (n) { f.valor = n; })), el('td', { class: 'ms-uni' }, uni),
          el('td', { class: 'num ms-imp', 'data-ms-imp': f.id }),
          el('td', { class: 'ms-x' }, f.fija || !editor ? null : botonBorrar('×', 'ms-quitar', 'Quitar ' + f.concepto, function () { pf.filas = pf.filas.filter(function (x) { return x !== f; }); cambio(); pintarProforma(); }))]));
      });
      if (editor) tb.append(el('tr', {}, el('td', { colspan: 5 }, el('button', { type: 'button', class: 'ms-link', text: '+ Añadir concepto', onclick: function () {
        pf.filas.push({ id: crypto.randomUUID(), bloque: bl[0], concepto: '', unidad: 'eur', valor: null, fija: 0 }); cambio(); pintarProforma();
        var nuevas = tb.querySelectorAll('input[aria-label="Concepto"]'), ult = Array.from(nuevas).filter(function (i) { return !i.value; }).pop(); if (ult) ult.focus();
      } }))));
      tb.append(el('tr', { class: 'ms-total' }, [el('td', { colspan: 3, text: bl[2] }), el('td', { class: 'num', 'data-ms-tot': bl[0] }), el('td')]));
    });
    tb.append(el('tr', { class: 'ms-bloque' }, el('th', { colspan: 5, text: 'Objetivo' })));
    tb.append(el('tr', {}, [el('td', { text: 'Rentabilidad que quieres sobre la inversión, si se vende' }), el('td', { class: 'num ms-val' }, campoNum(pf.objetivo, 'Rentabilidad objetivo', function (n) { pf.objetivo = n; })), el('td', { text: '%' }), el('td'), el('td')]));
    pintarResultados();
  }
  function pintarResultados() {
    var pf = D.datos.proforma, c = calcular(pf);
    pf.filas.forEach(function (f) { var td = $('[data-ms-imp="' + f.id + '"]'); if (td) td.textContent = c.importe(f) == null ? '—' : eur(red2(c.importe(f))); });
    BLOQUES.forEach(function (b) { $('[data-ms-tot="' + b[0] + '"]').textContent = c[b[0]] == null ? '—' : eur(red2(c[b[0]])); });
    var x = lote(D.id), valor = x.val('valor_subasta'), tas = x.val('tasacion'), P = c.base.compra;
    var res = [['Inversión total', c.inversion, eur], ['Beneficio si se vende', c.beneficio, eur], ['Rentabilidad si se vende', c.roi, pct],
      ['Puja máxima', c.maxima, eur], ['Alquiler bruto anual', c.bruta, pct], ['Alquiler neto anual', c.neta, pct],
      ['Puja / valor de subasta', P != null && valor ? P / valor * 100 : null, pct], ['Puja / tasación', P != null && tas ? P / tas * 100 : null, pct]];
    $('[data-ms-res]').replaceChildren.apply($('[data-ms-res]'), res.map(function (r) {
      return el('div', {}, [el('span', { text: r[0] }), el('b', { class: r[1] < 0 ? 'ms-neg' : null, text: r[1] == null ? '—' : r[2](r[2] === eur ? red2(r[1]) : r[1]) })]);
    }));
    /* Un concepto vacío cuenta como cero: se avisa para que no parezca un cálculo completo */
    var usa = { compra: true, obra: true, venta: c.venta != null, alquiler: c.alquiler != null };
    var faltan = pf.filas.filter(function (f) { return f.valor == null && (f.fija ? f.id === 'puja' : usa[f.bloque]); }).map(function (f) { return f.concepto || 'concepto sin nombre'; });
    $('[data-ms-faltan]').textContent = faltan.length ? 'Sin rellenar (cuentan como 0): ' + faltan.join(', ') + '.' : '';
    if (c.maxima != null && c.maxima < 0) $('[data-ms-faltan]').textContent += ' La puja máxima sale negativa: con estas cifras no se alcanza el objetivo a ningún precio.';
  }

  /* ---------- tablas libres ---------- */
  function pintarTablas() {
    var caja = $('[data-ms-tablas]'), ts = D.datos.tablas;
    caja.replaceChildren();
    if (!ts.length) caja.append(el('p', { class: 'sv-empty', text: 'Todavía no hay ninguna tabla.' }));
    ts.forEach(function (t) {
      var otra = function () { cambio(); pintarTablas(); };
      var cab = el('tr', {}, t.cols.map(function (c, j) {
        return el('th', { scope: 'col' }, el('div', {}, [el('input', { type: 'text', value: c, 'aria-label': 'Nombre de la columna ' + (j + 1), disabled: !editor, oninput: function (e) { t.cols[j] = e.target.value; cambio(); } }),
          editor && t.cols.length > 1 ? botonBorrar('×', 'ms-quitar', 'Quitar la columna ' + (c || j + 1), function () { t.cols.splice(j, 1); t.filas.forEach(function (f) { f.splice(j, 1); }); otra(); }) : null]));
      }).concat(el('th')));
      var cuerpo = t.filas.map(function (f, i) {
        return el('tr', {}, t.cols.map(function (c, j) {
          return el('td', {}, el('input', { type: 'text', value: f[j] || '', 'aria-label': (c || 'Columna ' + (j + 1)) + ', fila ' + (i + 1), disabled: !editor,
            oninput: function (e) { f[j] = e.target.value; cambio(); },
            onpaste: function (e) {
              var txt = e.clipboardData.getData('text/plain').replace(/\r/g, '').replace(/\n$/, '');
              if (!/[\t\n]/.test(txt)) return;
              e.preventDefault();
              txt.split('\n').forEach(function (ln, a) {
                ln.split('\t').forEach(function (celda, b) {
                  while (t.cols.length <= j + b) { t.cols.push(''); t.filas.forEach(function (g) { g.push(''); }); }
                  while (t.filas.length <= i + a) t.filas.push(t.cols.map(function () { return ''; }));
                  t.filas[i + a][j + b] = celda;
                });
              });
              otra();
            } }));
        }).concat(el('td', { class: 'ms-x' }, editor ? botonBorrar('×', 'ms-quitar', 'Quitar la fila ' + (i + 1), function () { t.filas.splice(i, 1); otra(); }) : null)));
      });
      caja.append(el('div', { class: 'ms-tabla-bloque' }, [
        el('input', { type: 'text', class: 'ms-campo', value: t.titulo, 'aria-label': 'Título de la tabla', disabled: !editor, oninput: function (e) { t.titulo = e.target.value; cambio(); } }),
        el('div', { class: 'sv-tablewrap sv-tablewrap-s' }, el('table', { class: 'sv-table ms-tabla' }, [el('thead', {}, cab), el('tbody', {}, cuerpo)])),
        editor ? el('div', { class: 'ms-acc' }, [
          el('button', { type: 'button', text: '+ Fila', onclick: function () { t.filas.push(t.cols.map(function () { return ''; })); otra(); } }),
          el('button', { type: 'button', text: '+ Columna', onclick: function () { t.cols.push(''); t.filas.forEach(function (f) { f.push(''); }); otra(); } }),
          botonBorrar('Borrar tabla', '', 'Borrar la tabla ' + t.titulo, function () { D.datos.tablas = ts.filter(function (x) { return x !== t; }); otra(); })]) : null]));
    });
  }
  $('[data-ms-tabla-nueva]').addEventListener('click', function () {
    if (!D) return;
    D.datos.tablas.push({ titulo: 'Tabla ' + (D.datos.tablas.length + 1), cols: ['Concepto', 'Importe', 'Nota'], filas: [['', '', ''], ['', '', ''], ['', '', '']] });
    cambio(); pintarTablas();
  });

  /* ---------- comentarios ---------- */
  var borradores = new Map(), idForm = null, cambiarNombre = false, editando = null;
  var form = $('[data-ms-comentar]');
  function yo() { var d = dash.data('ms_yo'); return d.status === 'ok' ? d.data : null; }
  function pintarFirma() {
    var y = yo(), pedir = !!y && (!y.nombre || cambiarNombre), lab = $('[data-ms-nombre]'), f = $('[data-ms-firma]');
    if (lab.hidden && pedir) form.nombre.value = (y && y.nombre) || '';
    lab.hidden = !pedir;
    f.replaceChildren();
    if (y && y.nombre && !pedir) f.append('Firmas como ', el('b', { text: y.nombre }), ' · ', el('button', { type: 'button', class: 'ms-link', text: 'cambiar', onclick: function () { cambiarNombre = true; pintarFirma(); form.nombre.focus(); } }));
  }
  /* Guarda el nombre si hace falta. Sin nombre no se puede comentar ni subir archivos */
  async function firmar() {
    var y = yo();
    if (!y) throw new Error('Todavía no se ha podido leer tu nombre: espera un momento o recarga la página');
    if (y.nombre && !cambiarNombre) return;
    var n = form.nombre.value.trim().replace(/\s+/g, ' ');
    if (n.length < 2) { form.nombre.focus(); throw new Error('Escribe antes tu nombre en «Comentarios y anotaciones»: es con el que firmas'); }
    if (n !== y.nombre) await E.ponerNombre(n);
    cambiarNombre = false;
    ['ms_yo', 'ms_comentarios', 'ms_archivos'].forEach(dash.refresh);
  }
  form.texto.addEventListener('input', function () { if (idForm) borradores.set(idForm, form.texto.value); });
  form.addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var id = abierta(), t = form.texto.value.trim(), b = form.querySelector('[type=submit]');
    if (!id || (!t && !cambiarNombre)) return;
    b.disabled = true; ponerError('[data-ms-err-com]', null);
    try {
      await firmar();
      if (t) {
        await E.comentar(id, t);
        borradores.delete(id);
        if (idForm === id) form.texto.value = '';
      }
      dash.refresh('ms_comentarios'); dash.refresh('ms_subastas');
    } catch (e) { ponerError('[data-ms-err-com]', e); }
    b.disabled = false; pintarFirma();
  });
  function accion(fn) {
    return async function (b) {
      ponerError('[data-ms-err-com]', null);
      if (b && b.target) b = b.target;
      if (b) b.disabled = true;
      try { await fn(); editando = null; } catch (e) { ponerError('[data-ms-err-com]', e); if (b) b.disabled = false; }
      dash.refresh('ms_comentarios'); dash.refresh('ms_subastas');
    };
  }
  /* Mientras se cargan de nuevo los datos se deja lo que había, salvo que sea de otra subasta */
  function listo(ul, d, id) {
    if (d.status === 'ok') { ul._id = id; return true; }
    if (ul._id !== id || d.status === 'error') ul.replaceChildren();
    if (d.status === 'error') ul.append(el('li', { class: 'sv-err', text: d.message }));
    return false;
  }
  dash.draw('ms-comentarios', function (ul) {
    var id = abierta(), y = yo();
    if (!id || !filaDe(id)) return;
    var d = dash.data('ms_comentarios');
    if (!listo(ul, d, id)) return;
    if (editando && d.data.some(function (c) { return c.id === editando; }) && ul.querySelector('textarea')) return;
    ul.replaceChildren();
    d.data.slice().sort(function (a, b) { return Number(b.fijado) - Number(a.fijado); }).forEach(function (c) {
      var mio = !!y && c.autor === y.id, cuerpo;
      if (mio && editando === c.id) {
        var ta = el('textarea', { class: 'ms-campo', maxlength: 10000, 'aria-label': 'Editar comentario', value: c.texto });
        cuerpo = [ta, el('div', { class: 'ms-acc' }, [
          el('button', { type: 'button', text: 'Guardar', onclick: function (e) { var t = ta.value.trim(); if (t) accion(function () { return E.cambiarComentario(c.id, { texto: t }); })(e); } }),
          el('button', { type: 'button', text: 'Cancelar', onclick: function () { editando = null; dash.draw('ms-comentarios'); } })])];
      } else {
        cuerpo = [el('p', { class: 'ms-com-txt', text: c.texto }), mio ? el('div', { class: 'ms-acc' }, [
          el('button', { type: 'button', text: c.fijado ? 'Quitar de arriba' : 'Fijar arriba', onclick: accion(function () { return E.cambiarComentario(c.id, { fijado: !c.fijado }); }) }),
          el('button', { type: 'button', text: 'Editar', onclick: function () { editando = null; ul.replaceChildren(); editando = c.id; dash.draw('ms-comentarios'); } }),
          botonBorrar('Borrar', '', 'Borrar el comentario', accion(function () { return E.borrarComentario(c.id); }))]) : null];
      }
      var ini = c.nombre_autor.split(/\s+/).slice(0, 2).map(function (p) { return p.charAt(0); }).join('').toUpperCase();
      ul.append(el('li', { class: 'ms-com' + (c.fijado ? ' fijado' : '') }, [el('span', { class: 'ms-ava', 'aria-hidden': 'true', text: ini }),
        el('div', {}, [el('div', { class: 'ms-com-cab' }, [el('b', { text: c.nombre_autor }), el('time', { datetime: c.creado, text: SP.fecha(c.creado, true) }),
          c.editado ? el('span', { text: 'editado', title: SP.fecha(c.editado, true) }) : null, c.fijado ? el('span', { text: 'fijado' }) : null])].concat(cuerpo))]));
    });
    if (!d.data.length) ul.append(el('li', { class: 'sv-empty', text: 'Todavía no hay comentarios.' }));
  });

  /* ---------- archivos ---------- */
  /* Solo se abren en el navegador los tipos que no pueden ejecutar nada; los demás se descargan */
  var VER = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
  function tipoVer(n) { var m = /\.([a-z0-9]+)$/i.exec(n); return m ? VER[m[1].toLowerCase()] : null; }
  async function traer(a, ver) {
    ponerError('[data-ms-err-arch]', null);
    var v = ver ? window.open('', '_blank') : null;
    try {
      var b = await E.bajarArchivo(a), u = URL.createObjectURL(ver ? new Blob([b], { type: tipoVer(a.nombre) }) : b);
      if (v) v.location = u; else el('a', { href: u, download: a.nombre }).click();
      setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
    } catch (e) { if (v) v.close(); ponerError('[data-ms-err-arch]', e); }
  }
  async function subir(lista) {
    var id = abierta(), fs = Array.from(lista || []), p = $('[data-ms-subiendo]'), malos = [];
    if (!id || !fs.length || !p.hidden) return;
    ponerError('[data-ms-err-arch]', null);
    try {
      await firmar();
      p.hidden = false;
      for (var i = 0; i < fs.length; i++) {
        p.textContent = 'Subiendo ' + (i + 1) + ' de ' + fs.length + ': ' + fs[i].name;
        if (fs[i].size > 52428800) { malos.push(fs[i].name + ' pasa de 50 MB'); continue; }
        try { await E.subirArchivo(id, fs[i]); } catch (e) { malos.push(msg(e)); }
      }
      if (malos.length) throw new Error(malos.join(' · '));
    } catch (e) { ponerError('[data-ms-err-arch]', e); }
    p.hidden = true;
    dash.refresh('ms_archivos'); dash.refresh('ms_subastas');
  }
  var inFile = $('[data-ms-file]'), zona = $('[data-ms-soltar]');
  $('[data-ms-elegir]').addEventListener('click', function () { inFile.click(); });
  inFile.addEventListener('change', function () { subir(inFile.files); inFile.value = ''; });
  ['dragover', 'dragleave', 'drop'].forEach(function (t) {
    zona.addEventListener(t, function (e) { e.preventDefault(); zona.classList.toggle('encima', t === 'dragover'); if (t === 'drop') subir(e.dataTransfer.files); });
  });
  dash.draw('ms-archivos', function (ul) {
    var id = abierta(), y = yo();
    if (!id || !filaDe(id)) return;
    var d = dash.data('ms_archivos');
    if (!listo(ul, d, id)) return;
    ul.replaceChildren();
    d.data.forEach(function (a) {
      ul.append(el('li', {}, [el('div', {}, [el('b', { text: a.nombre }), el('div', { class: 'sv-note', text: [a.nombre_autor, SP.fecha(a.creado, true), tam(Number(a.tam))].join(' · ') })]),
        el('div', { class: 'ms-acc' }, [tipoVer(a.nombre) ? el('button', { type: 'button', text: 'Ver', onclick: function () { traer(a, true); } }) : null,
          el('button', { type: 'button', text: 'Descargar', onclick: function () { traer(a, false); } }),
          editor || (y && a.autor === y.id) ? botonBorrar('Borrar', '', 'Borrar ' + a.nombre, async function (b) {
            b.disabled = true; ponerError('[data-ms-err-arch]', null);
            try { await E.borrarArchivo(a); } catch (e) { ponerError('[data-ms-err-arch]', e); }
            dash.refresh('ms_archivos'); dash.refresh('ms_subastas');
          }) : null])]));
    });
    if (!d.data.length) ul.append(el('li', { class: 'sv-empty', text: 'Todavía no hay archivos.' }));
  });

  /* ---------- cabecera de la subasta abierta ---------- */
  function botonesEstado(id, s, donde) {
    return el('div', { class: 'ms-fila ms-estados ms-solo-editor', role: 'group', 'aria-label': 'Estado' }, ESTADOS.map(function (e) {
      return el('button', { type: 'button', class: 'sv-btn', 'aria-pressed': String(!!s && s.estado === e[0]), text: e[1], onclick: async function (ev) {
        ev.target.disabled = true; ponerError(donde, null);
        try { await ponerEstado(id, e[0]); } catch (x) { ev.target.disabled = false; ponerError(donde, x); }
      } });
    }));
  }
  dash.draw('ms-cabecera', function (c) {
    var id = abierta(), d = dash.data('ms_subastas');
    if (!id || (d.status !== 'ok' && c._id === id)) return;
    var x = lote(id), s = filaDe(id), p = dash.params(), url = SP.safeUrl(x.r.url_ficha);
    c._id = id;
    c.replaceChildren(el('div', { class: 'ms-form' }, [
      el('h2', { class: 'sv-title', text: titulo(x) }),
      el('p', { class: 'sv-note' }, [[x.sub, numLote(id), x.r.autoridad].filter(Boolean).join(' · ')].concat(url ? [' · ', el('a', { href: url, target: '_blank', rel: 'noopener', text: 'Abrir en el Portal del BOE' })] : [])),
      d.status === 'ok' && !s ? el('p', { class: 'sv-note', text: editor ? 'No está en «Mis subastas». Elige un estado para añadirla.' : 'No está en «Mis subastas».' }) : null,
      s && !editor ? el('div', {}, el('span', { class: 'sv-chip ms-est', 'data-e': s.estado, text: nombreEstado(s.estado) })) : null,
      botonesEstado(id, s, '[data-ms-err-estado]'),
      x.bienes.length > 1 ? el('div', { class: 'ms-fila' }, [el('span', { class: 'sv-note', text: 'Bien que se ve en la ficha completa:' })].concat(x.bienes.map(function (b) {
        var k = SP.claveBien(b);
        return el('button', { type: 'button', class: 'sv-btn', 'aria-pressed': String(k === p.sp_inm), text: b.bien + ' · ' + (b.subtipo || b.clase || 'Bien'), onclick: function () { dash.setParams({ sp_inm: k }); } });
      }))) : null]));
  });
  dash.draw('ms-datos', function (dl) {
    var id = abierta();
    if (!id) return;
    var x = lote(id), r = x.r;
    dl.replaceChildren.apply(dl, [['Empieza', SP.fecha(r.fecha_inicio, true)], ['Termina', SP.fecha(r.fecha_conclusion, true), queda(r.fecha_conclusion)],
      ['Valor de subasta', x.txt('valor_subasta')], ['Tasación', x.txt('tasacion')], ['Depósito', x.txt('deposito')], ['Puja mínima', x.txt('puja_minima')], ['Tramos entre pujas', x.txt('tramos')],
      ['Cantidad reclamada', r.cantidad_reclamada != null ? eur(Number(r.cantidad_reclamada)) : r.cantidad_reclamada_texto || '—'],
      ['Pujas', x.l.puja_importe != null ? eur(Number(x.l.puja_importe)) : x.l.puja || r.pujas || '—', r.consultado_utc ? 'consultado el ' + SP.fecha(r.consultado_utc, true) : '']]
      .map(function (f) { return el('div', {}, [el('dt', { text: f[0] }), el('dd', { text: f[1] }), f[2] ? el('dd', { class: 'sv-note', text: f[2] }) : null]); }));
  });

  /* ---------- listado ---------- */
  var verArch = false;
  function deProv(x, p) { return !p.prov || !x.bienes.length || x.bienes.some(function (b) { return SP.provBien(b) === p.prov; }); }
  function visibles() {
    var p = dash.params(), fs = filas('ms_subastas');
    return fs && fs.map(function (s) { return { s: s, x: lote(s.id) }; }).filter(function (o) { return deProv(o.x, p); });
  }
  dash.draw('ms-n', function (e) {
    var v = visibles();
    if (v) e.textContent = v.filter(function (o) { return o.s.estado !== 'archivada'; }).length; else if (dash.data('ms_subastas').status === 'error') e.textContent = '—';
  });
  dash.draw('ms-tabla', function (tb) {
    var v = visibles();
    if (!v) return;
    v = v.filter(function (o) { return (o.s.estado === 'archivada') === verArch; });
    v.sort(function (a, b) { return String(a.x.r.fecha_conclusion || '~').localeCompare(String(b.x.r.fecha_conclusion || '~')); });
    tb.replaceChildren();
    v.forEach(function (o) {
      var s = o.s, x = o.x, c = s.datos && s.datos.proforma ? calcular(s.datos.proforma) : null;
      var ir = function () { abrir(s.id); }, num = function (t) { return el('td', { class: 'num', text: t }); };
      tb.append(el('tr', { class: 'is-click', tabindex: 0, 'aria-label': 'Abrir ' + titulo(x), onclick: ir, onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ir(); } } }, [
        el('td', {}, [el('div', { text: titulo(x) }), el('div', { class: 'sv-muted', text: [x.sub, numLote(s.id)].filter(Boolean).join(' · ') })]),
        el('td', {}, el('span', { class: 'sv-chip ms-est', 'data-e': s.estado, text: nombreEstado(s.estado) })),
        el('td', { class: 'sv-nowrap' }, [el('div', { text: SP.fecha(x.r.fecha_conclusion, false) }), el('div', { class: 'sv-muted', text: queda(x.r.fecha_conclusion) })]),
        num(x.txt('valor_subasta')), num(x.txt('deposito')), num(c ? eur(c.base.compra) : '—'), num(c && c.maxima != null ? eur(red2(c.maxima)) : '—'), num(c ? pct(c.roi) : '—'),
        num(s.n_comentarios), num(s.n_archivos)]));
    });
  });
  dash.draw('ms-candidatas', function (sel) {
    var mk = filas('sp_marcas'), bs = filas('sp_bienes'), ms = filas('ms_subastas'), p = dash.params();
    if (!mk || !bs || !ms || document.activeElement === sel) return;
    var m = SP.mapaMarcas(mk), ya = new Set(ms.map(function (s) { return s.id; })), ids = new Set(), antes = sel.value;
    bs.forEach(function (b) { var id = E.idDe(SP.claveBien(b)); if (!ya.has(id) && SP.estadoBien(m, b) === 'revision') ids.add(id); });
    var ops = Array.from(ids).map(lote).filter(function (x) { return deProv(x, p); }).sort(function (a, b) { return String(a.r.fecha_conclusion || '~').localeCompare(String(b.r.fecha_conclusion || '~')); });
    sel.replaceChildren(el('option', { value: '', text: ops.length ? 'Elige una subasta en revisión (' + ops.length + ')…' : 'No hay más subastas en revisión' }));
    ops.forEach(function (x) { sel.append(el('option', { value: x.id, text: [titulo(x), x.sub, numLote(x.id)].filter(Boolean).join(' · ') })); });
    sel.value = ops.some(function (x) { return x.id === antes; }) ? antes : '';
    $('[data-ms-anadir]').disabled = !sel.value;
  });
  var cand = $('[data-draw="ms-candidatas"]');
  cand.addEventListener('change', function () { $('[data-ms-anadir]').disabled = !cand.value; });
  $('[data-ms-anadir]').addEventListener('click', async function (e) {
    var id = cand.value, b = e.currentTarget;
    if (!id) return;
    b.disabled = true; errorAccion = null;
    try { await ponerEstado(id, 'a_punto'); abrir(id); } catch (x) { errorAccion = msg(x); b.disabled = false; dash.refresh('ms_subastas'); }
  });
  $('[data-ms-archivadas]').addEventListener('click', function () { verArch = !verArch; dash.refresh('ms_subastas'); });

  /* Botón en la ficha de cada inmueble, junto a «En revisión» y «Descartado» */
  SP.pintarMiSubasta = function (c, b) {
    var caja = c.querySelector('[data-b-marca]'), id = E.idDe(SP.claveBien(b));
    if (!caja || !filas('ms_subastas') || abierta() === id) return;
    var s = filaDe(id);
    if (!s && !editor) return;
    var fallo = el('p', { class: 'sv-err', hidden: true });
    caja.append(el('div', { class: 'ms-fila ms-boton' }, [
      s ? el('span', { class: 'sv-chip ms-est', 'data-e': s.estado, text: 'Mis subastas: ' + nombreEstado(s.estado) }) : null,
      el('button', { type: 'button', class: 'sv-btn', text: s ? 'Abrir en Mis subastas' : 'Añadir a Mis subastas', onclick: async function (e) {
        if (s) { abrir(id); return; }
        var bt = e.currentTarget; bt.disabled = true;
        try { await ponerEstado(id, 'a_punto'); abrir(id); } catch (x) { bt.disabled = false; fallo.hidden = false; fallo.textContent = msg(x); }
      } })]), fallo);
  };

  /* ---------- pestaña ---------- */
  var errorAccion = null;
  document.querySelector('[data-ms-ir]').addEventListener('click', function () { dash.setParams({ sp_vista: 'mis', sp_inm: null, sp_sel: null }); });
  $('[data-ms-volver]').addEventListener('click', function () { dash.setParams({ sp_inm: null, sp_sel: null }); });
  /* Va después de los demás onData del panel, así que manda sobre ellos */
  dash.onData(function () {
    var p = dash.params(), mis = esMis(p), id = abierta(), d = dash.data('ms_subastas');
    document.querySelector('[data-ms-ir]').setAttribute('aria-pressed', String(mis));
    document.getElementById('mis-subastas').hidden = !mis;
    document.querySelectorAll('.sv-inm-cab').forEach(function (e) { if (mis) e.hidden = true; });
    if (D && D.id !== id) { if (D.sucio) guardar(D); D = null; }
    if (!mis) return;
    document.querySelectorAll('[data-sp-vista]').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
    document.querySelectorAll('#mapa, #resumen, [data-sp-inm-tab], [data-sp-mapa-ccaa], [data-sp-mapa-todas]').forEach(function (e) { e.hidden = true; });
    document.getElementById('listado').hidden = !id;
    $('[data-ms-lista]').hidden = !!id; $('[data-ms-ficha]').hidden = !id;
    ponerError('[data-ms-err]', d.status === 'error' ? d.message : errorAccion);
    if (id) {
      var s = filaDe(id);
      if (s) cargarDatos(s);
      if (d.status === 'ok') $('[data-ms-trabajo]').hidden = !s;
      if (idForm !== id) { idForm = id; editando = null; form.texto.value = borradores.get(id) || ''; ['[data-ms-err-com]', '[data-ms-err-arch]', '[data-ms-err-estado]'].forEach(function (x) { ponerError(x, null); }); }
      pintarFirma();
      return;
    }
    var v = visibles();
    if (!v) return;
    var nArch = v.filter(function (o) { return o.s.estado === 'archivada'; }).length, n = verArch ? nArch : v.length - nArch, ba = $('[data-ms-archivadas]');
    ba.hidden = !nArch && !verArch; ba.textContent = verArch ? 'Volver a las activas' : 'Ver archivadas (' + nArch + ')';
    $('[data-ms-tabla]').hidden = !n;
    $('[data-ms-vacia]').hidden = !!n;
    $('[data-ms-vacia]').textContent = verArch ? 'No hay subastas archivadas.' : (p.prov ? 'No hay ninguna subasta de ' + SP.nombreProv(p.prov) + '.' : 'Todavía no hay ninguna subasta.') + (editor ? ' Añade una de las que tienes en revisión.' : '');
  });
  E.alCambiar(function (tabla) {
    if (tabla !== 'mis_subastas') dash.refresh(tabla);
    dash.refresh('ms_subastas');
  });
})();
