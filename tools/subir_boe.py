"""Sube a la web propia (Supabase) las descargas del BOE hechas con tu sesión en este PC, para verlas en la web.

Qué sube:
  * Por cada subasta, su último registro de descarga (el mismo que guarda el panel de Claude en data/users/me/sema/boe/<SUB>)
    a la tabla «docs», en data/users/titular/sema/boe/<SUB>. Así la web la muestra en «En revisión» y en su ficha.
  * Los PDF y fotos de esa descarga al almacenamiento privado «panel», en boe/<SUB>/<archivo>, para su vista previa.
    Cada archivo del registro lleva su ruta en «web_path». Solo los leen los usuarios que han entrado en la web.

De dónde lo saca (todo en %LOCALAPPDATA%\\DescargarSubastaBOE):
  * Registros: diario\\<ejecución>\\panel\\<SUB>.json (los que escribe la descarga diaria) y diario\\<ejecución>\\previos\\<SUB>.json
    (los que tenía el panel de Claude). De cada subasta se queda el más reciente («guardado»).
  * Archivos: Subastas_BOE\\<SUB>\\<fecha>\\<archivo>, de la descarga más reciente que lo tenga con el mismo tamaño.

Uso:
  python subir_boe.py                 sube lo nuevo o cambiado (lo ya subido con el mismo tamaño no se repite)
  python subir_boe.py --probar        dice qué subiría, sin subir nada (no necesita la clave)
  python subir_boe.py --local <dir>   en vez de subir, copia a <dir> (docs/datos-local) para probar la web en modo local
  python subir_boe.py --guardar-clave pide la clave secreta de Supabase y la guarda en el Administrador de credenciales
                                      de Windows (cifrada con tu usuario), para que la tarea diaria suba sola

La clave secreta se lee de la variable SUPABASE_SERVICE_KEY o, si no está, del Administrador de credenciales de Windows
(«sema-web/supabase-service-key»). Nunca se escribe en ningún archivo. La dirección del proyecto sale de docs/config.js.
Solo usa la biblioteca estándar de Python.
"""
import argparse
import ctypes
import ctypes.wintypes as wt
import getpass
import json
import os
import re
import shutil
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

RAIZ_WEB = Path(__file__).resolve().parent.parent
BASE = Path(os.environ.get("LOCALAPPDATA", "")) / "DescargarSubastaBOE"
BUCKET = "panel"
TITULAR = "titular"
CREDENCIAL = "sema-web/supabase-service-key"
SUB_OK = re.compile(r"^SUB-[A-Z0-9]{2,8}-[0-9]{4}-[A-Z0-9]+$")
VISTA = {"application/pdf", "image/jpeg", "image/png", "image/gif", "image/webp"}
MAX_BYTES = 20_000_000  # como las copias del panel de Claude


def aviso(msg):
    print(msg, flush=True)


# ---------------------------------------------------------------- clave en el Administrador de credenciales de Windows

class CREDENTIAL(ctypes.Structure):
    _fields_ = [("Flags", wt.DWORD), ("Type", wt.DWORD), ("TargetName", wt.LPWSTR), ("Comment", wt.LPWSTR),
                ("LastWritten", wt.FILETIME), ("CredentialBlobSize", wt.DWORD), ("CredentialBlob", ctypes.POINTER(ctypes.c_char)),
                ("Persist", wt.DWORD), ("AttributeCount", wt.DWORD), ("Attributes", ctypes.c_void_p),
                ("TargetAlias", wt.LPWSTR), ("UserName", wt.LPWSTR)]


CRED_TYPE_GENERIC, CRED_PERSIST_LOCAL_MACHINE = 1, 2


def clave_windows():
    if os.name != "nt":
        return None
    adv = ctypes.WinDLL("advapi32", use_last_error=True)
    p = ctypes.POINTER(CREDENTIAL)()
    if not adv.CredReadW(CREDENCIAL, CRED_TYPE_GENERIC, 0, ctypes.byref(p)):
        return None
    try:
        c = p.contents
        return ctypes.string_at(c.CredentialBlob, c.CredentialBlobSize).decode("utf-16-le")
    finally:
        adv.CredFree(p)


