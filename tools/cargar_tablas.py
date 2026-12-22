"""Carga las subastas en las tablas de Supabase (supabase/migrations/20261222180000_subastas_en_tablas.sql).

Lee lo que ya tiene guardado sema-subastas-boe, sin pedir nada al Portal: datos/subastas.sqlite y, para el historial de
pujas, todas las fichas descargadas de cada subasta (no solo la última). Se envía todo en una llamada a cargar_subastas:
entra completo o no entra.

Uso:
  python cargar_tablas.py --boe <repo sema-subastas-boe>                 sube a Supabase
  python cargar_tablas.py --boe <repo> --salida datos.json               solo escribe lo que subiría (para probar)
Variables de entorno: SUPABASE_URL y SUPABASE_SERVICE_KEY, como subir_supabase.py.
"""
import argparse
import json
import os
import re
import sqlite3
import sys
from collections import defaultdict
from pathlib import Path

IMPORTES = ("valor_subasta", "tasacion", "deposito", "puja_minima", "tramos", "cantidad_reclamada")
OCUPACION = (("sin ocupantes", "sin_ocupantes"), ("ocupantes con derecho", "ocupantes_con_derecho"),
             ("ocupantes sin derecho", "ocupantes_sin_derecho"), ("ocupante desconocido", "ocupante_desconocido"))


def estado_pujas(texto, importe=None):
    """Texto de la pestaña Pujas → estado. Lo que no se reconoce es «no_consta», nunca «sin_pujas»."""
    t = " ".join(str(texto or "").lower().split())
    if importe:
        return "con_pujas"
    if "secreta" in t:
        return "secreta"
    if "apertura de la subasta se producirá" in t:
        return "no_abierta"
    if "ha recibido alguna puja" in t or re.match(r"con pujas?\b", t):
        return "con_pujas"
    if "no ha recibido pujas" in t or re.fullmatch(r"sin pujas?\.?", t):
        return "sin_pujas"
    return "no_consta"


def catastral(texto):
    """(referencia de 20 caracteres, parcela de 14) o vacío en lo que no se pueda asegurar."""
    t = re.sub(r"[^0-9A-Z]", "", str(texto or "").upper())
    if len(t) < 14 or sum(c.isdigit() for c in t[:14]) < 9 or not t[:5].isdigit():
        return None, None
    return (t if len(t) == 20 else None), (t[:14] if len(t) in (14, 18, 20) else None)


def ocupacion(texto):
    t = str(texto or "").lower()
    return next((v for k, v in OCUPACION if t.startswith(k)), "no_consta")


def si_no(texto):
    return {"sí": True, "si": True, "no": False}.get(str(texto or "").strip().lower())


def positivo(v):
    """0,00 € en el Portal es «no consta» en tasación, cargas, etc."""
    return v if v and v > 0 else None


def lote_id(sub, lote):
    return f"{sub}_{lote or 0}"


def lecturas(boe, lotes_de):
    """Una lectura por lote y ficha descargada. «lotes_de»: SUB → lotes que tiene (los de su última ficha)."""
    sys.path.insert(0, str(boe))
    import portal_base as pb
    raiz, salida = boe / "datos" / "portal", {}
    for ruta in sorted((raiz / "fichas").glob("SUB-*/*/ficha.json")):
        f = json.loads(ruta.read_text(encoding="utf-8"))
        lotes, pujas, leidas = lotes_de.get(f["sub"]), {}, {}
        if not lotes:
            continue
        for p in f.get("paginas", []):
            if p["pestana"] != "5" or not (raiz / p["archivo"]).exists():
                continue
            for x in pb.pujas_de_pagina(pb.leer_html(raiz / p["archivo"]), p.get("lote")):
                if x["lote"] not in pujas or p.get("lote"):       # la página de cada lote manda sobre la tabla
                    pujas[x["lote"]], leidas[x["lote"]] = x, p.get("consultado_utc") or f["consultado_utc"]
        for lote in lotes:
            k = lote if lote in pujas else "" if len(lotes) == 1 and "" in pujas else None
            if k is None:
                continue
            x = pujas[k]
            fila = dict(lote_id=lote_id(f["sub"], lote), leida=leidas[k], con_sesion=False,
                        pujas=estado_pujas(x["texto"], x["importe"]), importe=positivo(x["importe"]), texto=x["texto"][:500])
            salida[(fila["lote_id"], fila["leida"])] = fila
    return list(salida.values())


