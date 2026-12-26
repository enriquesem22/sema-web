/* Descargar del BOE con tu sesión. El botón llama a la función de Supabase «lanzar-descarga», que lanza en GitHub el flujo
   «SeMá BOE»: se ejecuta en el PC del titular, baja lo que está en revisión y sube el resultado a la web. Aquí se pide, se
   sigue cómo va y, al terminar, se ponen al día pujas y documentos. Solo editores (lo comprueba también la función). */
(function (S) {
  'use strict';
  const h = S.h, A = window.SEMA_ALMACEN, CADA = 15000, MAXIMO = 3 * 36e5, B = { fase: '', desde: null, msg: '', vivo: false };
  const espera = ms => new Promise(r => setTimeout(r, ms));
  const poner = (fase, o) => { Object.assign(B, { fase, vivo: /^(pidiendo|cola|descargando)$/.test(fase) }, o || {}); S.$$('[data-boe]').forEach(b => S.pon(b, S.boeBoton())); S.emitir('boe-estado'); };
  S.boeBoton = () => B.fase === 'cola' ? h`${S.i('reloj')}Descarga en cola` : B.vivo ? h`<span class="giro" aria-hidden="true"></span>Descargando…` : h`${S.i('descargar')}Descargar del BOE`;
  const minutos = x => x ? (S.ahora() - Date.parse(x)) / 6e4 : 0, cuando = x => S.diasHasta(x) === 0 ? 'las ' + S.hora(x) : 'el ' + S.fecha(x) + ' a las ' + S.hora(x);

  /* Sigue una ejecución hasta que termina. pedida: cuándo se lanzó, para reconocer la nuestra */
  const seguir = async (pedida, id) => {
    const t0 = Date.now(); let fallos = 0;
    while (Date.now() - t0 < MAXIMO) {
      let x = null; try { const r = await A.funcion('lanzar-descarga', { accion: 'estado' }), xs = (r && r.ejecuciones) || []; x = id ? xs.find(q => q.id === id) : xs.find(q => q.evento === 'workflow_dispatch' && Date.parse(q.creada) >= Date.parse(pedida) - 120000); fallos = 0; } catch (e) { if (++fallos > 5) throw e; }
      if (x) {
        id = x.id;
        if (x.estado === 'completed') { await S.releerBoe().catch(() => { }); const bien = x.resultado === 'success', nadie = x.resultado === 'cancelled'; poner(bien ? 'listo' : nadie ? 'anulada' : 'fallo'); if (!S.$('.v-boe')) S.aviso(bien ? 'Descarga del BOE terminada: pujas y documentos al día' : nadie ? 'La descarga del BOE se ha anulado sin empezar' : 'La descarga del BOE ha terminado con un error', { icono: bien ? 'ok' : 'alerta', accion: 'Ver', ms: 12000, hacer: S.ventanaBoe }); return; }
        if (x.estado === 'in_progress') poner('descargando', { desde: x.empezada || x.creada }); else poner('cola', { desde: x.creada });
      }
      await espera(x && x.estado !== 'in_progress' && minutos(x.creada) > 10 ? 120000 : CADA);   // si lleva rato en cola, se pregunta menos
    }
    poner('');
  };
  const lanzar = async () => {
    if (B.vivo || S.soloMira()) return; if (typeof A.funcion !== 'function') return poner('error', { msg: 'En modo local no se puede lanzar: solo en la web publicada.' }); poner('pidiendo');
    try {
      const r = await A.funcion('lanzar-descarga', { accion: 'lanzar' }); if (r && r.sin_revision) return poner('error', { msg: 'No tienes nada en revisión.' });
      if (r && r.ya_en_marcha) { poner('cola', { desde: (r.ejecucion || {}).creada }); return await seguir(null, r.ejecucion && r.ejecucion.id); }
      if (!r || !r.lanzada) throw new Error('no ha respondido como se esperaba'); poner('cola', { desde: r.pedida }); await seguir(r.pedida, null);
    } catch (e) { poner('error', { msg: 'No se ha podido lanzar: ' + String((e && e.message) || e).slice(0, 200) }); }
  };
  /* Al entrar: si hay una descarga en marcha, lanzada desde aquí o desde GitHub, seguirla */
  S.boeAlEntrar = () => { if (!S.editor || typeof A.funcion !== 'function') return; A.funcion('lanzar-descarga', { accion: 'estado' }).then(r => { const xs = (r && r.ejecuciones) || [], x = xs.find(q => q.estado !== 'completed'); B.ultima = xs[0] || null; if (x && !B.vivo) { poner(x.estado === 'in_progress' ? 'descargando' : 'cola', { desde: x.empezada || x.creada }); seguir(null, x.id).catch(() => poner('')); } }, () => { }); };

  const ESTADO = {
    '': () => B.ultima && B.ultima.resultado === 'cancelled' ? ['alerta', h`<b>La última, del ${S.fecha(B.ultima.creada)}, se anuló sin que tu ordenador la recogiera.</b> Antes de lanzar otra, comprueba que está en marcha la tarea «SeMaBOE-GitHub-Runner» en el Programador de tareas de Windows.`] : null,
    pidiendo: () => ['', 'Pidiéndoselo a tu ordenador…'],
    cola: () => minutos(B.desde) < 10 ? ['', h`<b>En cola${B.desde ? ' desde ' + cuando(B.desde) : ''}.</b> Tu ordenador tiene que estar encendido y con tu sesión de Windows abierta. Si está apagado, empezará al encenderlo.`]
      : ['alerta', h`<b>En cola desde ${cuando(B.desde)}, y tu ordenador aún no la ha recogido.</b> Si está apagado, empezará al encenderlo y entrar en Windows. Si está encendido, el programa que la recoge está parado: arranca la tarea «SeMaBOE-GitHub-Runner» en el Programador de tareas. Si pasan 24 horas, se anula sola.`],
    descargando: () => ['', h`<b>Tu ordenador está descargando${B.desde ? ' desde ' + cuando(B.desde) : ''}.</b> Tarda unos minutos. Si se abre Edge con la página del BOE, identifícate allí. Puedes cerrar esta ventana: te aviso al terminar.`],
    listo: () => ['ok', h`<b>Descarga terminada.</b> Las pujas y los documentos ya están al día.`],
    fallo: () => ['alerta', h`<b>Ha terminado con un error.</b> Lo más habitual es que la sesión del BOE haya caducado: identifícate en Edge, en tu ordenador, y vuelve a lanzarla. Lo que se bajó hasta ese momento ya está aquí.`],
    anulada: () => ['alerta', h`<b>Se ha anulado sin empezar.</b> Tu ordenador no la recogió en 24 horas o alguien la paró. Puedes volver a lanzarla.`],
    error: () => ['alerta', B.msg]
  };
  S.ventanaBoe = () => {
    const v = S.ventana({ clase: 'v-boe', titulo: 'Descargar del BOE', cuerpo: '', pie: h`<button type="button" class="b" data-enl>${S.i('copiar')}Copiar los enlaces</button><button type="button" class="b b-fuerte" data-lanza></button>`, alCerrar: () => { S.off('boe-estado', pintar); S.off('boe', pintar); } }); let xs = [];
    function pintar() {
      const todas = S.listas.revision(); xs = todas.filter(S.enPlazo).sort(S.porCierre); const z = todas.length - xs.length, e = ESTADO[B.fase] && ESTADO[B.fase]();
      S.pon(S.$('.v-cuerpo', v.el), h`<p>Tu ordenador baja con tu sesión del Portal los documentos, las fotos y la puja más alta de lo que tienes en revisión.</p>${e ? h`<p class="fi-ojo ${e[0] === 'alerta' ? '' : 'info'}" role="status">${e[0] ? S.i(e[0]) : h`<span class="giro" aria-hidden="true"></span>`}<span>${e[1]}</span></p>` : ''}${xs.length ? h`<ul class="boe">${xs.map(s => { const q = S.sesionBoe(s.sub), p = S.pujaSub(s); return h`<li>${S.i(q ? 'ok' : 'descargar')}<span><b>${S.titulo(s, S.inmRev(s))}</b><small>${S.direccion(s, S.inmRev(s))}</small></span><span class="der">${q ? S.textoPuja(p) : 'Pendiente'}<small>${q ? 'el ' + S.fechaHora(q.en) : 'sin descargar'}</small></span></li>`; })}</ul>` : h`<p class="gris">No tienes nada en revisión que siga en plazo.</p>`}${z ? h`<p class="nota">También hay ${S.varios(z, 'ya cerrada', 'ya cerradas')} en revisión. Si no las necesitas, quítalas y la descarga irá más rápida.</p>` : ''}`);
      const b = S.$('[data-lanza]', v.el); b.disabled = B.vivo || !todas.length; b.textContent = B.fase === 'cola' ? 'En cola' : B.vivo ? 'Descargando…' : 'Descargar ahora'; S.$('[data-enl]', v.el).disabled = !xs.length; S.conTeclado(v);
    }
    S.on('boe-estado', pintar); S.on('boe', pintar); pintar();
    S.$('[data-lanza]', v.el).addEventListener('click', lanzar);
    S.$('[data-enl]', v.el).addEventListener('click', async () => { if (await S.copiar(xs.map(s => 'https://subastas.boe.es/detalleSubasta.php?idSub=' + s.sub).join('\n'))) S.aviso(S.varios(xs.length, 'enlace copiado', 'enlaces copiados')); });
  };
})(window.S);
