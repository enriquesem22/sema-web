"""Contornos de los municipios de una provincia y de la propia provincia, en GeoJSON, a partir de es-atlas.

Uso: python geo_limites.py municipalities.json 08 salida.json

municipalities.json es el TopoJSON de es-atlas 0.6.0 (https://cdn.jsdelivr.net/npm/es-atlas@0.6.0/es/municipalities.json),
con datos del Instituto Geográfico Nacional. Escribe el mismo formato que usa el panel: un Feature por municipio con
{ine, nombre} y uno más para la provincia con {nombre, provincia: true}.
"""
import json
import sys


def decodificar_arcos(topo):
    sx, sy = topo["transform"]["scale"]
    tx, ty = topo["transform"]["translate"]
    arcos = []
    for arco in topo["arcs"]:
        x = y = 0
        puntos = []
        for dx, dy in arco:
            x += dx
            y += dy
            puntos.append([round(x * sx + tx, 6), round(y * sy + ty, 6)])
        arcos.append(puntos)
    return arcos


def anillo(arcos, indices):
    puntos = []
    for i in indices:
        tramo = arcos[i] if i >= 0 else list(reversed(arcos[~i]))
        puntos.extend(tramo if not puntos else tramo[1:])
    return puntos


def geometria(arcos, g):
    if g["type"] == "Polygon":
        return {"type": "Polygon", "coordinates": [anillo(arcos, r) for r in g["arcs"]]}
    if g["type"] == "MultiPolygon":
        return {"type": "MultiPolygon", "coordinates": [[anillo(arcos, r) for r in p] for p in g["arcs"]]}
    return None


def main():
    origen, prov, salida = sys.argv[1], sys.argv[2], sys.argv[3]
    topo = json.load(open(origen, encoding="utf-8"))
    arcos = decodificar_arcos(topo)
    feats = []
    for g in topo["objects"]["municipalities"]["geometries"]:
        if str(g.get("id", "")).startswith(prov):
            geo = geometria(arcos, g)
            if geo:
                feats.append({"type": "Feature", "properties": {"ine": g["id"], "nombre": g["properties"]["name"]}, "geometry": geo})
    for g in topo["objects"]["provinces"]["geometries"]:
        if g.get("id") == prov:
            feats.append({"type": "Feature", "properties": {"nombre": g["properties"]["name"], "provincia": True},
                          "geometry": geometria(arcos, g)})
    doc = {"type": "FeatureCollection",
           "fuente": "Instituto Geográfico Nacional (IGN), Equipamiento Geográfico de Referencia Nacional, vía es-atlas 0.6.0",
           "features": feats}
    with open(salida, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
    print(prov, len(feats), "features")


if __name__ == "__main__":
    main()