def preparar(boe):
    con = sqlite3.connect(f"file:{boe / 'datos' / 'subastas.sqlite'}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row

    def filas(sql):
        return [dict(r) for r in con.execute(sql)]

    busquedas = defaultdict(list)             # provincia → [(captura, momento)]
    for c in filas("SELECT captura, fecha_captura FROM capturas ORDER BY captura"):
        busquedas[c["captura"].split("/")[0]].append((c["captura"], c["fecha_captura"]))
    momento = {c: m for b in busquedas.values() for c, m in b}
    fichas = defaultdict(list)                # sin la pestaña que el panel tampoco publica
    sys.path.insert(0, str(boe))
    import portal_base as pb
    for c in filas("SELECT * FROM campos ORDER BY sub, orden"):
        if c["pestana"] != pb.PESTANA_PERSONAL:
            fichas[c["sub"]].append([c["pestana"], c["lote"], c["bien"], c["seccion"], c["etiqueta"], c["valor"]])

    subastas = []
    for s in filas("SELECT * FROM subastas"):
        ultimas = {}                          # última búsqueda de cada provincia en la que salió
        for v in (s["vista_en"] or "").split(","):
            if v:
                ultimas[v.split("/")[0]] = max(v, ultimas.get(v.split("/")[0], ""))
        falta = [next((m for c, m in busquedas[p] if c > v), None) for p, v in ultimas.items()]
        subastas.append(dict(
            sub=s["sub"], activa=bool(s["activa"]), estado_portal=s["estado_portal"], grupo=s["grupo"],
            tipo_subasta=s["tipo_subasta"], autoridad=s["autoridad"],
            provincias_busqueda=[p for p in (s["provincias_busqueda"] or "").split(",") if p],
            fecha_inicio=s["fecha_inicio"], fecha_conclusion=s["fecha_conclusion"], anuncio_boe=s["anuncio_boe"],
            acceso_restringido=bool(s["acceso_restringido"]), url_ficha=s["url_ficha"],
            vista_ultima=max((momento[v] for v in ultimas.values()), default=None),
            falta_desde=None if s["activa"] or not falta or None in falta else max(falta),
            ficha_leida=s["consultado_utc"], ficha=fichas[s["sub"]]))

    lotes, lotes_de = [], defaultdict(list)
    for l in filas("SELECT * FROM lotes"):
        lotes_de[l["sub"]].append(l["lote"])
        fila = dict(id=lote_id(l["sub"], l["lote"]), sub=l["sub"], lote=l["lote"] or "0")
        for k in IMPORTES:
            fila[k], fila[k + "_texto"] = positivo(l[k]), l[k + "_texto"]
        lotes.append(fila)

    ids, bienes = {l["id"] for l in lotes}, []
    for b in filas("SELECT * FROM bienes"):
        lid = lote_id(b["sub"], b["lote"])
        if lid not in ids:
            raise SystemExit(f"{lid}: bien sin lote")
        ref, parcela = catastral(b["referencia_catastral"])
        bienes.append(dict(
            id=f"{lid}_{b['bien']}", lote_id=lid, vigente=True, ref_catastral=ref, ref_parcela=parcela,
            ref_catastral_texto=b["referencia_catastral"], ocupacion=ocupacion(b["situacion_posesoria"]),
            ocupacion_texto=b["situacion_posesoria"], vivienda_habitual=si_no(b["vivienda_habitual"]),
            visitable=si_no(b["visitable"]), cargas=positivo(b["cargas_importe"]), cargas_texto=b["cargas"],
            url_mapa=b["url_google_punto"] or b["url_google_direccion"],
            **{k: b[k] for k in ("sub", "bien", "clase", "subtipo", "descripcion", "direccion", "codigo_postal", "localidad",
                                 "municipio", "municipio_ine", "provincia", "idufir", "inscripcion_registral", "lat", "lon",
                                 "ubicacion_precision", "direccion_oficial", "direccion_comprobacion", "url_catastro")}))

    archivos = {}
    for d in filas("SELECT * FROM documentos"):
        archivos[(d["sub"], d["url"])] = dict(sub=d["sub"], lote=d["lote"] or None, tipo="documento",
                                              nombre=d["etiqueta"] or "Documento", url=d["url"], sha256=d["sha256"],
                                              tipo_mime=d["tipo_mime"], bytes=d["bytes"], leido=d["consultado_utc"])
    for a in filas("SELECT * FROM anuncios"):
        archivos[(a["sub"], a["url"])] = dict(sub=a["sub"], lote=None, tipo="anuncio", nombre=a["anuncio"], url=a["url"],
                                              sha256=None, tipo_mime="text/html", bytes=None, leido=None)
    return dict(subastas=subastas, lotes=lotes, bienes=bienes, lecturas=lecturas(boe, lotes_de), archivos=list(archivos.values()))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--boe", type=Path, required=True)
    ap.add_argument("--salida", type=Path)
    a = ap.parse_args()
    if not a.salida and not all(os.environ.get(v, "").strip() for v in ("SUPABASE_URL", "SUPABASE_SERVICE_KEY")):
        raise SystemExit("Faltan SUPABASE_URL o SUPABASE_SERVICE_KEY: no se sube nada.")
    datos = preparar(a.boe.resolve())
    cuerpo = json.dumps({"datos": datos}, ensure_ascii=False, separators=(",", ":")).encode()
    if a.salida:
        a.salida.write_bytes(cuerpo)
        print(json.dumps({**{k: len(v) for k, v in datos.items()}, "bytes": len(cuerpo)}))
        return
    from subir_supabase import peticion
    st, r = peticion("POST", "/rest/v1/rpc/cargar_subastas", cuerpo)
    if st >= 300:
        raise SystemExit(f"Error {st} al cargar las tablas (no se ha cambiado nada): {r[:500]!r}")
    print(r.decode())


if __name__ == "__main__":
    main()
