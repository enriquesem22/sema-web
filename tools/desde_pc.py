"""Ejecuta en este PC los programas de SeMá y sube el resultado a la web (Supabase), sin pasar por GitHub.

Uso:
  python desde_pc.py historico <carpeta «BOE HISTORICO»>
      Abre la app del Histórico (historico_boe.actualizar_historico) y, si termina bien, sube su tabla de cierres.
      Solo cambia ese archivo: ni las demás tablas ni los mapas, que los sube cada día el flujo de la nube.
  python desde_pc.py descargas <ruta de sema_github.py>
      Descarga con tu sesión del BOE las subastas «En revisión» de la web y sube fichas, PDF y fotos (subir_boe.py).
      Usa el mismo descargador que el flujo «SeMá BOE» de sema-subastas-boe. Antes guarda esa lista en Google Drive, de
      donde la lee: así no repite lo ya descargado, y la descarga diaria usa la misma lista.

La clave secreta de Supabase es la que guarda subir_boe.py en el Administrador de credenciales de Windows. Si no está o ya
no vale, la pide. La dirección del proyecto sale de SUPABASE_URL o de docs/config.js. Solo usa la biblioteca estándar.
"""
import base64
import gzip
import json
import os
import subprocess
import sys
import urllib.error
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import subir_boe as sb  # noqa: E402

TABLA = "sema-panel-sp_cierres.b64.txt"
MARCAS = f"data/users/{sb.TITULAR}/sema/marcas/"


def conectar():
    """Supabase con una clave que funciona, y el índice de archivos de la web."""
    for _ in range(4):
        clave = os.environ.get("SUPABASE_SERVICE_KEY", "").strip() or sb.clave_windows()
        if clave:
            supa = sb.Supa(sb.url_proyecto(), clave)
            st, c = supa.pedir("GET", f"/storage/v1/object/{sb.BUCKET}/indice.json")
            if st == 200:
                return supa, json.loads(c)
            if st >= 500:
                raise SystemExit(f"Supabase no responde ahora (error {st}). Prueba dentro de un rato.")
            print("La clave de Supabase guardada en este PC no vale.")
            if os.environ.get("SUPABASE_SERVICE_KEY", "").strip():
                break
        print("Hace falta la clave secreta de Supabase (empieza por sb_secret_). Solo se pide una vez.")
        print("Está en supabase.com, en tu proyecto: Project Settings > API Keys > Secret keys.")
        print("Cópiala y pégala aquí con el botón derecho del ratón.")
        sb.guardar_clave()
    raise SystemExit("No se ha podido entrar en Supabase con esa clave: no se ha subido nada.")


# ---------------------------------------------------------------- Histórico

def leer_tabla(texto):
    """Tabla de la app de cierres (JSON con gzip y en base64) → (generado, columnas, subastas, número de filas)."""
    t = json.loads(gzip.decompress(base64.b64decode(texto)))
    cols = [c if isinstance(c, str) else c["name"] for c in t["columns"]]
    subs = {f["sub"] if isinstance(f, dict) else f[cols.index("sub")] for f in t["rows"]}
    return t["generado"], set(cols), subs, len(t["rows"])


