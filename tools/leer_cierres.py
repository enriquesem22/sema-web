"""Vuelve a leer en el Portal de Subastas las subastas que ya han cerrado, para guardar cómo acabaron.

Sin iniciar sesión, el Portal enseña el importe de la puja más alta cuando la subasta ha concluido (comprobado el
22-12-2026, también en las de puja secreta). De cada subasta lee como mucho dos páginas: «Información general» (cómo está
y su fecha de conclusión real, con las prórrogas) y, si ha concluido, «Pujas». No descarga documentos.

Qué lee: las que ya han pasado su fecha de conclusión o han dejado de salir en la búsqueda, según datos/subastas.sqlite.
  - concluida, finalizada o cancelada, con las pujas entendidas: es definitivo y no se vuelve a pedir.
  - suspendida, o con algo que no se ha entendido: otra vez a los 7 días.
  - aún abierta (por una prórroga, o reanudada): otra vez al día siguiente.
Una petición por segundo; si el Portal responde 401, 403 o 429 se detiene y queda guardado lo ya leído. Lo que no se
entiende se guarda como «desconocido», nunca como desierta.

Resultado: datos/portal/cierres/<SUB>.json, que cargar_tablas.py lleva a la tabla «cierres».

Uso: python leer_cierres.py --boe <repo sema-subastas-boe> [--max N] [SUB ...]
"""
import argparse
import json
import re
import sqlite3
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

DEFINITIVOS = ("concluida", "finalizada", "cancelada")
ESTADOS = (("la subasta ha sido cancelada por la autoridad gestora", "cancelada"),
           ("la subasta se encuentra temporalmente suspendida", "suspendida"),
           ("la subasta ha sido finalizada por la autoridad gestora", "finalizada"),
           ("la subasta ha concluido su periodo de pujas", "concluida"))


def fecha(t):
    return datetime.fromisoformat(t.replace("Z", "+00:00")) if t else None


def pagina(cliente, sub, pestana):
    """(#contenido, momento de la lectura) de una pestaña, comprobando que es de esa subasta."""
    import portal_codigos
    import portal_fichas as pf
    url = f"{pf.PORTAL}{pf.DETALLE}?idSub={sub}" + (f"&ver={pestana}" if pestana != "1" else "")
    html, meta = cliente.get(url, "text/html", sub)
    arbol = portal_codigos.PaginaPortal().leer(html.decode("utf-8-sig"))
    contenido = arbol.find(".//*[@id='contenido']")
    h2 = contenido.find(".//h2") if contenido is not None else None
    if h2 is None or pf.SUB_ID.findall(pf.texto(h2)) != [sub]:
        raise ValueError("El HTML no es el de la subasta pedida.")
    return arbol, meta["consultado_utc"]


def leer(cliente, sub):
    import portal_base as pb
    arbol, leida = pagina(cliente, sub, "1")
    # solo el aviso de arriba, no los textos de la ficha
    aviso = pb.texto(arbol.find(".//*[@id='contenido']")).split("Datos de la subasta")[0]
    estado = next((e for frase, e in ESTADOS if frase in pb.norm(aviso)), None)
    fin = next((pb.fecha_iso(c["valor"]) for c in pb.campos_de_pagina(arbol, None) if c["etiqueta"] == "Fecha de conclusión"), None)
    if estado is None:
        estado = "abierta" if fin and fecha(fin) > fecha(leida) else "desconocido"
    pujas = []
    if estado in ("concluida", "finalizada"):
        arbol, leida = pagina(cliente, sub, "5")
        pujas = [dict(lote=p["lote"] or "0", texto=p["texto"][:500], importe=p["importe"]) for p in pb.pujas_de_pagina(arbol, None)]
    m = re.search(r"LA SUBASTA HA .*?\.|La subasta (?:ha sido|se encuentra) .*?\) ?\.|La subasta ha sido [^.]*\.", aviso)
    vuelve = re.search(r"Fecha de reanudación prevista:.*?ISO: ([^)]+)\)", aviso)
    return dict(sub=sub, leida=leida, estado=estado, fecha_conclusion=fin, aviso=m[0] if m else None,
                reanudacion=vuelve[1] if vuelve else None, pujas=pujas)


def definitivo(c):
    from cargar_tablas import estado_pujas
    if c["estado"] == "cancelada":
        return True
    return c["estado"] in DEFINITIVOS and bool(c["pujas"]) and all(
        estado_pujas(p["texto"], p["importe"]) == "sin_pujas" or p["importe"] for p in c["pujas"])


def pendientes(boe, carpeta, ahora):
    con = sqlite3.connect(f"file:{boe / 'datos' / 'subastas.sqlite'}?mode=ro", uri=True)
    salida = []
    for sub, activa, fin in con.execute("SELECT sub, activa, fecha_conclusion FROM subastas ORDER BY fecha_conclusion DESC, sub"):
        if activa and not (fin and fecha(fin) < ahora):
            continue
        ruta = carpeta / f"{sub}.json"
        if ruta.exists():
            c = json.loads(ruta.read_text(encoding="utf-8"))
            espera = timedelta(hours=20) if c["estado"] == "abierta" else timedelta(days=7)
            if definitivo(c) or ahora - fecha(c["leida"]) < espera:
                continue
        salida.append(sub)
    return salida


def ejecutar(boe, subs=None, maximo=None, cliente=None, ahora=None):
    sys.path[:0] = [str(boe), str(Path(__file__).resolve().parent)]
    import portal_fichas as pf
    cliente, carpeta = cliente or pf.Cliente(), boe / "datos" / "portal" / "cierres"
    carpeta.mkdir(parents=True, exist_ok=True)
    subs = subs or pendientes(boe, carpeta, ahora or datetime.now(timezone.utc))
    cuenta, fallos = {}, []
    for sub in subs[:maximo]:
        try:
            c = leer(cliente, sub)
        except pf.AccesoDetenido as e:
            fallos.append(f"Detenido: {e}")
            break
        except (ValueError, OSError, pf.HTTPException) as e:
            fallos.append(f"{sub}: {e}")
            if len(fallos) >= 10 and not cuenta:
                break                         # el Portal no responde: no insistir
            continue
        pf.escribir_json(carpeta / f"{sub}.json", c)
        cuenta[c["estado"]] = cuenta.get(c["estado"], 0) + 1
        if c["estado"] in ("concluida", "finalizada", "desconocido") and not definitivo(c):
            fallos.append(f"{sub}: resultado no entendido")
    return dict(pendientes=len(subs), leidas=cuenta, peticiones=cliente.peticiones, avisos=fallos)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("sub", nargs="*")
    ap.add_argument("--boe", type=Path, required=True)
    ap.add_argument("--max", type=int)
    a = ap.parse_args()
    r = ejecutar(a.boe.resolve(), a.sub, a.max)
    for x in r["avisos"]:
        print("::warning::" + x, file=sys.stderr)
    print(json.dumps(r, ensure_ascii=False))
    if r["avisos"] and not r["leidas"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
