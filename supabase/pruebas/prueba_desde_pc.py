"""Prueba sin red de tools/desde_pc.py: un Supabase de mentira en este equipo y programas del PC de mentira.

Uso: python supabase/pruebas/prueba_desde_pc.py
"""
import base64
import gzip
import json
import os
import subprocess
import sys
import tempfile
import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
CLAVE = "sb_secret_prueba"
TABLA = "sema-panel-sp_cierres.b64.txt"
MARCAS, BOE = "data/users/titular/sema/marcas/", "data/users/titular/sema/boe/"


def tabla(generado, subs, columnas=("sub", "lote", "resultado")):
    t = dict(generado=generado, columns=[{"name": c} for c in columnas], rows=[[s, "", "desierta"][:len(columnas)] for s in subs])
    return base64.b64encode(gzip.compress(json.dumps(t).encode(), mtime=0))


class Supabase(ThreadingHTTPServer):
    """Lo que usan desde_pc.py y subir_boe.py de Supabase: almacenamiento «panel» y tabla docs."""

    def __init__(self, archivos, docs, puerto=0):
        super().__init__(("127.0.0.1", puerto), Peticion)
        self.archivos, self.docs, self.escrituras, self.cache = archivos, docs, [], {}
        threading.Thread(target=self.serve_forever, daemon=True).start()