def guardar_clave():
    if os.name != "nt":
        raise SystemExit("Solo en Windows.")
    clave = getpass.getpass("Pega la clave secreta de Supabase (sb_secret_… o service_role; no se verá): ").strip()
    if not clave:
        raise SystemExit("No se ha guardado nada.")
    blob = clave.encode("utf-16-le")
    buf = ctypes.create_string_buffer(blob, len(blob))
    c = CREDENTIAL(Type=CRED_TYPE_GENERIC, TargetName=CREDENCIAL, CredentialBlobSize=len(blob),
                   CredentialBlob=ctypes.cast(buf, ctypes.POINTER(ctypes.c_char)), Persist=CRED_PERSIST_LOCAL_MACHINE,
                   UserName="service_role", Comment="Web SeMá Deal Finder: subida de las descargas del BOE")
    if not ctypes.WinDLL("advapi32", use_last_error=True).CredWriteW(ctypes.byref(c), 0):
        raise SystemExit(f"Windows no ha guardado la clave (error {ctypes.get_last_error()}).")
    aviso(f"Clave guardada en el Administrador de credenciales de Windows como «{CREDENCIAL}».")


# ---------------------------------------------------------------- Supabase

def url_proyecto():
    if os.environ.get("SUPABASE_URL", "").strip():
        return os.environ["SUPABASE_URL"].strip().rstrip("/")
    cfg = (RAIZ_WEB / "docs" / "config.js").read_text(encoding="utf-8")
    m = re.search(r"supabaseUrl:\s*'([^']+)'", cfg)
    if not m:
        raise SystemExit("No hay supabaseUrl en docs/config.js")
    return m.group(1).rstrip("/")


class Supa:
    def __init__(self, url, clave):
        self.url, self.clave = url, clave

    def pedir(self, metodo, ruta, cuerpo=None, tipo="application/json", extra=None):
        cab = {"apikey": self.clave} if self.clave.startswith("sb_") else {"Authorization": "Bearer " + self.clave, "apikey": self.clave}
        if cuerpo is not None:
            cab["Content-Type"] = tipo
        cab.update(extra or {})
        req = urllib.request.Request(self.url + ruta, data=cuerpo, method=metodo, headers=cab)
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            return e.code, e.read()

    def listar(self, prefijo):
        st, c = self.pedir("POST", f"/storage/v1/object/list/{BUCKET}",
                           json.dumps({"prefix": prefijo, "limit": 1000, "offset": 0}).encode())
        if st >= 300:
            raise SystemExit(f"Error {st} al listar {prefijo}: {c[:300]!r}")
        return {o["name"]: (o.get("metadata") or {}).get("size") for o in json.loads(c) if o.get("id")}

    def subir(self, ruta, datos, tipo):
        st, c = self.pedir("POST", f"/storage/v1/object/{BUCKET}/{urllib.parse.quote(ruta)}", datos, tipo,
                           {"x-upsert": "true", "cache-control": "max-age=3600"})
        if st >= 300:
            raise RuntimeError(f"Error {st} al subir {ruta}: {c[:300]!r}")

    def docs(self, prefijo):
        q = urllib.parse.quote(prefijo + "*", safe="*")
        st, c = self.pedir("GET", f"/rest/v1/docs?select=path,data&path=like.{q}&limit=5000")
        if st >= 300:
            raise SystemExit(f"Error {st} al leer los registros de la web: {c[:300]!r}")
        return {d["path"]: d["data"] for d in json.loads(c)}

    def poner_docs(self, filas):
        st, c = self.pedir("POST", "/rest/v1/docs", json.dumps(filas).encode(), "application/json",
                           {"Prefer": "resolution=merge-duplicates,return=minimal"})
        if st >= 300:
            raise SystemExit(f"Error {st} al guardar los registros en la web: {c[:300]!r}")


# ---------------------------------------------------------------- registros y archivos de este PC

def registros():
    """Último registro de cada subasta, de todas las ejecuciones de la descarga diaria."""
    mejores = {}
    for f in sorted((BASE / "diario").glob("*/*/SUB-*.json")):
        if f.parent.name not in ("panel", "previos"):
            continue
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        d = d.get("data", d) if isinstance(d, dict) else None
        sub = (d or {}).get("sub") or f.stem
        if not d or not SUB_OK.match(sub) or "archivos_json" not in d:
            continue
        clave = (str(d.get("guardado") or ""), str(d.get("consultado_utc") or ""), f.parent.parent.name)
        if sub not in mejores or clave > mejores[sub][0]:
            mejores[sub] = (clave, d)
    return {s: d for s, (_, d) in mejores.items()}


