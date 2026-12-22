"""Carga las subastas en las tablas de Supabase (supabase/migrations/20261222130350_subastas_en_tablas.sql).

Lee lo que ya tiene guardado sema-subastas-boe, sin pedir nada al Portal: datos/subastas.sqlite y, para el historial de
pujas, todas las fichas descargadas de cada subasta (no solo la última) y las relecturas tras el cierre (leer_cierres.py). De Supabase lee lo que solo está allí: los cierres
de la app, las descargas del BOE con sesión (importe de las pujas) y el índice de mapas. Se envía todo en una llamada a
cargar_subastas: entra completo o no entra.

Uso:
  python cargar_tablas.py --boe <repo sema-subastas-boe>                 sube a Supabase
  python cargar_tablas.py --boe <repo> --salida datos.json               solo escribe lo que subiría (para probar)
      con --cierres, --docs-boe e --indice se leen de archivos en vez de Supabase
Variables de entorno: SUPABASE_URL y SUPABASE_SERVICE_KEY, como subir_supabase.py.
"""
import argparse
import base64
import gzip
import json
import os
import re
import sqlite3
import sys
import time
from collections import defaultdict
from datetime import datetime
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
        archivos[(d["sub"], d["url"])] = dict(sub=d["sub"], lote=d["lote"] or None, bien=None, ruta=None, tipo="documento",
                                              nombre=d["etiqueta"] or "Documento", url=d["url"], sha256=d["sha256"],
                                              tipo_mime=d["tipo_mime"], bytes=d["bytes"], leido=d["consultado_utc"])
    for a in filas("SELECT * FROM anuncios"):
        archivos[(a["sub"], a["url"])] = dict(sub=a["sub"], lote=None, bien=None, ruta=None, tipo="anuncio", nombre=a["anuncio"], url=a["url"],
                                              sha256=None, tipo_mime="text/html", bytes=None, leido=None)
    return dict(subastas=subastas, lotes=lotes, bienes=bienes, lecturas=lecturas(boe, lotes_de), archivos=list(archivos.values()))


def momento(t):
    return datetime.fromisoformat(t.replace("Z", "+00:00"))


def cierres_app(texto):
    """Tabla de la app de cierres (JSON con gzip y en base64) → filas de «cierres»."""
    import portal_base as pb
    t = json.loads(gzip.decompress(base64.b64decode(texto)))
    cols = [c if isinstance(c, str) else c["name"] for c in t["columns"]]
    provincias = json.loads(pb.GEO.read_text(encoding="utf-8"))["provincias"]
    salida = []
    for f in t["rows"]:
        c = f if isinstance(f, dict) else dict(zip(cols, f))
        if not c["fecha_conclusion"] or momento(c["consultado_utc"]) <= momento(c["fecha_conclusion"]):
            continue                          # leída antes de cerrar: no prueba nada
        res = "adjudicada" if c["precio_tipo"] == "adjudicacion" else c["resultado"]
        precio = positivo(c["precio_cierre"])
        if (res in ("con_pujas", "adjudicada")) != bool(precio):
            res, precio = "sin_dato", None
        salida.append(dict(
            id=lote_id(c["sub"], c["lote"]), fuente="app_cierres", sub=c["sub"], lote=str(c["lote"] or 0), leida=c["consultado_utc"],
            fecha_conclusion=c["fecha_conclusion"], resultado=res, precio_cierre=precio, tipos=c["subtipos"] or "Otros bienes",
            provincia=provincias.get(c["provincia"], c["provincia"]), tasacion=positivo(c["tasacion"]),
            valor_subasta=positivo(c["valor_subasta"]),
            **{k: c[k] for k in ("estado_portal", "grupo", "municipio", "municipio_ine", "n_bienes", "lat", "lon",
                                 "ubicacion_precision", "url_ficha")}))
    return salida