class Peticion(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def contestar(self, st, cuerpo):
        cuerpo = cuerpo if isinstance(cuerpo, bytes) else json.dumps(cuerpo).encode()
        self.send_response(st)
        self.send_header("Content-Length", str(len(cuerpo)))
        self.end_headers()
        self.wfile.write(cuerpo)

    def do_GET(self):
        s, u = self.server, urllib.parse.urlsplit(self.path)
        ruta = urllib.parse.unquote(u.path)
        if self.headers.get("apikey") != CLAVE:
            return self.contestar(400, {"statusCode": "404", "message": "Object not found"})
        if ruta == "/rest/v1/docs":
            pref = urllib.parse.parse_qs(u.query)["path"][0].removeprefix("like.").rstrip("*")
            return self.contestar(200, [{"path": p, "data": d} for p, d in s.docs.items() if p.startswith(pref)])
        nombre = ruta.removeprefix("/storage/v1/object/panel/")
        return self.contestar(200, s.archivos[nombre]) if nombre in s.archivos else self.contestar(400, {"statusCode": "404"})

    def do_POST(self):
        s, ruta = self.server, urllib.parse.unquote(self.path)
        cuerpo = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        if self.headers.get("apikey") != CLAVE:
            return self.contestar(401, {})
        if ruta.startswith("/storage/v1/object/list/"):
            pref = json.loads(cuerpo)["prefix"]
            return self.contestar(200, [{"id": n, "name": n[len(pref):], "metadata": {"size": len(b)}}
                                        for n, b in s.archivos.items() if n.startswith(pref)])
        s.escrituras.append(ruta)
        if ruta == "/rest/v1/docs":
            s.docs.update({f["path"]: f["data"] for f in json.loads(cuerpo)})
        else:
            nombre = ruta.removeprefix("/storage/v1/object/panel/")
            s.archivos[nombre], s.cache[nombre] = cuerpo, self.headers.get("cache-control")
        return self.contestar(201, {})


def main():
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        proyecto, local = tmp / "BOE HISTORICO", tmp / "Local"
        (proyecto / "historico_boe").mkdir(parents=True)
        (proyecto / "datos" / "panel").mkdir(parents=True)
        # La app de mentira deja la tabla que le dice la prueba y termina con el código que le dice la prueba
        (proyecto / "historico_boe" / "actualizar_historico.py").write_text(
            "import os, shutil, sys\nassert 'historico_boe' in os.listdir('.')\n"
            f"if os.path.exists('nueva.txt'): shutil.copy('nueva.txt', 'datos/panel/{TABLA}')\n"
            "sys.exit(int(os.environ['SALIDA_APP']))\n", encoding="utf-8")
        # Descargador de mentira: apunta con qué se le llama y deja un registro y un PDF donde los deja el de verdad
        github = tmp / "sema_github.py"
        github.write_text(
            "import json, os, sys\nfrom pathlib import Path\nassert 'SUPABASE_SERVICE_KEY' not in os.environ\n"
            "base = Path(os.environ['LOCALAPPDATA']) / 'DescargarSubastaBOE'; modo = os.environ['SEMA_MODO']\n"
            "base.mkdir(parents=True, exist_ok=True)\n"
            "with open(base / 'llamadas.txt', 'a') as f: f.write(modo + '|' + os.environ['SEMA_SUBASTAS'] + '\\n')\n"
            "if modo == 'guardar-lista': sys.exit(int(os.environ.get('SALIDA_LISTA', 0)))\n"
            "p = base / 'diario/20261224_100000/panel'; p.mkdir(parents=True, exist_ok=True)\n"
            "a = base / 'Subastas_BOE/SUB-JA-2026-1/20261224'; a.mkdir(parents=True, exist_ok=True)\n"
            "(a / 'nota.pdf').write_bytes(b'%PDF-1')\n"
            "arch = [{'archivo': 'nota.pdf', 'nombre': 'nota.pdf', 'tipo_mime': 'application/pdf', 'bytes': 6}]\n"
            "(p / 'SUB-JA-2026-1.json').write_text(json.dumps({'sub': 'SUB-JA-2026-1', 'guardado': '2026-12-24', "
            "'archivos_json': json.dumps(arch)}))\n"
            "sys.exit(int(os.environ.get('SALIDA_DESCARGA', 0)))\n", encoding="utf-8")

        def web(marcas=()):
            return Supabase({"indice.json": json.dumps({"archivos": [{"nombre": TABLA}, {"nombre": "sema-mapa-x"}]}).encode(),
                             TABLA: tabla("2026-12-16T10:00:00+00:00", ["A", "B"]), "sema-mapa-x": b"mapa"},
                            {MARCAS + k: v for k, v in marcas})

        def correr(s, orden, ruta, **env):
            e = dict(os.environ, SUPABASE_URL=f"http://127.0.0.1:{s.server_port}", SUPABASE_SERVICE_KEY=CLAVE, SALIDA_APP="0",
                     LOCALAPPDATA=str(local), PYTHONIOENCODING="utf-8", NO_PROXY="127.0.0.1") | env
            r = subprocess.run([sys.executable, "-B", str(RAIZ / "tools" / "desde_pc.py"), orden, str(ruta)], env=e,
                               capture_output=True, text=True, encoding="utf-8")
            return r.returncode, r.stdout + r.stderr

        def historico(nueva, **env):
            (proyecto / "nueva.txt").write_bytes(nueva)
            s = web()
            antes = dict(s.archivos)
            st, txt = correr(s, "historico", proyecto, **env)
            return st, txt, s, {n for n in s.archivos if s.archivos[n] != antes.get(n)}

        buena = tabla("2026-12-24T10:00:00+00:00", ["A", "B", "C"])
        st, txt, s, cambia = historico(buena)
        assert st == 0 and "3 lotes (antes, 2)" in txt, txt
        assert cambia == {TABLA} and s.archivos[TABLA] == buena and s.cache[TABLA] == "no-cache"   # ni índice ni mapas

        # Todo esto deja la web como estaba
        for nueva, env, dice in (
            (tabla("2026-12-16T10:00:00+00:00", ["A", "B"]), {}, "no hay nada nuevo"),
            (tabla("2026-12-10T10:00:00+00:00", ["A", "B", "C"]), {}, "no hay nada nuevo"),
            (tabla("2026-12-24T10:00:00+00:00", ["A", "C"]), {}, "le faltan 1 subastas"),
            (tabla("2026-12-24T10:00:00+00:00", ["A", "B"], ("sub", "lote")), {}, "1 columnas"),
            (b"a medias", {}, "no se puede leer"),
            (buena, {"SALIDA_APP": "1"}, "no ha terminado bien"),
            (buena, {"SUPABASE_SERVICE_KEY": "sb_secret_vieja"}, "no se ha subido nada"),
        ):
            st, txt, s, cambia = historico(nueva, **env)
            assert dice in txt and not cambia and not s.escrituras and (st == 0) == ("nada nuevo" in dice), (dice, st, txt)

        marcas = [("SUB-JA-2026-1_0_1", {"estado": "revision", "sub": "SUB-JA-2026-1"}), ("SUB-AT-2026-2", {"estado": "revision"}),
                  ("SUB-JA-2026-1_0_2", {"estado": "revision"}), ("SUB-JA-2026-3_0_1", {"estado": "descartada"}),
                  ("raro; cosa", {"estado": "revision"})]
        llamadas = local / "DescargarSubastaBOE" / "llamadas.txt"
        s = web(marcas)
        st, txt = correr(s, "descargas", github)
        assert st == 0 and "Descargas subidas a la web" in txt, txt
        assert llamadas.read_text().splitlines() == ["guardar-lista|SUB-AT-2026-2 SUB-JA-2026-1", "descargar|"]
        assert s.archivos["boe/SUB-JA-2026-1/nota.pdf"] == b"%PDF-1" and BOE + "SUB-JA-2026-1" in s.docs

        s = web(marcas)                       # descarga con avisos: se sube lo que hay y se avisa
        st, txt = correr(s, "descargas", github, SALIDA_DESCARGA="1")
        assert st and "Terminado con avisos" in txt and BOE + "SUB-JA-2026-1" in s.docs, txt
        s = web(marcas)                       # sin acceso a Drive: ni descarga ni sube
        st, txt = correr(s, "descargas", github, SALIDA_LISTA="1")
        assert st and not s.escrituras and llamadas.read_text().splitlines()[-1].startswith("guardar-lista"), txt
        st, txt = correr(web(), "descargas", github)
        assert st == 0 and "nada que descargar" in txt, txt
    print("Subida desde el PC: correcto")


if __name__ == "__main__":
    main()
