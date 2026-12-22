/* Botón «Descargar con mi sesión del BOE» en la web propia.
 *
 * En el panel de Claude el botón usa el ayudante SeMá BOE del PC (servidor MCP local), que la web no tiene. Aquí el botón
 * llama a la función de Supabase «lanzar-descarga» (supabase/functions), que lanza en GitHub el flujo «SeMá BOE»: se
 * ejecuta en el PC del titular con su sesión del BOE, descarga las subastas «En revisión» de la web y sube el resultado a
 * la web. Este archivo sustituye SPBOE.descargar de la página (pagina.html no cambia) y va diciendo cómo va.
 * Solo para editores: la función lo comprueba en Supabase.
 */
(function () {
  var A = window.SEMA_ALMACEN;
  var CADA = 15000, MAXIMO = 3 * 3600 * 1000;
  var FASES = {
    web_pidiendo: ['sv-note', 'Pidiendo la descarga a tu PC…'],
    web_cola: ['sv-note', 'En cola desde las <b data-web-hora></b>: esperando a que tu PC la recoja. Tiene que estar encendido y con tu sesión de Windows abierta; si está apagado, empezará al encenderlo.'],
    web_descargando: ['sv-note', 'Tu PC está descargando con tu sesión del BOE las subastas en revisión (desde las <b data-web-hora></b>). Puede tardar varios minutos. Si en el PC se abre Edge en la página del BOE, identifícate allí.'],
    web_listo: ['sv-note', 'Listo: la descarga ha terminado y ya está en la web. Pulsa una subasta para ver sus archivos.'],
    web_fallo: ['sv-err', 'La descarga en tu PC ha terminado con un error. Lo más habitual es que la sesión del BOE haya caducado: identifícate en Edge en tu PC y vuelve a pulsar el botón. Lo descargado hasta ese momento ya está en la web.'],
    web_ya: ['sv-note', 'Ya había una descarga en marcha en tu PC: sigo su progreso.'],
    web_editor: ['sv-err', 'Solo los usuarios que pueden marcar pueden lanzar la descarga.'],
    web_local: ['sv-note', 'En modo local no se puede lanzar la descarga: solo en la web publicada.']
  };

  function hora(iso) {
    var d = iso ? new Date(iso) : null;
    return d && !isNaN(d) ? d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : '—';
  }
  function espera(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function instalar(B) {
    var estado = document.querySelector('.sv-boe-estado');
    if (!estado || B._web) return;
    B._web = true;
    Object.keys(FASES).forEach(function (k) {
      var p = document.createElement('p');
      p.className = FASES[k][0]; p.hidden = true; p.setAttribute('data-boe-fase', k);
      p.innerHTML = FASES[k][1];
      estado.appendChild(p);
    });
    /* Lo que en la web no tiene sentido: enviar la lista a Drive y abrir la carpeta del PC */
    document.querySelectorAll('[data-boe-enviar-lista], [data-boe-carpeta], [data-boe-carpeta-err]').forEach(function (e) {
      e.hidden = true; e.style.display = 'none';
    });
    /* Al poner o quitar «En revisión», el panel de Claude guarda la lista en Drive; la web no puede y enseñaba un error.
       Aquí no hace falta: el botón de descarga lee las marcas de Supabase. */
    B.marcaCambiada = function () {};
    /* «Descargas automáticas desde GitHub» lee de Google Drive, que la web no tiene: esas descargas ya salen en la lista */
    var gh = document.getElementById('boe-github');
    if (gh) { gh.hidden = true; gh.style.display = 'none'; }
    /* La explicación del panel habla de la ventana del BOE y de Google Drive: en la web la descarga la hace el PC */
    var nota = document.querySelector('#boe-sesion .sv-boe-head .sv-note');
    if (nota) {
      var n = nota.querySelector('[data-draw="sp-revision-n"]');
      nota.textContent = '';
      nota.append('Descarga en tu PC, con tu sesión del BOE, de tus ', n || '—',
        ' subastas en revisión (de todas las provincias) lo que el Portal solo enseña identificado: los documentos (nota simple, catastro, fotos…) y los datos de sus pestañas. Tu PC tiene que estar encendido; si la sesión del BOE ha caducado, se abre Edge en el PC para identificarte. Al terminar, los ves aquí y en la ficha de cada subasta.');
    }
    var titulo = document.querySelector('[data-boe-descargar]');
    if (titulo) titulo.title = 'Lanza en tu PC (flujo «SeMá BOE» de GitHub) la descarga con tu sesión del BOE de las subastas en revisión';

    function fases(lista, desde) {
      B.verFases(lista);
      document.querySelectorAll('[data-web-hora]').forEach(function (e) { e.textContent = hora(desde); });
    }
    function ocupado(si) {
      B.st.ocupado = si;
      document.querySelectorAll('[data-boe-descargar]').forEach(function (b) { b.disabled = si; b.setAttribute('aria-busy', String(si)); });
    }

    /* Sigue una ejecución del flujo hasta que termina. «pedida»: cuándo se lanzó (para reconocer la nuestra). */
    async function seguir(pedida, id) {
      var inicio = Date.now(), fallos = 0;
      while (Date.now() - inicio < MAXIMO) {
        var ej = null;
        try {
          var r = await A.funcion('lanzar-descarga', { accion: 'estado' });
          var lista = (r && r.ejecuciones) || [];
          ej = id ? lista.find(function (x) { return x.id === id; })
            : lista.find(function (x) { return x.evento === 'workflow_dispatch' && Date.parse(x.creada) >= Date.parse(pedida) - 120000; });
          fallos = 0;
        } catch (e) { if (++fallos > 5) throw e; }
        if (ej) {
          id = ej.id;
          if (ej.estado === 'completed') {
            dash.refresh('sp_boe');
            fases(ej.resultado === 'success' ? ['web_listo'] : ['web_fallo']);
            return;
          }
          if (ej.estado === 'in_progress') fases(['web_descargando'], ej.empezada || ej.creada);
          else fases(['web_cola'], ej.creada);
        }
        await espera(CADA);
      }
      fases(['web_descargando'], pedida);
    }

    B.descargar = async function () {
      if (B.st.ocupado) return;
      if (typeof A.funcion !== 'function') { fases(['web_local']); return; }
      if (!(window.SEMA_SESION && window.SEMA_SESION.editor)) { fases(['web_editor']); return; }
      ocupado(true);
      try {
        fases(['web_pidiendo']);
        var r = await A.funcion('lanzar-descarga', { accion: 'lanzar' });
        if (r && r.sin_revision) { fases(['sin_revision']); return; }
        if (r && r.ya_en_marcha) { fases(['web_ya']); await espera(2500); await seguir(null, r.ejecucion && r.ejecucion.id); return; }
        if (!r || !r.lanzada) throw new Error('la función no ha lanzado la descarga');
        fases(['web_cola'], r.pedida);
        await seguir(r.pedida, null);
      } catch (e) {
        B.st.msg = String((e && e.message) || e).slice(0, 300);
        fases(['error']);
      } finally { ocupado(false); }
    };

    /* Al abrir la web: si hay una descarga en marcha (lanzada desde aquí o desde GitHub), seguirla */
    if (typeof A.funcion === 'function' && window.SEMA_SESION && window.SEMA_SESION.editor) {
      A.funcion('lanzar-descarga', { accion: 'estado' }).then(function (r) {
        var ej = ((r && r.ejecuciones) || []).find(function (x) { return x.estado !== 'completed'; });
        if (!ej || B.st.ocupado) return;
        ocupado(true);
        seguir(null, ej.id).catch(function (e) { B.st.msg = String((e && e.message) || e).slice(0, 300); fases(['error']); })
          .finally(function () { ocupado(false); });
      }, function () { /* sin función desplegada todavía: el botón lo dirá al pulsarlo */ });
    }
  }

  /* La página del panel se monta después de este archivo: esperar a que exista SPBOE */
  var t = setInterval(function () {
    var B = window.SPBOE;
    if (B && typeof B.verFases === 'function' && document.querySelector('.sv-boe-estado')) { clearInterval(t); instalar(B); }
  }, 500);
})();