def anadir_boe(datos, docs):
    """Descargas del BOE con sesión (docs …/sema/boe/<SUB>): lecturas con importe, resultados si se leyó tras el cierre y la
    copia de los archivos. Un archivo que ya está en la ficha pública no se repite: se anota dónde está su copia."""
    import portal_base as pb
    lotes, subastas = {l["id"]: l for l in datos["lotes"]}, {s["sub"]: s for s in datos["subastas"]}
    por_hash, anuncios = {}, {}
    for a in datos["archivos"]:
        if a["sha256"]:
            por_hash[(a["sub"], a["sha256"][:12])] = a
        if a["tipo"] == "anuncio":
            anuncios[(a["sub"], a["nombre"])] = a
    fuera = []
    for d in docs:
        x = d["data"]
        sub = x["sub"]
        if sub not in subastas:
            fuera.append(sub)
            continue
        campos = json.loads(x.get("campos_json") or "[]")
        cierre = next((c["valor"] for c in campos if c["etiqueta"] == "Fecha de conclusión"), None)
        cierre = pb.fecha_iso(cierre)
        for c in campos:
            m = re.fullmatch(r"Pujas(?: · lote (\w+))?", c["seccion"] or "")
            if not m or c["etiqueta"] != "Puja más alta" or not x.get("con_sesion"):
                continue
            lid = lote_id(sub, m[1])
            if lid not in lotes:
                raise SystemExit(f"{lid}: puja de un lote que no está en su ficha")
            importe = positivo(pb.importe(c["valor"]))
            pujas = estado_pujas(c["valor"], importe)
            datos["lecturas"].append(dict(lote_id=lid, leida=x["consultado_utc"], con_sesion=True, pujas=pujas, importe=importe,
                                          texto=c["valor"][:500]))
            if cierre and momento(x["consultado_utc"]) > momento(cierre) and (importe or pujas == "sin_pujas"):
                l, s = lotes[lid], subastas[sub]
                datos["cierres"].append(dict(
                    id=lid, fuente="boe_sesion", sub=sub, lote=l["lote"], leida=x["consultado_utc"], fecha_conclusion=cierre,
                    resultado="con_pujas" if importe else "desierta", precio_cierre=importe, grupo=s["grupo"],
                    valor_subasta=l["valor_subasta"], tasacion=l["tasacion"], url_ficha=s["url_ficha"]))
        for a in json.loads(x.get("archivos_json") or "[]"):
            h = re.search(r"_([0-9a-f]{12})\.\w+$", a["nombre"])
            ya = por_hash.get((sub, h[1])) if h else anuncios.get((sub, a["nombre"].rsplit(".", 1)[0]))
            if ya:
                ya["ruta"] = a.get("web_path")
                continue
            datos["archivos"].append(dict(
                sub=sub, lote=a.get("lote") or None, bien=None, nombre=a["etiqueta"] or a["nombre"], url=a.get("boe_url"),
                tipo="foto" if str(a["tipo_mime"]).startswith("image/") else "documento",
                ruta=a.get("web_path"), sha256=None, tipo_mime=a["tipo_mime"], bytes=a["bytes"], leido=x["consultado_utc"]))
    if fuera:
        print("::warning::Descargas del BOE de subastas que no están en la base: " + ", ".join(fuera), file=sys.stderr)


def anadir_portal(datos, boe):
    """Relecturas del Portal tras el cierre (leer_cierres.py): resultado de cada lote y lectura de su puja final."""
    subastas, lotes_de = {s["sub"]: s for s in datos["subastas"]}, defaultdict(dict)
    for l in datos["lotes"]:
        lotes_de[l["sub"]][l["lote"]] = l
    for ruta in sorted((boe / "datos" / "portal" / "cierres").glob("SUB-*.json")):
        c = json.loads(ruta.read_text(encoding="utf-8"))
        s, lotes = subastas.get(c["sub"]), lotes_de.get(c["sub"], {})
        if not s:
            continue
        pujas = {p["lote"]: p for p in c["pujas"]}
        fin = c["fecha_conclusion"]
        if c["pujas"] and not (set(pujas) & set(lotes)) and len(lotes) > 1:
            print(f"::warning::{c['sub']}: el Portal da una puja para toda la subasta y no por lote; queda sin dato", file=sys.stderr)
        for lote, l in lotes.items():
            # una puja sin número de lote en una subasta con varios es de la subasta entera: no se reparte
            p = pujas.get(lote) or (pujas.get("0") if len(lotes) == 1 else None)
            importe, res = positivo(p["importe"]) if p else None, "sin_dato"
            pujado = estado_pujas(p["texto"], importe) if p else "no_consta"
            if c["estado"] in ("cancelada", "suspendida"):
                res = c["estado"]
            elif c["estado"] in ("concluida", "finalizada") and fin and momento(c["leida"]) > momento(fin):
                res = "con_pujas" if importe else "desierta" if pujado == "sin_pujas" else "sin_dato"
            if p:
                datos["lecturas"].append(dict(lote_id=l["id"], leida=c["leida"], con_sesion=False, pujas=pujado, importe=importe,
                                              texto=p["texto"]))
            if res != "sin_dato":
                datos["cierres"].append(dict(
                    id=l["id"], fuente="portal", sub=c["sub"], lote=lote, leida=c["leida"],
                    fecha_conclusion=None if res in ("cancelada", "suspendida") else fin, resultado=res, precio_cierre=importe,
                    estado_portal=c["aviso"], grupo=s["grupo"], valor_subasta=l["valor_subasta"], tasacion=l["tasacion"],
                    url_ficha=s["url_ficha"]))


