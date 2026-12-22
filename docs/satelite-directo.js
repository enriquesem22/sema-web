/* Vista satélite en directo, con los servicios del Instituto Geográfico Nacional (no piden clave):
   - la ortofoto PNOA, en cuadros de 256 px (WMTS). Debajo, la misma foto con menos detalle y más extensión, para que no
     se vea vacío al alejar o mover el mapa;
   - encima, los nombres de calles y lugares del mapa base, en una sola imagen de lo que se ve (WMS): en cuadros, el IGN
     los corta por los bordes;
   - si se pide, las parcelas del Catastro en vez de los nombres, con la del inmueble resaltada en azul (WMS de la Dirección
     General del Catastro). Ese servicio corta a veces la conexión sin responder: por eso se reintenta.
   El navegador los pide al abrir la ficha y los guarda en su caché; aquí no se guarda ninguno. No se envía la dirección de
   esta página (no-referrer), solo la zona. Lo usa el dibujo «sp-sat» de pagina.html; si el IGN no responde, avisa con
   «alFallar» y la ficha enseña lo guardado. */
window.SPSAT = window.SPSAT || {};
(function (S) {
  var TAM = 256, RADIO = 6378137, MUNDO = 2 * Math.PI * RADIO;  /* metros de Web Mercator (EPSG:3857) */
  var ZMIN = 6, ESPERA = 8000;
  var ORTO = 'https://www.ign.es/wmts/pnoa-ma?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=OI.OrthoimageCoverage&STYLE=default&TILEMATRIXSET=GoogleMapsCompatible&FORMAT=image/jpeg';
  var NOMBRES = 'https://www.ign.es/wms-inspire/ign-base?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=IGNBaseOrto&STYLES=&SRS=EPSG:3857&FORMAT=image/png&TRANSPARENT=TRUE';
  var CATASTRO = 'https://ovc.catastro.meh.es/Cartografia/WMS/ServidorWMS.aspx?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=Catastro&STYLES=&SRS=EPSG:3857&FORMAT=image/png&TRANSPARENT=TRUE';
  /* Tras un rato sin uso, el servicio rechaza todo durante unos 6-12 s y después va bien: se insiste unos 25 s */
  var ESPERAS = [1500, 1500, 2000, 2000, 2500, 3000, 3000, 4000];
  /* Metros por píxel: más lejos el Catastro ya no dibuja las parcelas; más cerca dibuja también sus calles y números */
  var LEJOS = 1.8, CERCA = 0.42;
  var ZMAX = 20, MARGEN = 0.25;  /* lo que la imagen de los nombres o del Catastro sobresale por cada lado */
  /* margen: parte de lo que se ve que se pide de más por cada lado */
  var CAPAS = [{ id: 'base', margen: 0.8 }, { id: 'orto', margen: 0 }];
  function urlCuadro(z, x, y) { return ORTO + '&TILEMATRIX=' + z + '&TILEROW=' + y + '&TILECOL=' + x; }
  function imagen() {
    var im = document.createElement('img');
    im.alt = ''; im.decoding = 'async'; im.draggable = false; im.referrerPolicy = 'no-referrer'; im.className = 'sv-sat-img';
    return im;
  }

  /* lienzo: donde se ponen los cuadros. punto: {lat, lon}, que queda en el centro del recuadro con el zoom a 1. */
  S.directo = function (lienzo, punto, alFallar) {
    var rad = punto.lat * Math.PI / 180, cos = Math.cos(rad);
    var X0 = punto.lon * Math.PI / 180 * RADIO, Y0 = RADIO * Math.log(Math.tan(Math.PI / 4 + rad / 2));
    var vista = null, fondo = null, reloj = 0, vivo = true, llegados = 0, plazo = 0;
    var capas = CAPAS.map(function (c) {
      var div = document.createElement('div');
      div.className = 'sv-sat-capa';
      lienzo.appendChild(div);
      return { def: c, div: div, cuadros: new Map(), z: null };
    });
    /* Aclara la foto para que se lean las líneas del Catastro */
    var velo = document.createElement('div');
    velo.className = 'sv-sat-velo'; velo.hidden = true;
    lienzo.appendChild(velo);
    /* Coloca un cuadro. Los bordes se redondean a píxeles enteros, para que no se vean líneas entre cuadros. */
    function colocar(q) {
      var v = vista, lado = MUNDO / Math.pow(2, q.z);
      var x = v.ox + (q.x * lado - MUNDO / 2 - X0) * v.pxm, y = v.oy + (Y0 - MUNDO / 2 + q.y * lado) * v.pxm, l = lado * v.pxm;
      var x0 = Math.round(x), y0 = Math.round(y);
      q.im.style.left = x0 + 'px'; q.im.style.top = y0 + 'px';
      q.im.style.width = (Math.round(x + l) - x0) + 'px'; q.im.style.height = (Math.round(y + l) - y0) + 'px';
    }
    function colocarFondo() {
      var w = fondo.metros * vista.pxm / cos, h = w * fondo.aspecto;
      fondo.im.style.width = w + 'px'; fondo.im.style.height = h + 'px';
      fondo.im.style.left = (vista.ox - w / 2) + 'px'; fondo.im.style.top = (vista.oy - h / 2) + 'px';
    }
    function quitar(k, clave) { k.cuadros.get(clave).im.remove(); k.cuadros.delete(clave); }
    /* Los cuadros de otro nivel de zoom se quedan debajo hasta que han llegado todos los del nuevo */
    function limpiar(k) {
      var faltan = false;
      k.cuadros.forEach(function (q) { if (q.z === k.z && !q.fin) faltan = true; });
      if (!faltan) Array.from(k.cuadros.keys()).forEach(function (c) { if (k.cuadros.get(c).z !== k.z) quitar(k, c); });
    }
    function caer() {
      if (!vivo) return;
      api.quitar();
      alFallar();
    }
    function crear(k, z, x, y, clave) {
      var im = imagen(), q = { im: im, z: z, x: x, y: y, fin: false, intentos: 0 }, src = urlCuadro(z, x, y);
      im.style.visibility = 'hidden';  /* así no se ve el icono de imagen rota */
      im.onload = function () {
        if (!vivo) return;
        q.fin = true; im.style.visibility = '';
        llegados++; clearTimeout(plazo);
        limpiar(k);
      };
      im.onerror = function () {
        if (!vivo || k.cuadros.get(clave) !== q) return;
        if (q.intentos++ < 1) { setTimeout(function () { if (vivo && k.cuadros.get(clave) === q) im.src = src + '&r=1'; }, 1200); return; }
        q.fin = true;
        limpiar(k);
        /* Si no ha llegado ninguna foto y ya no queda ninguna pendiente, el servicio no está disponible */
        if (!llegados && capas.every(function (c) { return Array.from(c.cuadros.values()).every(function (o) { return o.fin; }); })) caer();
      };
      k.cuadros.set(clave, q);
      colocar(q);
      im.src = src;
      k.div.appendChild(im);
    }
    function pedir() {
      reloj = 0;
      if (!vivo || !vista) return;
      var v = vista, dpr = Math.min(2, window.devicePixelRatio || 1);
      capas.forEach(function (k) {
        /* La foto, al nivel más parecido a los píxeles de la pantalla; la base, de tres en tres niveles, al menos dos por debajo */
        var z = Math.max(ZMIN, Math.min(ZMAX, Math.round(Math.log2(MUNDO * v.pxm / TAM) + Math.log2(dpr))));
        if (k.def.id === 'base') z = Math.max(ZMIN, Math.floor((z - 2) / 3) * 3);
        k.z = z;
        var n = Math.pow(2, z), l = MUNDO / n * v.pxm;
        var izq = v.ox - (MUNDO / 2 + X0) * v.pxm, arr = v.oy + (Y0 - MUNDO / 2) * v.pxm;
        var mx = v.W * k.def.margen, my = v.H * k.def.margen;
        var x0 = Math.floor((-mx - izq) / l), x1 = Math.floor((v.W + mx - izq) / l), y0 = Math.floor((-my - arr) / l), y1 = Math.floor((v.H + my - arr) / l);
        Array.from(k.cuadros.keys()).forEach(function (c) {
          var q = k.cuadros.get(c);
          if (q.z === z ? q.x < x0 - 1 || q.x > x1 + 1 || q.y < y0 - 1 || q.y > y1 + 1 : !q.fin) quitar(k, c);
        });
        var cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, lista = [];
        for (var y = Math.max(0, y0); y <= Math.min(n - 1, y1); y++) for (var x = Math.max(0, x0); x <= Math.min(n - 1, x1); x++) lista.push([x, y]);
        /* primero los del centro, donde está el inmueble */
        lista.sort(function (a, b) { return Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy); });
        lista.forEach(function (p) { var c = z + '/' + p[0] + '/' + p[1]; if (!k.cuadros.has(c)) crear(k, z, p[0], p[1], c); });
        limpiar(k);
      });
    }
    /* Una sola imagen de lo que se ve (nombres o Catastro). Se mueve y se amplía con el mapa hasta que llega la de la zona
       nueva. def: url, esperas (ms antes de cada reintento), pausa (ms sin mover el mapa antes de pedir otra) y avisar(estado) */
    function superpuesta(def) {
      var div = document.createElement('div'), puesta = null, pedida = null, reloj = 0, tope = 0, ver = false;
      div.className = 'sv-sat-capa'; div.hidden = true;
      lienzo.appendChild(div);
      function colocar() {
        var v = vista, n = puesta, esc = v.pxm / n.pxm;
        n.im.style.left = (v.ox + (n.x0 - X0) * v.pxm) + 'px'; n.im.style.top = (v.oy + (Y0 - n.y1) * v.pxm) + 'px';
        n.im.style.width = (n.w * esc) + 'px'; n.im.style.height = (n.h * esc) + 'px';
        n.im.style.visibility = esc > 0.55 && esc < 1.8 ? '' : 'hidden';
      }
      function sirve(n) {
        var v = vista;
        if (!n || Math.abs(n.pxm / v.pxm - 1) > 0.08) return false;
        var x0 = X0 - v.ox / v.pxm, y1 = Y0 + v.oy / v.pxm, tol = 2 / v.pxm;
        return x0 >= n.x0 - tol && y1 <= n.y1 + tol && x0 + v.W / v.pxm <= n.x0 + n.w / n.pxm + tol && y1 - v.H / v.pxm >= n.y1 - n.h / n.pxm - tol;
      }
      function soltar() { clearTimeout(tope); if (pedida) pedida.im.onload = pedida.im.onerror = null; pedida = null; }
      function intentar(n, k) {
        var im = n.im = imagen();
        function mal() {
          if (pedida !== n) return;
          clearTimeout(tope); im.onload = im.onerror = null;
          if (k < def.esperas.length) { if (k) def.avisar('tarda'); tope = setTimeout(function () { if (pedida === n) intentar(n, k + 1); }, def.esperas[k]); return; }
          pedida = null;
          def.avisar('fallo');
        }
        im.onload = function () {
          if (!vivo || pedida !== n) return;
          clearTimeout(tope);
          if (puesta) puesta.im.remove();
          puesta = n; pedida = null;
          colocar();
          div.appendChild(im);
          def.avisar('listo');
        };
        im.onerror = mal;
        tope = setTimeout(mal, 12000);
        im.src = def.url + '&WIDTH=' + n.w + '&HEIGHT=' + n.h + '&BBOX=' + [n.x0, n.y1 - n.h / n.pxm, n.x0 + n.w / n.pxm, n.y1].map(function (c) { return c.toFixed(2); }).join(',') + (k ? '&r=' + k : '');
      }
      function pedir() {
        reloj = 0;
        if (!vivo || !ver || !vista) return;
        if (sirve(puesta)) { soltar(); def.avisar('listo'); return; }
        if (sirve(pedida)) return;
        soltar();
        var v = vista;
        pedida = { pxm: v.pxm, w: Math.round(v.W * (1 + 2 * MARGEN)), h: Math.round(v.H * (1 + 2 * MARGEN)),
          x0: X0 - (v.ox + v.W * MARGEN) / v.pxm, y1: Y0 + (v.oy + v.H * MARGEN) / v.pxm };
        def.avisar('cargando');
        intentar(pedida, 0);
      }
      return {
        pintar: function (si) {
          if (si !== ver) { ver = si; div.hidden = !si; if (!si) { clearTimeout(reloj); reloj = 0; soltar(); } }
          if (!si) return;
          if (puesta) colocar();
          clearTimeout(reloj); reloj = setTimeout(pedir, puesta || pedida ? def.pausa : 90);
        },
        hay: function () { return !!puesta; },
        quitar: function () { clearTimeout(reloj); soltar(); div.remove(); }
      };
    }
    function nada() {}
    var nombres = superpuesta({ url: NOMBRES, esperas: [], pausa: 300, avisar: nada }), catastro = null, avisarCatastro = nada;
    function pintarSuperpuestas() {
      if (!vista) return;
      var mpp = cos / vista.pxm, lejos = mpp > LEJOS;
      if (catastro) { catastro.pintar(!lejos); if (lejos) avisarCatastro('lejos'); }
      velo.hidden = !catastro || lejos || !catastro.hay();
      nombres.pintar(!catastro || mpp > CERCA);  /* de cerca, el Catastro ya pone sus calles y números */
    }
    var api = {
      /* t: transformación de d3.zoom; mpp0: metros por píxel con el zoom a 1 */
      pintar: function (t, W, H, mpp0) {
        if (!vivo) return;
        vista = { ox: t.x + t.k * W / 2, oy: t.y + t.k * H / 2, pxm: t.k * cos / mpp0, W: W, H: H };
        capas.forEach(function (k) { k.cuadros.forEach(colocar); });
        if (fondo) colocarFondo();
        if (!reloj) reloj = setTimeout(pedir, 90);  /* no se piden los cuadros de cada paso intermedio del zoom */
        pintarSuperpuestas();
      },
      /* Pone o quita las parcelas. ref: referencia catastral de la parcela que se resalta, si se sabe.
         avisar(estado): 'cargando', 'tarda' (sigue intentándolo), 'listo', 'fallo' o 'lejos' */
      ponerCatastro: function (si, ref, avisar) {
        if (!vivo || !!catastro === si) return;
        if (catastro) { catastro.quitar(); catastro = null; }
        avisarCatastro = avisar || nada;
        if (si) catastro = superpuesta({ url: CATASTRO + (/^[0-9A-Z]{14}$/.test(ref || '') ? '&REFCAT=' + ref : ''), esperas: ESPERAS, pausa: 600, avisar: function (e) { velo.hidden = !catastro || !catastro.hay(); avisarCatastro(e); } });
        pintarSuperpuestas();
      },
      /* La foto aérea guardada, centrada en el inmueble, se ve debajo mientras llegan los cuadros */
      ponerFondo: function (foto) {
        if (!vivo || fondo || !vista) return;
        var im = imagen();
        im.src = foto.src;
        fondo = { im: im, metros: foto.metros, aspecto: foto.aspecto };
        colocarFondo();
        lienzo.insertBefore(im, lienzo.firstChild);
      },
      quitar: function () {
        vivo = false; clearTimeout(reloj); clearTimeout(plazo);
        capas.forEach(function (k) { k.cuadros.forEach(function (q) { q.im.onload = q.im.onerror = null; q.im.remove(); }); k.cuadros.clear(); k.div.remove(); });
        nombres.quitar(); if (catastro) catastro.quitar(); velo.remove();
        if (fondo) fondo.im.remove();
      }
    };
    plazo = setTimeout(function () { if (!llegados) caer(); }, ESPERA);
    return api;
  };
})(window.SPSAT);
