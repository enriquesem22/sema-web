"""Reúne en una carpeta todo lo que lee la web del panel SeMá Deal Finder, con un índice (indice.json).

Uso:
  python preparar_datos.py --panel <repo>/datos/panel --geo <carpeta con los GeoJSON> --salida <carpeta>
        [--cierres <ruta a sema-panel-sp_cierres.b64.txt>]

  --panel   la carpeta datos/panel que generan portal_base.py y portal_mapas.py (tablas sema-panel-*.b64.txt y
            mapas/sema-mapa-*.b64.txt).
  --geo     carpeta con limites-41.json, limites-21.json, limites-08.json, limites-28.json, barrios.json,
            comunidades-autonomas.json y, si los hay, calles-<prov>.json y calles_red-<prov>.json.
  --cierres la tabla de cierres de la app de cierres (repositorio del histórico), si está.

La salida es plana (sin subcarpetas): es lo que se sube al almacenamiento «panel» de Supabase, o lo que lee la web en
modo local desde docs/datos-local/.
"""
import argparse
import base64
import gzip
import hashlib
import json
import os
import shutil
from datetime import datetime, timezone


def b64gz(ruta_json):
    with open(ruta_json, "rb") as f:
        return base64.b64encode(gzip.compress(f.read(), mtime=0)).decode("ascii")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--panel", required=True)
    ap.add_argument("--geo", required=True)
    ap.add_argument("--salida", required=True)
    ap.add_argument("--cierres")
    a = ap.parse_args()

    os.makedirs(a.salida, exist_ok=True)
    archivos = []

    def anotar(nombre, origen=None):
        ruta = os.path.join(a.salida, nombre)
        mod = datetime.fromtimestamp(os.path.getmtime(origen or ruta), timezone.utc).isoformat(timespec="seconds")
        with open(ruta, "rb") as f:
            sha = hashlib.sha256(f.read()).hexdigest()[:16]
        archivos.append({"nombre": nombre, "modificado": mod, "sha": sha})

    def copiar(origen, nombre):
        shutil.copyfile(origen, os.path.join(a.salida, nombre))
        anotar(nombre, origen)

    # Tablas del panel
    for n in sorted(os.listdir(a.panel)):
        if n.startswith("sema-panel-") and n.endswith(".b64.txt"):
            copiar(os.path.join(a.panel, n), n)
    if a.cierres and os.path.exists(a.cierres):
        copiar(a.cierres, "sema-panel-sp_cierres.b64.txt")

    # Mapas de detalle: plano del Catastro y foto aérea. Las vistas satélite no se suben: la web las carga en directo del
    # IGN (docs/satelite-directo.js).
    mapas = os.path.join(a.panel, "mapas")
    if os.path.isdir(mapas):
        for n in sorted(os.listdir(mapas)):
            if n.startswith("sema-mapa-") and not n.startswith("sema-mapa-sat-") and n.endswith(".b64.txt"):
                copiar(os.path.join(mapas, n), n)

    # Contornos de Sevilla y Huelva: el panel los lee como tabla (JSON con gzip y en base64)
    for prov, nombre in (("41", "sema-panel-limites.b64.txt"), ("21", "sema-panel-limites-21.b64.txt")):
        origen = os.path.join(a.geo, f"limites-{prov}.json")
        with open(os.path.join(a.salida, nombre), "w", encoding="ascii") as f:
            f.write(b64gz(origen))
        anotar(nombre, origen)

    # Archivos GeoJSON que el panel lee tal cual
    for n in sorted(os.listdir(a.geo)):
        if n.endswith(".json") and not (n.startswith("limites-41") or n.startswith("limites-21")):
            copiar(os.path.join(a.geo, n), "geo-" + n)

    indice = {"generado": datetime.now(timezone.utc).isoformat(timespec="seconds"), "archivos": archivos}
    with open(os.path.join(a.salida, "indice.json"), "w", encoding="utf-8") as f:
        json.dump(indice, f, ensure_ascii=False)
    print(json.dumps({"archivos": len(archivos), "salida": a.salida}))


if __name__ == "__main__":
    main()