def archivo_local(sub, rel, tam):
    carpeta = BASE / "Subastas_BOE" / sub
    if not rel or ".." in Path(rel).parts or not carpeta.is_dir():
        return None
    for d in sorted((x for x in carpeta.iterdir() if x.is_dir()), reverse=True):
        f = d / rel
        if f.is_file() and (not tam or f.stat().st_size == int(tam)):
            return f
    return None


def nombre_web(nombre):
    n = re.sub(r"[^A-Za-z0-9._-]", "_", str(nombre or ""))[:200].strip("._") or "archivo"
    return n


def preparar(sub, reg):
    """Registro para la web (con web_path en cada archivo que tiene copia) y lista de archivos a subir."""
    try:
        archivos = json.loads(reg.get("archivos_json") or "[]")
    except ValueError:
        archivos = []
    subir, usados = [], set()
    for a in archivos:
        a.pop("web_path", None)
        mime, tam = a.get("tipo_mime"), a.get("bytes")
        if mime not in VISTA or (tam and int(tam) > MAX_BYTES):
            continue
        f = archivo_local(sub, a.get("archivo"), tam)
        if not f:
            continue
        n = nombre_web(a.get("nombre") or f.name)
        while n in usados:
            n = "x" + n
        usados.add(n)
        a["web_path"] = f"boe/{sub}/{n}"
        subir.append((a["web_path"], f, mime))
    doc = dict(reg)
    doc["archivos_json"] = json.dumps(archivos, ensure_ascii=False, separators=(",", ":"))
    return doc, subir


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--probar", action="store_true")
    ap.add_argument("--local", type=Path)
    ap.add_argument("--guardar-clave", action="store_true")
    a = ap.parse_args()
    if a.guardar_clave:
        guardar_clave()
        return

    regs = registros()
    if not regs:
        aviso("No hay descargas del BOE en este PC: nada que subir.")
        return
    preparados = {s: preparar(s, r) for s, r in sorted(regs.items())}

    if a.probar or a.local:
        n_arch = n_bytes = 0
        for sub, (doc, subir) in preparados.items():
            n_arch += len(subir)
            n_bytes += sum(f.stat().st_size for _, f, _ in subir)
            if a.local:
                for ruta, f, _ in subir:
                    dst = a.local / ruta
                    dst.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(f, dst)
        if a.local:
            marcas = {f"data/users/{TITULAR}/sema/boe/{s}": d for s, (d, _) in preparados.items()}
            (a.local / "boe-registros.json").write_text(json.dumps(marcas, ensure_ascii=False), encoding="utf-8")
        aviso(json.dumps({"subastas": len(preparados), "archivos": n_arch, "mb": round(n_bytes / 1048576, 1),
                          "modo": "local" if a.local else "probar"}))
        return

    clave = os.environ.get("SUPABASE_SERVICE_KEY", "").strip() or clave_windows()
    if not clave:
        raise SystemExit("Falta la clave secreta de Supabase: ejecuta una vez «python tools/subir_boe.py --guardar-clave».")
    sb = Supa(url_proyecto(), clave)

    subidos = errores = 0
    for sub, (doc, subir) in preparados.items():
        ya, fallos = sb.listar(f"boe/{sub}/"), 0
        for ruta, f, mime in subir:
            nombre = ruta.rsplit("/", 1)[1]
            if ya.get(nombre) == f.stat().st_size:
                continue
            try:
                sb.subir(ruta, f.read_bytes(), mime)
                subidos += 1
            except RuntimeError as e:
                fallos += 1
                aviso(f"  aviso: {e}")
        errores += fallos
        if fallos:  # un archivo que no ha subido no debe quedar con web_path
            arch = json.loads(doc["archivos_json"])
            hay = sb.listar(f"boe/{sub}/")
            for x in arch:
                if x.get("web_path") and x["web_path"].rsplit("/", 1)[1] not in hay:
                    x.pop("web_path")
            doc["archivos_json"] = json.dumps(arch, ensure_ascii=False, separators=(",", ":"))

    prefijo = f"data/users/{TITULAR}/sema/boe/"
    actuales = sb.docs(prefijo)
    filas = [{"path": prefijo + s, "data": d} for s, (d, _) in preparados.items() if actuales.get(prefijo + s) != d]
    for i in range(0, len(filas), 50):
        sb.poner_docs(filas[i:i + 50])
    aviso(json.dumps({"subastas": len(preparados), "registros_actualizados": len(filas), "archivos_subidos": subidos,
                      "errores": errores}))


if __name__ == "__main__":
    sys.exit(main())
