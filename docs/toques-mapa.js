/* Toques en los mapas (móvil y tableta). Un toque abre el punto más cercano al dedo, hasta 24 px, sin exigir acertar en
   el propio círculo. Se decide al levantar el dedo y se anula el clic simulado, porque en iPhone y iPad el primer toque
   puede quedarse en enseñar el recuadro de datos. En pantallas táctiles los puntos se dibujan más grandes (escalaPt). */
window.SP = window.SP || {};
(function (SP) {
  SP.tactil = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  SP.escalaPt = SP.tactil ? 1.4 : 1;
  SP.toquesMapa = function (svg, selector) {
    var ini = null, RADIO = 24, TEMBLOR = 12;
    svg.addEventListener('touchstart', function (e) {
      var t = e.touches[0];
      ini = e.touches.length === 1 ? { id: t.identifier, x: t.clientX, y: t.clientY, en: Date.now() } : null;
    }, { capture: true, passive: true });
    svg.addEventListener('touchmove', function (e) {
      var t = e.touches[0];
      if (ini && (e.touches.length > 1 || Math.hypot(t.clientX - ini.x, t.clientY - ini.y) > TEMBLOR)) ini = null;
    }, { capture: true, passive: true });
    svg.addEventListener('touchcancel', function () { ini = null; }, { capture: true, passive: true });
    svg.addEventListener('touchend', function (e) {
      var i = ini, t = e.changedTouches[0];
      ini = null;
      if (!i || e.touches.length || t.identifier !== i.id || Date.now() - i.en > 700) return;
      var mejor = null, dMejor = RADIO;
      svg.querySelectorAll(selector).forEach(function (g) {
        var c = g.querySelector('circle:last-of-type').getBoundingClientRect();
        var d = Math.hypot(c.left + c.width / 2 - t.clientX, c.top + c.height / 2 - t.clientY);
        if (d <= dMejor) { dMejor = d; mejor = g; }  // a igual distancia, el que está encima
      });
      if (!mejor) return;
      if (e.cancelable) e.preventDefault();
      setTimeout(function () { mejor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); }, 0);
    }, { capture: true, passive: false });
  };
})(window.SP);
