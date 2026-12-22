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
               "select x::text from public.lecturas x union all select a::text from public.archivos a) z;")


t = time.time()
r = json.loads(cargar(DATOS))
print(f"carga completa en {time.time() - t:.1f} s:", r)
antes = foto()
igual("repetir la carga no añade lecturas", json.loads(cargar(DATOS))["lecturas_nuevas"], 0)
igual("repetir la carga no cambia nada", foto(), antes)

lotes = {l["id"]: l for l in DATOS["lotes"]}
activas = {s["sub"] for s in DATOS["subastas"] if s["activa"]}
n = sum(l["sub"] in activas for l in lotes.values())
igual("lotes en Activas", sql("select count(*) from vista_activas;"), n)
igual("lotes en Histórico", sql("select count(*) from vista_historico;"), len(lotes) - n)
igual("suma de valores", sql("select sum(valor_subasta) from vista_lotes;"), sql("select sum(valor_subasta) from lotes;"))
igual("Histórico sin resultados supuestos", sql("select count(*) from vista_historico where resultado <> 'sin_dato';"), 0)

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
         "lecturas": [x for x in DATOS["lecturas"] if x["lote_id"] != quitar]}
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
falla("resultado sin fuente", lambda: sql(f"update lotes set resultado = 'desierta' where id = '{uno}';"), "check constraint")
sql(f"update lotes set resultado = 'adjudicada', precio_cierre = 100, resultado_fuente = 'prueba', resultado_fecha = now() where id = '{uno}';", "service_role")
cargar(DATOS)
igual("la carga diaria no borra un resultado", sql(f"select resultado from lotes where id = '{uno}';"), "adjudicada")
sql(f"update lotes set resultado = 'sin_dato', precio_cierre = null, resultado_fuente = null, resultado_fecha = null where id = '{uno}'; delete from lecturas where con_sesion;")
igual("todo queda como estaba", foto(), antes)

# permisos
igual("con sesión se lee", sql("select count(*) from vista_lotes;", "authenticated", OTRO), len(lotes))
falla("sin sesión no se lee", lambda: sql("select count(*) from vista_activas;", "anon"), "permission denied")
falla("un editor no cambia datos oficiales", lambda: sql("update lotes set valor_subasta = 1;", "authenticated", UID), "permission denied")
falla("un editor no lanza la carga", lambda: cargar(DATOS, "authenticated"), "permission denied")
print("Todo correcto")
