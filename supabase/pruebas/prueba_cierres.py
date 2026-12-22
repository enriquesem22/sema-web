"""Prueba leer_cierres.py sin red, con páginas inventadas. Uso: python prueba_cierres.py <repo sema-subastas-boe>"""
import json
import sqlite3
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

BOE = Path(sys.argv[1]).resolve()
sys.path[:0] = [str(BOE), str(Path(__file__).resolve().parents[2] / "tools")]
import cargar_tablas as ct  # noqa: E402
import leer_cierres as lc  # noqa: E402
import portal_fichas as pf  # noqa: E402

AHORA = datetime.now(timezone.utc)
AYER, MANANA = ((AHORA + timedelta(days=d)).isoformat(timespec="seconds") for d in (-1, 1))
CONCLUIDA = "LA SUBASTA HA CONCLUIDO SU PERIODO DE PUJAS (pendiente de finalización)."


def sub(n):
    return f"SUB-JA-2026-{n}"


def html(s, cuerpo):
    return f"<html><body><div id='contenido'><h2>Subasta {s}</h2>{cuerpo}</div></body></html>".encode()


def general(aviso, fin):
    f = f"<tr><th>Fecha de conclusión</th><td>x (ISO: {fin})</td></tr>" if fin else ""
    return (f"<p>{aviso}</p><h3>Datos de la subasta</h3><table><tr><th>Descripción</th><td>La subasta ha sido cancelada por la "
            f"autoridad gestora en 2010</td></tr>{f}</table>")


UNA = "<h3>Pujas</h3><h4>Puja máxima de la subasta</h4><p><strong>{}</strong></p>"
TABLA = "<h4>Pujas máximas</h4><table><tr><th>Lote</th><th>Importe</th></tr>{}</table>"
CASOS = {  # sub → (aviso, conclusión, pestaña Pujas)
    1: (CONCLUIDA, AYER, UNA.format("1.234,50 €")),
    2: (CONCLUIDA, AYER, UNA.format("La subasta no ha recibido pujas.")),
    3: (CONCLUIDA, AYER, TABLA.format("<tr><td>1</td><td>900,00 €</td></tr><tr><td>2</td><td>Sin puja</td></tr>")),
    4: ("La subasta ha sido cancelada por la autoridad gestora (Por ingreso) .", None, None),
    5: ("La subasta se encuentra temporalmente suspendida (n) . Fecha de reanudación prevista: x (ISO: 2027-01-07T12:00:00+01:00)", None, None),
    6: ("", MANANA, None),
    7: (CONCLUIDA, AYER, UNA.format("Texto nuevo del Portal")),
    8: ("Aviso nunca visto.", None, None),
    9: (CONCLUIDA, AYER, UNA.format("5.000,00 €")),       # importe único con varios lotes
}
pedidas = []


def abrir(url, _):
    pedidas.append(url)
    n = int(url.split("2026-")[1].split("&")[0])
    if n == 99:
        return 403, None, "text/html", b""
    aviso, fin, pujas = CASOS[n]
    return 200, None, "text/html", html(sub(n), pujas if "ver=5" in url else general(aviso, fin))


def igual(nombre, a, b):
    if a != b:
        raise SystemExit(f"MAL  {nombre}: {a!r} (se esperaba {b!r})")
    print("ok  ", nombre)


with tempfile.TemporaryDirectory() as t:
    t = Path(t)
    (t / "datos").mkdir()
    con = sqlite3.connect(t / "datos" / "subastas.sqlite")
    con.execute("CREATE TABLE subastas (sub, activa, fecha_conclusion)")
    con.executemany("INSERT INTO subastas VALUES (?,?,?)", [(sub(n), 0, AYER if c[1] == AYER else None) for n, c in CASOS.items()]
                    + [(sub(50), 1, (AHORA + timedelta(days=30)).isoformat()), (sub(51), 1, None)])
    con.commit()

    def correr(**k):
        pedidas.clear()
        return lc.ejecutar(t, cliente=pf.Cliente(abrir=abrir, pausa=0), **k)

    r = correr()
    igual("no pide las que siguen activas", r["pendientes"], len(CASOS))
    igual("estados", r["leidas"], {"concluida": 5, "cancelada": 1, "suspendida": 1, "abierta": 1, "desconocido": 1})
    igual("las pujas solo se piden si ha concluido", sum("ver=5" in u for u in pedidas), 5)
    igual("avisa de lo que no entiende", len(r["avisos"]), 2)
    igual("repetir no pide nada", correr()["pendientes"], 0)
    igual("al día siguiente, solo la prorrogada", correr(ahora=AHORA + timedelta(days=1))["pendientes"], 1)
    igual("a los 8 días, además la suspendida y las no entendidas", correr(ahora=AHORA + timedelta(days=8))["pendientes"], 4)
    r = correr(subs=[sub(99), sub(1)])
    igual("si el Portal corta el acceso, para", (r["leidas"], len(pedidas)), ({}, 1))

    lotes = {3: ["1", "2"], 9: ["1", "2"]}
    datos = dict(subastas=[dict(sub=sub(n), grupo="g", url_ficha="u") for n in CASOS], lecturas=[], cierres=[], lotes=[
        dict(id=f"{sub(n)}_{l}", sub=sub(n), lote=l, valor_subasta=1, tasacion=None) for n in CASOS for l in lotes.get(n, ["0"])])
    ct.anadir_portal(datos, t)
    igual("resultados", {c["id"][12:]: (c["resultado"], c["precio_cierre"]) for c in datos["cierres"]}, {
        "1_0": ("con_pujas", 1234.5), "2_0": ("desierta", None), "3_1": ("con_pujas", 900.0), "3_2": ("desierta", None),
        "4_0": ("cancelada", None), "5_0": ("suspendida", None)})
    igual("lo no entendido no es desierta", [x["pujas"] for x in datos["lecturas"] if x["lote_id"] == sub(7) + "_0"], ["no_consta"])
print("Todo correcto")
