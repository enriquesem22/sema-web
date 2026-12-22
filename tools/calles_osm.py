"""Genera las calles de una provincia para los mapas del panel, a partir de un extracto de OpenStreetMap.

Uso: python tools/calles_osm.py <28|08|21|41> <extracto.osm.pbf>

  <extracto.osm.pbf>  extracto de Geofabrik que contiene la provincia (https://download.geofabrik.de/europe/spain.html):
                      madrid (28), cataluna (08) o andalucia (21 y 41). Guardarlo fuera del repositorio.

Escribe en geo/ dos archivos compactos:
  - calles_red-<prov>.json: carreteras y calles principales (autovía a terciaria); se cargan al abrir la provincia.
  - calles-<prov>.json: el resto de calles (las de servicio, solo con nombre); se cargan al acercar el mapa.
Formato: {origen:[lon,lat], escala, tipos, nombres, vias, meta}. vias: [tipo, nombre, x0, y0, dx1, dy1, ...], con
coordenadas en 1/escala grados respecto a origen; nombre es el índice en `nombres`, o -1. Los tramos con el mismo nombre
y tipo se unen y se simplifican (Douglas-Peucker, 1,5 m).

La provincia se recorta con geo/limites-<prov>.json, que está simplificado: se añade un margen para no perder calles
junto al límite. Necesita osmium y shapely (pip install osmium shapely).
"""
import argparse
import json
import math
import os
from collections import defaultdict

import osmium
from shapely import prepare
from shapely.geometry import LineString, MultiLineString, Polygon
from shapely.ops import linemerge, unary_union

GEO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "geo")
# Nombre y esquina suroeste aproximada
PROVINCIAS = {
    "41": ("Sevilla", (-6.6, 36.8)),
    "28": ("Madrid", (-4.6, 39.8)),
    "08": ("Barcelona", (1.3, 41.1)),
    "21": ("Huelva", (-7.6, 36.7)),
}
TIPOS = ["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street",
         "pedestrian", "service", "road"]
RED = {"motorway", "trunk", "primary", "secondary", "tertiary"}
ESCALA = 100000          # 1e-5 grados (unos 0,9-1,1 m)
MY = 110950              # metros por grado de latitud
TOLERANCIA_M = 1.5
MARGEN = 0.01            # grados (cerca de 1 km) alrededor del límite provincial simplificado


def tipo_de(h):
    h = h.replace("_link", "")
    return h if h in TIPOS else None


def zona_provincia(prov):
    """Contorno de la provincia con su margen. Al simplificar los límites quedaron anillos de menos de 4 puntos: se saltan."""
    with open(os.path.join(GEO, f"limites-{prov}.json"), encoding="utf-8") as f:
        geoms = [x["geometry"] for x in json.load(f)["features"]]
    partes = [p for g in geoms for p in (g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]])]
    return unary_union([Polygon(p[0]).buffer(0) for p in partes if len(p[0]) >= 4]).buffer(MARGEN)


def leer_vias(extracto, prov):
    """(tipo, nombre, [(lon, lat), ...]) de cada vía de la provincia."""
    zona = zona_provincia(prov)
    prepare(zona)
    x0, y0, x1, y1 = zona.bounds
    lector = osmium.FileProcessor(extracto, osmium.osm.NODE | osmium.osm.WAY).with_locations() \
        .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.KeyFilter("highway"))
    for via in lector:
        t = tipo_de(via.tags["highway"])
        if t is None or (t == "service" and "name" not in via.tags):
            continue
        pts = [(n.lon, n.lat) for n in via.nodes if n.location.valid()]
        if len(pts) < 2 or not any(x0 <= x <= x1 and y0 <= y <= y1 for x, y in pts):
            continue
        if zona.intersects(LineString(pts)):
            yield t, (via.tags.get("name") or via.tags.get("ref") or "").strip(), pts


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("prov", choices=sorted(PROVINCIAS))
    ap.add_argument("extracto")
    a = ap.parse_args()
    provincia, (lon0, lat0) = PROVINCIAS[a.prov]
    with osmium.io.Reader(a.extracto, osmium.osm.NOTHING) as r:
        fecha = r.header().get("osmosis_replication_timestamp")
    mx = 111320 * math.cos(math.radians(lat0 + 0.6))      # metros por grado de longitud, hacia el centro de la provincia

    grupos = defaultdict(list)
    for t, nombre, pts in leer_vias(a.extracto, a.prov):
        grupos[(t, nombre)].append(LineString([((x - lon0) * mx, (y - lat0) * MY) for x, y in pts]))
    if not grupos:
        raise SystemExit(f"El extracto no tiene calles de la provincia de {provincia}.")

    salidas = {"calles_red": [], "calles": []}
    for (t, nombre), lineas in grupos.items():
        unidas = linemerge(MultiLineString(lineas)) if len(lineas) > 1 else lineas[0]
        for ln in (unidas.geoms if hasattr(unidas, "geoms") else [unidas]):
            s = ln.simplify(TOLERANCIA_M, preserve_topology=False)
            if not s.is_empty and s.length >= 1:
                salidas["calles_red" if t in RED else "calles"].append((t, nombre, list(s.coords)))

    for clave, vias in salidas.items():
        idx, filas = {}, []
        vias.sort(key=lambda v: (TIPOS.index(v[0]), v[1]))      # las más importantes primero
        for t, nombre, coords in vias:
            fila = [TIPOS.index(t), idx.setdefault(nombre, len(idx)) if nombre else -1]
            px = py = 0
            for i, (x, y) in enumerate(coords):
                ix, iy = round(x / mx * ESCALA), round(y / MY * ESCALA)
                if i and ix == px and iy == py:
                    continue
                fila += [ix - px, iy - py]
                px, py = ix, iy
            if len(fila) >= 6:
                filas.append(fila)
        doc = {
            "origen": [lon0, lat0], "escala": ESCALA, "tipos": TIPOS, "nombres": list(idx), "vias": filas,
            "meta": [
                {"label": "Fuente", "value": "© colaboradores de OpenStreetMap, licencia ODbL (openstreetmap.org/copyright)"},
                {"label": "Datos de OpenStreetMap a fecha de", "value": fecha},
                {"label": "Contenido", "value": f"Provincia de {provincia}: {len(filas)} tramos, {len(idx)} nombres (tools/calles_osm.py)"},
            ],
        }
        ruta = os.path.join(GEO, f"{clave}-{a.prov}.json")
        with open(ruta, "w", encoding="utf-8", newline="\n") as f:
            json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
        print(f"{clave}-{a.prov}: {len(filas)} tramos, {len(idx)} nombres, {os.path.getsize(ruta) / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