def anadir_mapas(datos, indice):
    subs = {s["sub"] for s in datos["subastas"]}
    for a in indice["archivos"]:
        m = re.fullmatch(r"sema-mapa-(sat-)?(SUB-[A-Z0-9-]+)_([A-Za-z0-9]+)_(\d+)_(\w+)\.b64\.txt", a["nombre"])
        if m and m[2] in subs:
            datos["archivos"].append(dict(sub=m[2], lote=m[3], bien=int(m[4]), tipo="satelite" if m[1] else "mapa",
                                          nombre=("Satélite " if m[1] else "Mapa ") + m[5], url=None, ruta=a["nombre"], sha256=None,
                                          tipo_mime="text/plain", bytes=a.get("bytes"), leido=a.get("modificado")))


def de_supabase(ruta):
    from subir_supabase import peticion
    st, r = peticion("GET", ruta)
    if st >= 300:
        raise SystemExit(f"Error {st} al leer {ruta} (no se ha cambiado nada): {r[:300]!r}")
    return r.decode()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--boe", type=Path, required=True)
    ap.add_argument("--salida", type=Path)
    ap.add_argument("--cierres", type=Path)
    ap.add_argument("--docs-boe", type=Path)
    ap.add_argument("--indice", type=Path)
    a = ap.parse_args()
    if not a.salida and not all(os.environ.get(v, "").strip() for v in ("SUPABASE_URL", "SUPABASE_SERVICE_KEY")):
        raise SystemExit("Faltan SUPABASE_URL o SUPABASE_SERVICE_KEY: no se sube nada.")
    def leer(archivo, ruta):
        return archivo.read_text(encoding="utf-8") if archivo else None if a.salida else de_supabase(ruta)

    datos = preparar(a.boe.resolve())
    cierres = leer(a.cierres, "/storage/v1/object/panel/sema-panel-sp_cierres.b64.txt")
    docs = leer(a.docs_boe, "/rest/v1/docs?select=path,data&order=path&path=like.data/users/titular/sema/boe/*&limit=1000")
    indice = leer(a.indice, "/storage/v1/object/panel/indice.json")
    datos["cierres"] = cierres_app(cierres) if cierres else []
    docs = json.loads(docs) if docs else []
    if len(docs) >= 1000:
        raise SystemExit("Hay 1000 descargas del BOE o más: hay que leerlas por páginas. No se ha cambiado nada.")
    anadir_boe(datos, docs)
    anadir_portal(datos, a.boe.resolve())
    if indice:
        anadir_mapas(datos, json.loads(indice))
    cuerpo = json.dumps({"datos": datos}, ensure_ascii=False, separators=(",", ":")).encode()
    if a.salida:
        a.salida.write_bytes(cuerpo)
        print(json.dumps({**{k: len(v) for k, v in datos.items()}, "bytes": len(cuerpo)}))
        return
    from subir_supabase import peticion
    # Supabase corta a los 8 s; si está saturado se vuelve a intentar. Entra todo o nada, así que repetir no duplica.
    for espera in (20, 60, None):
        st, r = peticion("POST", "/rest/v1/rpc/cargar_subastas", cuerpo)
        if b'"57014"' not in r or espera is None:
            break
        print(f"Supabase ha tardado demasiado: nuevo intento en {espera} s", file=sys.stderr, flush=True)
        time.sleep(espera)
    if st >= 300:
        raise SystemExit(f"Error {st} al cargar las tablas (no se ha cambiado nada): {r[:500]!r}")
    print(r.decode())


if __name__ == "__main__":
    main()