def historico(proyecto):
    supa, indice = conectar()                 # antes de abrir la app: si falta la clave, se pide ahora
    r = subprocess.run([sys.executable, "-B", "-m", "historico_boe.actualizar_historico"], cwd=proyecto).returncode
    print()
    if r:
        raise SystemExit("El programa del Histórico no ha terminado bien: la web se queda como estaba.")
    ruta = proyecto / "datos" / "panel" / TABLA
    if not ruta.is_file():
        raise SystemExit(f"No se encuentra la tabla del Histórico, y la web se queda como estaba:\n{ruta}")
    datos = ruta.read_bytes()
    try:
        nueva = leer_tabla(datos)
    except (OSError, ValueError, KeyError, TypeError, EOFError) as e:
        raise SystemExit(f"La tabla del Histórico no se puede leer ({e}): la web se queda como estaba.")
    if not any(a["nombre"] == TABLA for a in indice["archivos"]):
        raise SystemExit("La web no tiene la tabla del Histórico en su índice: no se ha subido nada.")

    destino = f"/storage/v1/object/{sb.BUCKET}/{TABLA}"
    st, c = supa.pedir("GET", destino)
    if st != 200:
        raise SystemExit(f"No se ha podido leer el Histórico de la web (error {st}): no se ha subido nada.")
    web = leer_tabla(c)
    if nueva[0] <= web[0]:
        print(f"La web ya tenía este Histórico ({web[3]} lotes): no hay nada nuevo que subir.")
        return
    faltan = web[2] - nueva[2]
    if faltan or web[1] - nueva[1]:
        raise SystemExit(f"No se ha subido nada: a la tabla de este PC le faltan {len(faltan)} subastas"
                         f" y {len(web[1] - nueva[1])} columnas que la web sí tiene, y se perderían.")
    st, c = supa.pedir("POST", destino, datos, "text/plain", {"x-upsert": "true", "cache-control": "no-cache"})
    if st >= 300:
        raise SystemExit(f"Supabase no ha aceptado la tabla (error {st}): {c[:300]!r}")
    st, c = supa.pedir("GET", destino)
    if st != 200 or c != datos:
        raise SystemExit("Supabase no devuelve la tabla que se acaba de subir. Vuelve a ejecutarlo.")
    print(f"Histórico subido a la web: {nueva[3]} lotes (antes, {web[3]}). Recarga la página para verlo.")


# ---------------------------------------------------------------- descargas con la sesión del BOE

def en_revision(supa):
    """Subastas con algún inmueble «En revisión» en la web (la misma regla que la función lanzar-descarga)."""
    subs = set()
    for ruta, d in supa.docs(MARCAS).items():
        if d and d.get("estado") == "revision":
            sub = d.get("sub") or ruta[len(MARCAS):].split("_")[0]
            if sb.SUB_OK.match(sub):
                subs.add(sub)
    return sorted(subs)


def descargas(programa):
    supa, _ = conectar()
    subs = en_revision(supa)
    if not subs:
        print("No tienes ninguna subasta «En revisión» en la web: no hay nada que descargar.")
        return
    print(f"Subastas «En revisión» en la web: {len(subs)}.")

    def ejecutar(modo, lista=""):
        env = dict(os.environ, SEMA_MODO=modo, SEMA_SUBASTAS=lista)
        env.pop("SUPABASE_SERVICE_KEY", None)
        return subprocess.run([sys.executable, "-I", str(programa)], env=env).returncode

    if ejecutar("guardar-lista", " ".join(subs)):
        raise SystemExit("No se ha podido guardar la lista en Google Drive: no se ha descargado ni subido nada.")
    r = ejecutar("descargar")
    print("\nSubiendo a la web…", flush=True)

    dicho = []
    sb.aviso = lambda m: (dicho.append(m), print(m, flush=True))
    sys.argv = ["subir_boe.py"]
    sb.main()
    try:
        x = json.loads(dicho[-1])
    except (IndexError, ValueError):
        x = {}
    if r or x.get("errores", 1):
        raise SystemExit("Terminado con avisos: están más arriba. Lo que se ha descargado bien ya está en la web.")
    print("Descargas subidas a la web. Recarga la página para verlas.")


def main():
    if len(sys.argv) != 3 or sys.argv[1] not in ("historico", "descargas"):
        raise SystemExit(__doc__)
    ruta = Path(sys.argv[2])
    if not ruta.exists():
        raise SystemExit(f"No se encuentra {ruta}")
    try:
        (historico if sys.argv[1] == "historico" else descargas)(ruta.resolve())
    except urllib.error.URLError as e:
        raise SystemExit(f"No hay conexión con Supabase ({e.reason}).")
    except KeyboardInterrupt:
        raise SystemExit("Cancelado.")


if __name__ == "__main__":
    main()
