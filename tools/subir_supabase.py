"""Sube a Supabase (almacenamiento «panel») la carpeta que prepara preparar_datos.py.

Uso: python subir_supabase.py <carpeta>
     python subir_supabase.py --marcas <archivo.json>   (importar marcas una vez)
Variables de entorno: SUPABASE_URL y SUPABASE_SERVICE_KEY (la clave secreta «service_role» / «secret» del proyecto:
solo como secreto de GitHub, nunca en la web).

Sube los archivos nuevos o cambiados (compara con el índice anterior por fecha y tamaño), después indice.json, y borra
del almacenamiento los mapas que ya no están en el índice. Solo usa la biblioteca estándar de Python.
"""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

BUCKET = "panel"


def peticion(metodo, ruta, cuerpo=None, tipo="application/json", extra=None):
    url = os.environ["SUPABASE_URL"].rstrip("/") + ruta
    clave = os.environ["SUPABASE_SERVICE_KEY"].strip()
    # Las claves nuevas (sb_secret_…) van solo en «apikey»; las antiguas (JWT service_role) también como Bearer.
    cab = {"apikey": clave} if clave.startswith("sb_") else {"Authorization": "Bearer " + clave, "apikey": clave}
    if cuerpo is not None:
        cab["Content-Type"] = tipo
    cab.update(extra or {})
    req = urllib.request.Request(url, data=cuerpo, method=metodo, headers=cab)
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def subir(carpeta, nombre):
    with open(os.path.join(carpeta, nombre), "rb") as f:
        datos = f.read()
    tipo = "application/json" if nombre.endswith(".json") else "text/plain"
    ruta = f"/storage/v1/object/{BUCKET}/{urllib.parse.quote(nombre)}"
    st, cuerpo = peticion("POST", ruta, datos, tipo, {"x-upsert": "true", "cache-control": "no-cache"})
    if st >= 300:
        raise SystemExit(f"Error {st} al subir {nombre}: {cuerpo[:300]!r}")


def importar_docs(ruta):
    """Copia a la tabla «docs» las marcas de un archivo JSON [{path, data}] (solo se usa una vez, al empezar)."""
    docs = json.load(open(ruta, encoding="utf-8"))
    for i in range(0, len(docs), 200):
        st, cuerpo = peticion("POST", "/rest/v1/docs", json.dumps(docs[i:i + 200]).encode(), "application/json",
                              {"Prefer": "resolution=merge-duplicates,return=minimal"})
        if st >= 300:
            raise SystemExit(f"Error {st} al importar las marcas: {cuerpo[:300]!r}")
    print(json.dumps({"marcas_importadas": len(docs)}))


def main():
    for v in ("SUPABASE_URL", "SUPABASE_SERVICE_KEY"):
        if not os.environ.get(v, "").strip():
            print(f"::warning::Falta el secreto {v}: no se sube nada a Supabase.")
            return
    if sys.argv[1] == "--marcas":
        importar_docs(sys.argv[2])
        return
    carpeta = sys.argv[1]
    nuevo = json.load(open(os.path.join(carpeta, "indice.json"), encoding="utf-8"))

    # Índice que hay ahora en Supabase (si lo hay), para subir solo lo cambiado
    st, cuerpo = peticion("GET", f"/storage/v1/object/{BUCKET}/indice.json")
    viejo = {}
    if st == 200:
        try:
            viejo = {a["nombre"]: a for a in json.loads(cuerpo).get("archivos", [])}
        except ValueError:
            viejo = {}

    subidos = 0
    for a in nuevo["archivos"]:
        v = viejo.get(a["nombre"])
        if v and v.get("sha") and v.get("sha") == a.get("sha"):
            continue
        subir(carpeta, a["nombre"])
        subidos += 1
        if subidos % 50 == 0:
            print(f"  … {subidos} archivos subidos", flush=True)

    # Lo que estaba en Supabase y no viene ahora: los mapas de subastas que ya no están activas se borran; el resto
    # (por ejemplo la tabla de cierres, que se sube desde otro sitio) se conserva en el índice.
    quedan = {a["nombre"] for a in nuevo["archivos"]}
    sobran = [n for n in viejo if n not in quedan and n.startswith("sema-mapa-")]
    nuevo["archivos"] += [a for n, a in viejo.items() if n not in quedan and not n.startswith("sema-mapa-")]
    with open(os.path.join(carpeta, "indice.json"), "w", encoding="utf-8") as f:
        json.dump(nuevo, f, ensure_ascii=False)
    subir(carpeta, "indice.json")

    for i in range(0, len(sobran), 100):
        st, cuerpo = peticion("DELETE", f"/storage/v1/object/{BUCKET}", json.dumps({"prefixes": sobran[i:i + 100]}).encode())
        if st >= 300:
            print(f"::warning::No se han podido borrar {len(sobran[i:i + 100])} archivos antiguos: {cuerpo[:200]!r}")
    print(json.dumps({"subidos": subidos, "sin_cambios": len(nuevo["archivos"]) - subidos, "borrados": len(sobran)}))


if __name__ == "__main__":
    main()
