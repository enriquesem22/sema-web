/* Pone legibles las direcciones que el Portal da en mayúsculas o abreviadas («CL GAVILAN Nº 24» → «Calle Gavilan 24»).
   Solo cambia la forma: el texto original sigue en la ficha, tal como lo publica el portal. */
(function (S) {
  'use strict';
  const MIN = new Set('de del la las los el y e o i en a al con sin por para des dels les els esquina número núm num planta puerta piso escalera portal bajo bajos sótano sotano plaza esc pl pta'.split(' '));
  const TIPO = [
    [/^(?:C\/\.?\s*|CL\.?\s+|CL\.(?=\S)|CALLE\s+|C\.\s*\/\s*|C\.\s+)/iu, 'Calle '], [/^(?:AVDA\.?|AVD\.?|AV\.?|AVENIDA|AVINGUDA)\s+(?=\S)/iu, null], [/^(?:PZA?\.?|PL[ZA]*\.?|PLAZA)\s+/iu, 'Plaza '],
    [/^(?:PS\.?\s+|Pº\s*|P\.º\s*|PASEO\s+)/iu, 'Paseo '], [/^(?:CTRA\.?|CR|CARRETERA)\s+/iu, 'Carretera '], [/^(?:URB\.?|UR|URBANIZACI[OÓ]N)\s+/iu, 'Urbanización '], [/^(?:RDA?\.?|RONDA)\s+/iu, 'Ronda '],
    [/^(?:TRAV?\.?|TR|TRV)\s+/iu, 'Travesía '], [/^(?:CMNO\.?|CM|CAMINO)\s+/iu, 'Camino '], [/^(?:PG|POLIG\.?|POL)\s+/iu, 'Polígono ']];
  const letras = t => t.match(/\p{L}/gu) || [], mayus = t => /\p{Lu}/u.test(t) && t === t.toUpperCase(), minus = t => /\p{Ll}/u.test(t) && t === t.toLowerCase();
  const cap = t => t.replace(/\p{L}/u, c => c.toUpperCase());
  const palabra = (p, i) => {
    const q = p.toLowerCase(); let m = /^([^\p{L}\p{N}_]*\d+[ºª°])([a-z])([^\p{L}\p{N}_]*)$/u.exec(q);
    if (m) return m[1] + ' ' + m[2].toUpperCase() + m[3];
    if (i && MIN.has(q.replace(/[^\p{L}\p{N}_·'’]/gu, ''))) return q;
    if (/^[^\p{L}\p{N}]*\d+[ºª°]?[a-z]?[^\p{L}\p{N}]*$/u.test(q)) return /\d[a-z][^\p{L}\p{N}_]*$/u.test(q) && !/[ºª°]/.test(q) ? p.toUpperCase() : q;
    if (/^(?:[a-z]|[bcdfghjklmnpqrstvwxz]{2}|ii|iii|iv|vi|vii|viii|ix|xi|xii|xx|xxi)[^\p{L}\p{N}]*$/u.test(q)) return p.toUpperCase();
    if (/^s\/n[^\p{L}\p{N}]*$/u.test(q)) return q;
    m = /^([ld])(['’])([\p{L}\p{N}_])(.*)$/u.exec(q); if (m && i) return m[1] + m[2] + m[3].toUpperCase() + m[4];
    return q.includes('-') ? q.split('-').map(cap).join('-') : cap(q);
  };
  const pelar = (t, cs) => { let a = 0, b = t.length; while (a < b && cs.includes(t[a])) a++; while (b > a && cs.includes(t[b - 1])) b--; return t.slice(a, b); };

  S.bonita = s => {
    if (!s) return null; s = pelar(String(s).replace(/\s+/g, ' '), ' .,;-'); if (!s) return null;
    s = s.replace(/^ALLE\s/, 'CALLE ').replace(/\s+Es:([\p{L}\p{N}_]+)\s+Pl:0*([\p{L}\p{N}_]+)\s+Pt:0*([\p{L}\p{N}_]+)/gu, (_, e, p, t) => ', esc. ' + e + ', planta ' + (p === '0' ? 'baja' : p) + ', pta. ' + t);
    const ls = letras(s), grita = ls.length && ls.filter(c => /\p{Lu}/u.test(c)).length / ls.length > .6;
    for (const [r, t] of TIPO) { const m = r.exec(s); if (m) { s = (t || (/^AVINGUDA/i.test(m[0]) ? 'Avinguda ' : 'Avenida ')) + s.slice(m[0].length); break; } }
    s = s.replace(/,?\s*(?<![\p{L}\p{N}_])(?:N[ºª°]\.?|N[UÚ]M(?:ERO)?\.?|N\.[ºª]?)\s*(?=\d)/giu, ' ').replace(/(?<![\p{L}\p{N}_])N\.?\s*[ºª°]\s*(?=\d)/giu, ' ').replace(/\s+,/g, ',').replace(/,(?=[^\s\d])/g, ', ').replace(/\s+/g, ' ');
    s = pelar(s, ' ,.;'); if (!s) return null; const ps = s.split(' ');
    if (grita) return ps.map((p, i) => i && /\d[ºª°]$/.test(ps[i - 1]) && pelar(p, ',.').length === 1 ? p.toUpperCase() : palabra(p, i)).join(' ');
    s = ps.map((p, i) => (p.length > 3 && mayus(p) && /^\p{L}+$/u.test(p)) || (i && p.length > 1 && mayus(p) && MIN.has(p.toLowerCase())) ? palabra(p, i) : p).join(' ');
    return s[0].toUpperCase() + s.slice(1);
  };
  /* Municipio o localidad: «HOSPITALET DE LLOBREGAT, L'» → «L'Hospitalet de Llobregat» */
  S.sitio = s => {
    if (!s) return null; s = pelar(String(s).replace(/\s+/g, ' '), ' .'); if (!/[A-Za-z]/.test(s)) return null;
    s = s.replace(/^(.*?),? \(?([LE][LS]?['’])\)?$/, '$2$1');
    return mayus(s) || minus(s) ? s.split(' ').map(palabra).join(' ') : s;
  };
})(window.S);
