/* SeMá Deal Finder. Utilidades comunes: textos, números, fechas, iconos y memoria del navegador. */
window.S = window.S || {};
(function (S) {
  'use strict';
  const D = document;
  S.$ = (q, de) => (de || D).querySelector(q);
  S.$$ = (q, de) => Array.from((de || D).querySelectorAll(q));

  /* --- HTML: todo lo que se interpola va escapado salvo lo que ya sale de S.h --- */
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  S.esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ESC[c]);
  class Html { constructor(t) { this.t = t; } toString() { return this.t; } }
  const pasa = v => v == null || v === false || v === true ? '' : v instanceof Html ? v.t : Array.isArray(v) ? v.map(pasa).join('') : S.esc(v);
  /* Dentro de un atributo, un sí o no se escribe (aria-pressed="true"); en el texto, no */
  S.h = (p, ...v) => new Html(p.reduce((a, x, i) => a + (typeof v[i - 1] === 'boolean' && p[i - 1].endsWith('="') ? String(v[i - 1]) : pasa(v[i - 1])) + x));
  S.crudo = t => new Html(t);
  S.pon = (el, html) => { if (el) el.innerHTML = pasa(html); return el; };
  S.nodo = html => { const t = D.createElement('template'); t.innerHTML = pasa(html).trim(); return t.content.firstElementChild; };
  S.url = u => /^https?:\/\//i.test(u || '') ? u : null;

  /* --- números --- */
  const N0 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0, useGrouping: 'always' });
  const N2 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' });
  const N1 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1, useGrouping: 'always' });
  S.num = n => n == null || isNaN(n) ? '—' : N0.format(Math.round(n) || 0);
  S.eur = n => n == null || isNaN(n) ? '—' : N0.format(Math.round(n) || 0) + '\u00a0€';
  S.eur2 = n => n == null || isNaN(n) ? '—' : (Math.round(n * 100) % 100 === 0 ? N0 : N2).format(n) + '\u00a0€';
  S.corto = n => n == null ? '—' : n >= 999500 ? N1.format(n / 1e6) + '\u00a0M€' : n >= 10000 ? N0.format(n / 1000) + '\u00a0mil\u00a0€' : N0.format(n) + '\u00a0€';
  S.mini = n => n == null ? '' : n >= 999500 ? N1.format(n / 1e6) + ' M' : n >= 1000 ? N0.format(n / 1000) + ' k' : N0.format(n);
  S.pct = (n, d) => n == null || isNaN(n) ? '—' : (d ? N1 : N0).format(n) + '\u00a0%';
  S.leerNum = t => {
    let s = String(t == null ? '' : t).replace(/[^\d.,-]/g, '');
    if (!/\d/.test(s)) return null;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    const n = parseFloat(s); return isNaN(n) ? null : n;
  };
  S.norm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  S.varios = (n, uno, muchos) => S.num(n) + ' ' + (n === 1 ? uno : muchos);
  S.mediana = xs => { const a = xs.filter(x => x != null && !isNaN(x)).sort((x, y) => x - y), n = a.length; return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : null; };
  S.mayus = t => t ? t[0].toUpperCase() + t.slice(1) : '';
  S.minus = t => t ? t[0].toLowerCase() + t.slice(1) : '';

  /* --- fechas, siempre en hora de Madrid --- */
  const TZ = 'Europe/Madrid', F = o => new Intl.DateTimeFormat('es-ES', Object.assign({ timeZone: TZ }, o));
  const fDia = F({ day: 'numeric', month: 'short' }), fDiaL = F({ weekday: 'long', day: 'numeric', month: 'long' }), fAnio = F({ day: 'numeric', month: 'short', year: 'numeric' });
  const fHora = F({ hour: '2-digit', minute: '2-digit' }), fSem = F({ weekday: 'long' }), fSemC = F({ weekday: 'short' }), fMes = F({ month: 'long', year: 'numeric' });
  const fIso = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
  const d = x => x instanceof Date ? x : new Date(x);
  S.diaIso = x => fIso.format(d(x));
  S.fecha = x => fDia.format(d(x)).replace('.', '');
  S.fechaLarga = x => S.mayus(fDiaL.format(d(x)).replace(',', ''));
  S.fechaAnio = x => fAnio.format(d(x)).replace('.', '');
  S.hora = x => fHora.format(d(x));
  S.semana = x => fSem.format(d(x));
  S.semanaCorta = x => fSemC.format(d(x)).replace('.', '');
  S.mes = x => S.mayus(fMes.format(d(x)));
  S.fechaHora = x => S.fecha(x) + ', ' + S.hora(x);
  S.ahora = () => Date.now();
  S.diasHasta = x => Math.round((Date.parse(S.diaIso(x)) - Date.parse(S.diaIso(S.ahora()))) / 864e5);
  S.diaRel = x => { const n = S.diasHasta(x); return n === 0 ? 'hoy' : n === 1 ? 'mañana' : n === -1 ? 'ayer' : null; };
  /* «Cierra el lunes 28 de diciembre» en pequeño: hoy · mañana · lun 28 dic */
  S.diaCorto = x => S.diaRel(x) ? S.mayus(S.diaRel(x)) : S.mayus(S.semanaCorta(x)) + ' ' + S.fecha(x);
  S.queda = x => {
    const ms = d(x) - S.ahora(); if (isNaN(ms)) return '';
    if (ms <= 0) return 'ha terminado';
    const h = Math.floor(ms / 36e5), m = Math.floor(ms / 6e4);
    return h < 1 ? (m <= 1 ? 'queda 1 min' : 'quedan ' + m + ' min') : h < 48 ? (h === 1 ? 'queda 1 hora' : 'quedan ' + h + ' horas') : 'quedan ' + Math.floor(h / 24) + ' días';
  };
  /* Lo mismo en corto, para las listas: en 2 días · en 5 horas · en 40 min */
  S.falta = x => S.queda(x).replace(/^quedan?/, 'en');
  S.hace = x => { const n = -S.diasHasta(x); return n <= 0 ? 'hoy' : n === 1 ? 'ayer' : 'hace ' + n + ' días'; };

  /* --- memoria del navegador: solo comodidades (cómo ves la lista, comentarios a medio escribir). Los datos, en la base --- */
  const CLAVE = 'sema-deal-finder-1'; let mem = {};
  try { mem = JSON.parse(localStorage.getItem(CLAVE) || '{}') || {}; } catch (e) { mem = {}; }
  S.memoria = {
    ver: k => mem[k],
    poner(k, v) { if (v === undefined) delete mem[k]; else mem[k] = v; try { localStorage.setItem(CLAVE, JSON.stringify(mem)); return true; } catch (e) { return false; } },
    borrar() { mem = {}; try { localStorage.removeItem(CLAVE); } catch (e) { } }
  };

  /* --- avisos entre módulos --- */
  const oyentes = {};
  S.on = (e, f) => { (oyentes[e] = oyentes[e] || []).push(f); };
  S.off = (e, f) => { oyentes[e] = (oyentes[e] || []).filter(x => x !== f); };
  S.emitir = (e, x) => (oyentes[e] || []).slice().forEach(f => f(x));

  /* --- iconos: trazo de 1,6 en una cuadrícula de 24, esquinas vivas como el logotipo --- */
  const I = {
    hoy: '<path d="M4 20v-7l4-1.5V20M10 20V9l5-6v17M18 20v-9l3 1v8"/>',
    subastas: '<path d="M3.5 4h7v7h-7zM13.5 4h7v7h-7zM3.5 14h7v6h-7zM13.5 14h7v6h-7z"/>',
    revision: '<path d="M6 21V3.5h12.5l-3.5 5 3.5 5H6"/>',
    mis: '<path d="M4 20h16M6 20V10h4v10M14 20V4h4v16"/>',
    pizarra: '<path d="M3.5 4h17v11.5h-17zM12 15.5V20M8 20h8M7 7.5h3.5M10.5 7.5v4.5h3M13.5 12H17"/>',
    gastos: '<path d="M5.5 3.5h13v17l-2.2-1.6-2.15 1.6-2.15-1.6-2.15 1.6-2.15-1.6-2.2 1.6zM9 8h6M9 12h6"/>',
    calendario: '<path d="M4 5.5h16V20H4zM4 10h16M8 3v4M16 3v4"/>',
    historico: '<path d="M4 4v16h16M8 16l4-5 3 2.5L20 7"/>',
    descartadas: '<path d="M5 6.5h14M9.5 6.5V4h5v2.5M7 6.5 8 20h8l1-13.5"/>',
    mas: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    buscar: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
    cerrar: '<path d="m5 5 14 14M19 5 5 19"/>',
    atras: '<path d="M15 4.5 7.5 12l7.5 7.5"/>',
    siguiente: '<path d="M9 4.5 16.5 12 9 19.5"/>',
    abajo: '<path d="m5 9 7 7 7-7"/>',
    filtros: '<path d="M4 6.5h9M17.5 6.5H20M4 12h3M11.5 12H20M4 17.5h9M17.5 17.5H20"/><path d="M13 4.5h4.5v4H13zM7 10h4.5v4H7zM13 15.5h4.5v4H13z"/>',
    mapa: '<path d="M3.5 6 9 4l6 2 5.5-2v14L15 20l-6-2-5.5 2zM9 4v14M15 6v14"/>',
    tabla: '<path d="M3.5 5h17v14h-17zM3.5 10h17M3.5 14.5h17M9.5 5v14"/>',
    tarjetas: '<path d="M3.5 4.5h17v6h-17zM3.5 13.5h17v6h-17zM10 4.5v6M10 13.5v6"/>',
    ver: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.6"/>',
    ok: '<path d="m4.5 12.5 5 5L19.5 6.5"/>',
    deshacer: '<path d="M8 5 4 9l4 4M4 9h10.5a5.5 5.5 0 0 1 0 11H8"/>',
    descargar: '<path d="M12 4v11M7 10.5l5 5 5-5M4.5 20h15"/>',
    documento: '<path d="M6 3h8l4.5 4.5V21H6zM14 3v4.5h4.5M9 12.5h6M9 16h6"/>',
    foto: '<path d="M3.5 5h17v14h-17zM3.5 16l5-5 4 4 3-3 5 4.5"/><circle cx="15.5" cy="9" r="1.4"/>',
    comentario: '<path d="M4 4.5h16v11.5h-9L6.5 20v-4H4z"/>',
    lapiz: '<path d="M4 20l1-4.5L16 4.5l3.5 3.5-11 11zM13.5 7l3.5 3.5"/>',
    fuera: '<path d="M10 5H5v14h14v-5M13.5 4H20v6.5M20 4l-9.5 9.5"/>',
    copiar: '<path d="M8.5 8.5H20V20H8.5zM15.5 8.5V4H4v11.5h4.5"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.4v.2"/>',
    alerta: '<path d="M12 3.5 21.5 20h-19zM12 9.5V14M12 16.8v.2"/>',
    reloj: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
    ajustar: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    acercar: '<path d="M12 5v14M5 12h14"/>', alejar: '<path d="M5 12h14"/>',
    punto: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.2"/>',
    equipo: '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 19.5c.5-4 3-5.5 6.5-5.5s6 1.5 6.5 5.5M16 5.3a3.5 3.5 0 0 1 0 6.4M17.5 14.3c2.5.600 3.7 2.3 4 5.2"/>',
    subir: '<path d="M12 20V6M6.5 11 12 5.5 17.5 11"/>', bajar: '<path d="M12 4v14M6.5 13l5.5 5.5 5.5-5.5"/>',
    puntos: '<path d="M5.5 12h.01M12 12h.01M18.5 12h.01" stroke-width="3" stroke-linecap="round"/>',
    fijar: '<path d="M9 3.5h6l-1 6 3.5 3.5h-11L10 9.5zM12 13v7.5"/>',
    capas: '<path d="m12 3.5 9 5-9 5-9-5zM3 13l9 5 9-5"/>',
    parar: '<path d="M8 5v14M16 5v14"/>',
    salir: '<path d="M10 4.5H5v15h5M14.500 8 19 12l-4.500 4M19 12H9.500"/>',
    satelite: '<path d="M3.500 20.500h17M12 17.500V20.500M12 3.500a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM5 10.500h14M12 3.500c-4.200 4-4.200 10 0 14M12 3.500c4.200 4 4.200 10 0 14"/>',
    archivo: '<path d="M4 4.500h16v4H4zM5.500 8.500V20h13V8.500M10 12.500h4"/>',
    persona: '<circle cx="12" cy="8.500" r="3.800"/><path d="M4.500 20c.6-4.300 3.300-6 7.500-6s6.900 1.700 7.500 6"/>'
  };
  S.i = (n, cl) => S.crudo('<svg class="ico' + (cl ? ' ' + cl : '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (I[n] || '') + '</svg>');
  S.marcaSvg = cl => S.crudo('<svg class="' + (cl || 'isotipo') + '" viewBox="0 0 239 258" aria-hidden="true" focusable="false"><path fill="currentColor" d="M0 180 31 170V258H0zM57 114 151 0V258H130V60L78 122V258H57zM169 77 239 95V221H218V110L164 97z"/></svg>');

  S.esperar = (f, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };
  S.movil = () => window.matchMedia('(max-width: 759px)').matches;
  S.quieto = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  S.copiar = async t => {
    try { await navigator.clipboard.writeText(t); return true; } catch (e) {
      const a = D.createElement('textarea'); a.value = t; a.setAttribute('readonly', ''); a.style.cssText = 'position:fixed;top:0;opacity:0';
      (S.$$('dialog[open]').pop() || D.body).appendChild(a); a.select(); let ok = false; try { ok = D.execCommand('copy'); } catch (x) { } a.remove(); return ok;
    }
  };
})(window.S);
