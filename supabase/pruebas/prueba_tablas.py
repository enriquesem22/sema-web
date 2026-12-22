"""Prueba las tablas y vistas de subastas en un Postgres local vacío (nunca en el proyecto).

  psql "$PG" -f supabase/pruebas/entorno_local.sql, después las migraciones en orden, y:
  python supabase/pruebas/prueba_tablas.py "$PG" <archivo de cargar_tablas.py --salida>
"""
import copy
import json
import subprocess
import sys
import tempfile
import time

PG, ARCHIVO = sys.argv[1:3]
DATOS = json.load(open(ARCHIVO, encoding="utf-8"))["datos"]
UID, OTRO = "00000000-0000-0000-0000-000000000001", "00000000-0000-0000-0000-000000000002"
MARCA = "data/users/titular/sema/marcas/"


def sql(q, rol="postgres", uid=""):
    with tempfile.NamedTemporaryFile("w", suffix=".sql", encoding="utf-8") as f:
        f.write(f"set request.jwt.claim.sub = '{uid}'; set role {rol};\n{q}")
        f.flush()
        r = subprocess.run(["psql", PG, "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-f", f.name], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(r.stderr.strip())
    return r.stdout.strip()


def cargar(d, rol="service_role"):
    return sql(f"select public.cargar_subastas($carga${json.dumps(d, ensure_ascii=False)}$carga$::jsonb);", rol)


def falla(que, fn, texto=""):
    try:
        fn()
    except RuntimeError as e:
        assert texto in str(e), f"{que}: error inesperado: {e}"
        print("ok  ", que)
        return
    raise AssertionError(que + ": tenía que fallar")


def igual(que, a, b):
    assert str(a) == str(b), f"{que}: {a} != {b}"
    print("ok  ", que, "·", a)


def foto():
    return sql("select md5(string_agg(t::text, '' order by t::text)) from (select l::text t from public.lotes l union all "
               "select b::text from public.bienes b union all select s::text from public.subastas s union all "
               "select x::text from public.lecturas x union all select a::text from public.archivos a union all select c::text from public.cierres c) z;")


def foto_sin_id():
    return sql("select md5(string_agg(t, '' order by t)) from (select l::text t from public.lotes l union all select b::text from "
               "public.bienes b union all select s::text from public.subastas s union all select x::text from public.lecturas x union all "
               "select c::text from public.cierres c union all select (to_jsonb(a) - 'id')::text from public.archivos a) z;")


t = time.time()
r = json.loads(cargar(DATOS))
print(f"carga completa en {time.time() - t:.1f} s:", r)
antes, antes_sin_id = foto(), foto_sin_id()
igual("repetir la carga no añade lecturas", json.loads(cargar(DATOS))["lecturas_nuevas"], 0)
igual("repetir la carga no cambia nada", foto(), antes)

lotes = {l["id"]: l for l in DATOS["lotes"]}
activas = {s["sub"] for s in DATOS["subastas"] if s["activa"]}
fin = {s["sub"]: s["fecha_conclusion"] for s in DATOS["subastas"]}
cerrados = {c["id"] for c in DATOS["cierres"]}
solo = cerrados - set(lotes)
n = sum(l["sub"] in activas and l["id"] not in cerrados for l in lotes.values())
igual("lotes en Activas", sql("select count(*) from vista_activas;"), n)
igual("lotes en Histórico", sql("select count(*) from vista_historico;"), len(lotes) - n + len(solo))
igual("sin filas repetidas", sql("select count(*) - count(distinct id) from (select id from vista_activas union all select id from vista_historico) z;"), 0)
igual("todo resultado se leyó tras el cierre", sql("select count(*) from vista_historico where resultado not in ('sin_dato', 'cancelada', 'suspendida') and (resultado_fecha is null or resultado_fecha <= fecha_conclusion);"), 0)
con_dato = {c["id"] for c in DATOS["cierres"] if c["resultado"] != "sin_dato"}
igual("resultados en Histórico", sql("select count(*) from vista_historico where resultado <> 'sin_dato';"), len(con_dato))
suma = {}
for c in sorted(DATOS["cierres"], key=lambda c: c["leida"]):
    suma[c["id"]] = c["precio_cierre"] or suma.get(c["id"], 0)
igual("suma de precios de cierre", float(sql("select sum(precio_cierre) from vista_historico;")), round(sum(suma.values()), 2))
igual("fuentes que se contradicen", sql("select count(*) from resultados where fuentes_distintas;"), 0)
importes = sum(1 for x in DATOS["lecturas"] if x["importe"])
igual("lecturas con importe", sql("select count(*) from lecturas where importe is not null;"), importes)
igual("archivos con copia en el almacenamiento", sql("select count(ruta) from archivos;"), sum(1 for a in DATOS["archivos"] if a["ruta"]))

falla("carga vacía", lambda: cargar({**DATOS, "subastas": []}), "Carga vacía")
falla("carga sin activas", lambda: cargar({**DATOS, "subastas": [{**s, "activa": False} for s in DATOS["subastas"]]}), "ninguna subasta activa")
vieja = copy.deepcopy(DATOS); vieja["subastas"][0]["ficha_leida"] = "2020-01-01T00:00:00Z"
falla("carga más antigua que lo guardado", lambda: cargar(vieja), "más antigua")
rota = copy.deepcopy(DATOS); rota["lotes"][0]["valor_subasta"] = 1; rota["bienes"][-1]["ocupacion"] = "inventada"
falla("dato no válido al final", lambda: cargar(rota), "ocupacion")
igual("tras los fallos no ha cambiado nada", foto(), antes)

# un lote que deja de salir se conserva, fuera de las vistas
sub2 = next(l["sub"] for l in lotes.values() if l["lote"] == "2"); quitar = f"{sub2}_2"
menos = {**DATOS, "lotes": [l for l in DATOS["lotes"] if l["id"] != quitar], "bienes": [b for b in DATOS["bienes"] if b["lote_id"] != quitar],
         "lecturas": [x for x in DATOS["lecturas"] if x["lote_id"] != quitar],
         "cierres": [c for c in DATOS["cierres"] if c["id"] != quitar]}
cargar(menos)
igual("lote retirado: guardado y fuera de la vista", sql(f"select count(*) || ',' || (select count(*) from vista_lotes where id = '{quitar}') from lotes where id = '{quitar}';"), "1,0")
cargar(DATOS)
igual("y vuelve si reaparece", foto(), antes)

# marcas: en vivo desde docs, también la antigua de subasta entera; descartar una sola no arrastra a las demás
sql(f"insert into auth.users values ('{UID}'), ('{OTRO}') on conflict do nothing; insert into editores values ('{UID}') on conflict do nothing;")
varios = sql("select sub from bienes group by sub having count(*) = 2 limit 1;")
b1, b2 = sql(f"select id from bienes where sub = '{varios}' order by id;").split("\n")
sql(f"""insert into docs (path, data) values ('{MARCA}{varios}', '{{"estado":"revision"}}'), ('{MARCA}{b2}', '{{"estado":"descartada"}}');""", "authenticated", UID)
igual("marcas de un inmueble y de la subasta entera", sql(f"select string_agg(estado, ',' order by bien_id) from seguimiento where sub = '{varios}';", "authenticated", OTRO), "revision,descartada")
igual("quién la puso", sql(f"select distinct autor from seguimiento where sub = '{varios}';"), UID)
igual("En revisión la enseña", sql("select count(*) from vista_en_revision;", "authenticated", OTRO) != "0", True)
sql("delete from docs;")
igual("al quitar la marca desaparece", sql("select count(*) from vista_en_revision;"), 0)

# una lectura con sesión: importe en la vista, y no se puede corregir
uno = next(iter(lotes))
sql(f"insert into lecturas values ('{uno}', now(), true, 'con_pujas', 12345.67, null);", "service_role")
igual("última puja con sesión", sql(f"select ultima_puja from vista_lotes where id = '{uno}';"), "12345.67")
falla("corregir una lectura", lambda: sql("update lecturas set importe = 1;", "service_role"), "permission denied")
sql("delete from lecturas where importe = 12345.67;")

# resultados
def cierre(**k):
    base = dict(id=uno, fuente="boe_sesion", sub=uno.rsplit("_", 1)[0], lote=uno.rsplit("_", 1)[1], leida="2030-01-02T00:00:00Z",
                fecha_conclusion="2030-01-01T00:00:00Z", resultado="con_pujas", precio_cierre=100)
    return {**DATOS, "cierres": DATOS["cierres"] + [{**base, **k}]}


uno = next(i for i, l in lotes.items() if l["sub"] in activas and fin[l["sub"]] and i not in cerrados)
ver = f"select activa || ',' || resultado || ',' || coalesce(precio_cierre::text, '-') from vista_lotes where id = '{uno}';"
falla("resultado leído antes de cerrar", lambda: cargar(cierre(leida="2029-12-31T00:00:00Z")), "check constraint")
falla("resultado con pujas sin importe", lambda: cargar(cierre(precio_cierre=None)), "check constraint")
cargar(cierre())
igual("una activa con cierre probado pasa a Histórico", sql(ver), "false,con_pujas,100")
cargar(DATOS)
igual("la carga diaria no borra un resultado", sql(ver), "false,con_pujas,100")
cargar(cierre(leida="2030-01-03T00:00:00Z", resultado="sin_dato", precio_cierre=None))
igual("una lectura sin dato no tapa el resultado", sql(ver), "false,con_pujas,100")
cargar(cierre(fuente="app_cierres", leida="2030-01-04T00:00:00Z", precio_cierre=150))
igual("con dos fuentes vale la más reciente, y se avisa", sql(f"select precio_cierre || ',' || fuentes_distintas from vista_lotes where id = '{uno}';"), "150,true")
sql(f"update subastas set fecha_conclusion = '2031-01-01' where sub = '{uno.rsplit('_', 1)[0]}';")
igual("si la subasta se reabre, vuelve a Activas", sql(ver), "true,sin_dato,-")
sql(f"delete from cierres where id = '{uno}';")
s_uno = uno.rsplit("_", 1)[0]
sit = f"select activa || ',' || situacion || ',' || resultado from vista_lotes where id = '{uno}';"
sin_fecha = dict(fuente="portal", fecha_conclusion=None, precio_cierre=None, leida=min(fin[s_uno], "2026-12-22T00:00:00Z"))
falla("solo canceladas y suspendidas van sin fecha de conclusión", lambda: cargar(cierre(**sin_fecha, resultado="desierta")), "check constraint")
parada = cierre(**sin_fecha, resultado="suspendida")
parada["subastas"] = [{**s, "activa": False} if s["sub"] == s_uno else s for s in DATOS["subastas"]]
cargar(parada)
igual("suspendida antes de su fecha", sql(sit), "false,Suspendida,suspendida")
cargar(DATOS)
igual("si se reanuda, vuelve a Activas", sql(sit).split(",")[::len(sql(sit).split(",")) - 1], ["true", "sin_dato"])
parada["cierres"][-1]["resultado"] = "cancelada"
cargar(parada)
igual("cancelada", sql(sit), "false,Cancelada,cancelada")
sql(f"delete from cierres where id = '{uno}';")
cargar(DATOS)
mapas = [a for a in DATOS["archivos"] if a["tipo"] in ("mapa", "satelite")]
if mapas:
    cargar({**DATOS, "archivos": [a for a in DATOS["archivos"] if a is not mapas[0]]})
    igual("mapa borrado: su ficha también", sql("select count(*) from archivos where tipo in ('mapa', 'satelite');"), len(mapas) - 1)
    cargar(DATOS)
sin_id = foto_sin_id()
igual("todo queda como estaba", sin_id, antes_sin_id)

# permisos
igual("con sesión se lee", sql("select count(*) from vista_lotes;", "authenticated", OTRO), len(lotes))
falla("sin sesión no se lee", lambda: sql("select count(*) from vista_activas;", "anon"), "permission denied")
falla("un editor no cambia datos oficiales", lambda: sql("update lotes set valor_subasta = 1;", "authenticated", UID), "permission denied")
falla("un editor no cambia un resultado", lambda: sql("update cierres set precio_cierre = 1;", "authenticated", UID), "permission denied")
falla("un editor no lanza la carga", lambda: cargar(DATOS, "authenticated"), "permission denied")
print("Todo correcto")
