// Función de Supabase «lanzar-descarga»: el botón «Descargar con mi sesión del BOE» de la web.
//
// Lanza en GitHub el flujo «SeMá BOE» (repositorio sema-subastas-boe), que se ejecuta en el PC del titular con su sesión
// del BOE, con las subastas que están «En revisión» en la web. Al terminar, el propio flujo sube el resultado a la web
// (tools/subir_boe.py). También dice cómo va la última ejecución.
//
// Seguridad:
//  * Solo la usan usuarios que han entrado en la web y están en la tabla «editores» (se comprueba aquí, con su sesión).
//  * El token de GitHub está solo aquí, como secreto GITHUB_TOKEN_SEMA (token «fine-grained» limitado al repositorio
//    sema-subastas-boe con permiso Actions: lectura y escritura). Nunca llega a la página.
//  * Se despliega con verify_jwt desactivado (las claves nuevas sb_… no son JWT): la sesión se comprueba en el código.
//
// Peticiones (POST, JSON): {"accion": "lanzar"} o {"accion": "estado"}.

const REPO = "enriquesem22/sema-subastas-boe";
const FLUJO = "sema-boe.yml";
const ORIGENES = ["https://enriquesem22.github.io", "http://localhost:8765", "http://localhost:8767"];
const SUB_OK = /^SUB-[A-Z0-9]{2,8}-[0-9]{4}-[A-Z0-9]+$/;
const MARCAS = "data/users/titular/sema/marcas/";

const URL_SB = Deno.env.get("SUPABASE_URL") ?? "";
function claveSecreta(): string {
  try {
    const d = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    if (d && typeof d.default === "string" && d.default) return d.default;
  } catch (_) { /* sin claves nuevas */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}
const CLAVE = claveSecreta();

function cabecerasCors(origen: string | null): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origen && ORIGENES.includes(origen) ? origen : ORIGENES[0],
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
function respuesta(cuerpo: unknown, estado: number, origen: string | null) {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { ...cabecerasCors(origen), "Content-Type": "application/json; charset=utf-8" },
  });
}

async function supabase(ruta: string, token?: string) {
  const r = await fetch(URL_SB + ruta, { headers: { apikey: CLAVE, Authorization: "Bearer " + (token ?? CLAVE) } });
  if (!r.ok) throw new Error(`Supabase ${r.status}`);
  return r.json();
}

async function github(ruta: string, init: RequestInit = {}) {
  const token = Deno.env.get("GITHUB_TOKEN_SEMA") ?? "";
  if (!token) throw new Error("falta el secreto GITHUB_TOKEN_SEMA en Supabase");
  return fetch("https://api.github.com/repos/" + REPO + ruta, {
    ...init,
    headers: {
      Authorization: "Bearer " + token,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "sema-web",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
  });
}

/** Códigos SUB con algún inmueble «En revisión» en la web (las mismas reglas que SP.subDeMarca del panel). */
async function enRevision(): Promise<string[]> {
  const q = "/rest/v1/docs?select=path,data&path=like." + encodeURIComponent(MARCAS + "*") + "&limit=5000";
  const filas: { path: string; data: Record<string, unknown> }[] = await supabase(q);
  const subs = new Set<string>();
  for (const f of filas) {
    if (!f.data || f.data.estado !== "revision") continue;
    const id = f.path.slice(MARCAS.length);
    const sub = typeof f.data.sub === "string" && f.data.sub ? f.data.sub : id.split("_")[0];
    if (SUB_OK.test(sub)) subs.add(sub);
  }
  return [...subs].sort();
}

async function ultimas() {
  const r = await github(`/actions/workflows/${FLUJO}/runs?per_page=5`);
  if (!r.ok) throw new Error(`GitHub ${r.status} al leer las ejecuciones`);
  const d = await r.json();
  return (d.workflow_runs ?? []).map((x: Record<string, unknown>) => ({
    id: x.id, estado: x.status, resultado: x.conclusion, evento: x.event,
    creada: x.created_at, empezada: x.run_started_at, actualizada: x.updated_at,
  }));
}

Deno.serve(async (req) => {
  const origen = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cabecerasCors(origen) });
  if (req.method !== "POST") return respuesta({ error: "método no admitido" }, 405, origen);
  try {
    // Quién llama: su sesión de la web, y si es editor
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!jwt || jwt === CLAVE) return respuesta({ error: "hay que entrar en la web" }, 401, origen);
    let usuario: { id?: string };
    try { usuario = await supabase("/auth/v1/user", jwt); } catch (_) { return respuesta({ error: "la sesión no es válida" }, 401, origen); }
    if (!usuario.id) return respuesta({ error: "la sesión no es válida" }, 401, origen);
    // Un JWT OAuth del conector de consulta nunca debe lanzar acciones privilegiadas.
    // Este JWT ya ha sido comprobado por Auth; aun así, ante datos inválidos se deniega.
    try {
      const claims = JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      if (claims.client_id != null) return respuesta({ error: "usa la web de SeMá para ejecutar esta acción" }, 403, origen);
    } catch (_) { return respuesta({ error: "la sesión no es válida" }, 401, origen); }

    const ed = await supabase("/rest/v1/editores?select=user_id&user_id=eq." + encodeURIComponent(usuario.id));
    if (!Array.isArray(ed) || !ed.length) return respuesta({ error: "solo los editores pueden lanzar la descarga" }, 403, origen);

    const cuerpo = await req.json().catch(() => ({}));
    if (cuerpo.accion === "estado") return respuesta({ ejecuciones: await ultimas() }, 200, origen);
    if (cuerpo.accion !== "lanzar") return respuesta({ error: "acción no válida" }, 400, origen);

    const enCurso = (await ultimas()).find((x: { estado: string }) => x.estado !== "completed");
    if (enCurso) return respuesta({ ya_en_marcha: true, ejecucion: enCurso }, 200, origen);
    const subs = await enRevision();
    if (!subs.length) return respuesta({ sin_revision: true }, 200, origen);
    const pedida = new Date().toISOString();
    const r = await github(`/actions/workflows/${FLUJO}/dispatches`, {
      method: "POST",
      body: JSON.stringify({ ref: "main", inputs: { modo: "descargar", subastas: subs.join(" ") } }),
    });
    if (!r.ok) return respuesta({ error: `GitHub no ha lanzado la descarga (${r.status})` }, 502, origen);
    return respuesta({ lanzada: true, pedida, subastas: subs.length }, 200, origen);
  } catch (e) {
    return respuesta({ error: String((e as Error)?.message ?? e).slice(0, 200) }, 500, origen);
  }
});

