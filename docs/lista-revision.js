/* Lista de descargas con tu sesión del BOE, en tu Google Drive (pestaña «En revisión» y ficha de cada inmueble).
   Es un archivo lista-panel-<fecha>.txt en la subcarpeta _github de «Adjuntos con sesión del BOE» con los códigos SUB que
   tienes en revisión. El panel lo guarda solo unos segundos después de poner o quitar «En revisión» en un inmueble, en
   cualquier dispositivo con tu Google Drive conectado, y otra vez con el botón «Actualizar la lista de descargas». Lo usan
   el flujo «SeMá BOE» de GitHub (sema_github.py, que lo pasa a en-revision.txt) y el programa «Descargar subastas en
   revisión» del escritorio de tu PC (semaboe_revision.py): los dos toman la lista más reciente de Drive. */
(function (B) {
  if (!B || typeof B.drive !== 'function') return;
  B.envio = B.envio || { n: null, msg: null };
  B.envio.fase = null; B.envio.clave = null;
  B.cambios = new Map();
  var pendiente = null, enviando = false, otraVez = false, carpeta = null;

  function ver(fase) {
    B.envio.fase = fase;
    document.querySelectorAll('[data-boe-envio]').forEach(function (e) { e.hidden = e.getAttribute('data-boe-envio') !== fase; });
    document.querySelectorAll('[data-sp-lista-estado]').forEach(function (e) {
      var c = e.closest('[data-sp-clave]');
      e.hidden = !(c && c.getAttribute('data-sp-clave') === B.envio.clave && e.getAttribute('data-sp-lista-estado') === fase);
    });
    dash.draw('sp-boe-envio');
  }
  /* Subastas en revisión: tus marcas guardadas, con los cambios que acabas de hacer por si aún no han llegado */
  function lista() {
    var d = dash.data('sp_marcas');
    if (d.status !== 'ok' || !Array.isArray(d.data)) return null;
    var m = new Map();
    d.data.forEach(function (x) { if (x && x.id) m.set(String(x.id), x); });
    B.cambios.forEach(function (c, id) { if (c.estado) m.set(id, { id: id, sub: c.sub, estado: c.estado }); else m.delete(id); });
    var subs = new Set();
    m.forEach(function (x) { var s = SP.subDeMarca(x); if (x.estado === 'revision' && B.SUB_OK.test(s)) subs.add(s); });
    return Array.from(subs).sort();
  }
  async function enviar() {
    if (enviando) { otraVez = true; return; }
    var subs = lista();
    if (subs == null) { B.envio.msg = 'no se han podido leer tus marcas'; ver('error'); return; }
    enviando = true; otraVez = false;
    var error = null;
    var botones = document.querySelectorAll('[data-boe-enviar-lista]');
    botones.forEach(function (b) { b.disabled = true; b.setAttribute('aria-busy', 'true'); });
    ver('enviando');
    try {
      var mcp = await claude.use('mcp');
      if (!mcp) throw new Error('el panel no puede usar Google Drive aquí');
      if (!carpeta) {
        var q = "title = '_github' and parentId = '" + B.RAIZ + "' and mimeType = 'application/vnd.google-apps.folder' and trashed = false";
        var r = await B.drive(mcp, 'search_files', { query: q, pageSize: 5, excludeContentSnippets: true });
        var f = (r.files || [])[0];
        if (!f) f = await B.drive(mcp, 'create_file', { title: '_github', parentId: B.RAIZ, contentMimeType: 'application/vnd.google-apps.folder' });
        if (!f || !f.id) throw new Error('Google Drive no devolvió la carpeta _github');
        carpeta = f.id;
      }
      var ahora = new Date().toISOString();
      await B.drive(mcp, 'create_file', {
        title: 'lista-panel-' + ahora.slice(0, 19).replace(/[-:]/g, '') + 'Z.txt', parentId: carpeta,
        contentMimeType: 'text/plain', disableConversionToGoogleType: true,
        textContent: JSON.stringify({ version: 1, subastas: subs, guardado: ahora }, null, 2)
      });
      B.envio.n = subs.length; B.envio.msg = null;
      ver('enviada');
    } catch (e) {
      error = e || new Error('error desconocido');
      var permiso = e && (e.code === 'not_in_manifest' || e.code === 'not_granted');
      B.envio.msg = permiso ? 'falta tu permiso para que el panel cree archivos en tu Google Drive: vuelve a cargar el panel y acéptalo' : B.mensaje(e);
      ver('error');
    } finally {
      enviando = false;
      botones.forEach(function (b) { b.disabled = false; b.setAttribute('aria-busy', 'false'); });
      apuntar(subs, error);
      if (otraVez) { otraVez = false; programar(1500); }
    }
  }
  /* Último intento de guardar la lista, para poder revisarlo desde el chat (solo lo ve quien marca) */
  async function apuntar(subs, e) {
    try {
      var du = await Promise.all([claude.use('db'), claude.use('user')]), uid = du[1] ? await du[1].id() : null;
      if (du[0] && uid) await du[0].doc('data/users/' + uid + '/lista_diag').set({ at: new Date().toISOString(), ok: !e,
        n: subs ? subs.length : null, codigo: (e && e.code) || null, mensaje: e ? B.mensaje(e) : null,
        agente: String(navigator.userAgent || '').slice(0, 200) });
    } catch (x) {}
  }
  function programar(ms) { clearTimeout(pendiente); pendiente = setTimeout(function () { enviar(); }, ms); }
  /* Lo llama la ficha al guardar una marca «En revisión» puesta o quitada: la lista se guarda unos segundos después, una
     sola vez aunque marques varios inmuebles seguidos */
  B.marcaCambiada = function (cambios, clave) {
    (cambios || []).forEach(function (c) { if (c && c.id) B.cambios.set(String(c.id), c); });
    B.envio.clave = clave || null;
    ver('enviando');
    programar(3000);
  };
  B.reenviarLista = function () { clearTimeout(pendiente); enviar(); };
  document.querySelectorAll('[data-boe-enviar-lista]').forEach(function (b) {
    b.addEventListener('click', function () { B.envio.clave = null; B.verFases([]); clearTimeout(pendiente); enviar(); });
  });
})(window.SPBOE);
