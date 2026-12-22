-- Subastas en tablas: subastas → lotes → bienes, más lecturas (historial de pujas), cierres (resultados) y archivos, y tres
-- vistas con una fila por lote: vista_activas, vista_historico y vista_en_revision.
--
-- No cambia nada de lo que usa hoy la web: solo añade. Las marcas siguen en «docs» (seguimiento las lee de allí, sin
-- copiarlas) y la proforma, los comentarios y los archivos del equipo, en las tablas de «Mis subastas».
--
-- Reglas:
--  * Lo que no se sabe va vacío (null), nunca 0 ni «sin pujas». El texto original de la ficha se conserva en *_texto y en
--    subastas.ficha.
--  * lecturas solo crece: ni la carga la corrige.
--  * Un resultado solo sale de «cierres»: una lectura hecha después de cerrar, con su fuente y su fecha. Una lectura
--    anterior al cierre nunca se da por resultado. «con_pujas» es la puja más alta, no una adjudicación confirmada.
--  * Los datos oficiales solo los escribe la clave secreta, con cargar_subastas (todo o nada). La web solo los lee.
--  * Nada se borra: un lote o un bien que ya no sale en la ficha queda con vigente = false. (Excepción: la ficha de un mapa
--    que se ha borrado del almacenamiento.)

create table public.subastas (
  sub text primary key check (sub ~ '^SUB-[A-Z0-9]{2,8}-[0-9]{4}-[A-Z0-9]+$'),
  activa boolean not null,
  estado_portal text,
  grupo text,
  tipo_subasta text,
  autoridad text,
  provincias_busqueda text[] not null default '{}',
  fecha_inicio timestamptz,
  fecha_conclusion timestamptz,
  anuncio_boe text,
  acceso_restringido boolean not null default false,
  url_ficha text,
  vista_ultima timestamptz,        -- última búsqueda del Portal en la que salió
  falta_desde timestamptz,         -- primera búsqueda posterior en la que ya no salió
  ficha_leida timestamptz not null,
  ficha jsonb not null default '[]'::jsonb   -- todos los campos de la ficha: [pestaña, lote, bien, sección, etiqueta, valor]
);
create index subastas_activa on public.subastas (activa, fecha_conclusion);

create table public.lotes (
  id text primary key,             -- SUB_lote, igual que mis_subastas.id («0» si la subasta no tiene lotes)
  sub text not null references public.subastas (sub),
  lote text not null,
  valor_subasta numeric, valor_subasta_texto text,
  tasacion numeric check (tasacion > 0), tasacion_texto text,
  deposito numeric, deposito_texto text,
  puja_minima numeric, puja_minima_texto text,
  tramos numeric, tramos_texto text,
  cantidad_reclamada numeric, cantidad_reclamada_texto text,
  vigente boolean not null default true,
  unique (sub, lote),
  check (id = sub || '_' || lote)
);

create table public.bienes (
  id text primary key,             -- SUB_lote_bien: la misma clave que usan las marcas
  lote_id text not null references public.lotes (id),
  sub text not null references public.subastas (sub),
  bien integer not null,
  clase text, subtipo text, descripcion text,
  direccion text, codigo_postal text, localidad text, municipio text, municipio_ine text, provincia text,
  ref_catastral text check (ref_catastral ~ '^[0-9A-Z]{20}$'),   -- limpia; vacía si la ficha no trae una completa
  ref_parcela text check (ref_parcela ~ '^[0-9A-Z]{14}$'),
  ref_catastral_texto text,
  idufir text,
  ocupacion text not null default 'no_consta' check (ocupacion in
    ('no_consta', 'sin_ocupantes', 'ocupantes_con_derecho', 'ocupantes_sin_derecho', 'ocupante_desconocido')),
  ocupacion_texto text,
  vivienda_habitual boolean, visitable boolean,
  cargas numeric check (cargas > 0), cargas_texto text,
  inscripcion_registral text,
  lat double precision, lon double precision, ubicacion_precision text,
  direccion_oficial text, direccion_comprobacion text,
  url_mapa text, url_catastro text,
  vigente boolean not null default true
);
create index bienes_lote on public.bienes (lote_id);
create index bienes_sub on public.bienes (sub);
create index bienes_catastral on public.bienes (ref_catastral) where ref_catastral is not null;
create index bienes_parcela on public.bienes (ref_parcela) where ref_parcela is not null;

create table public.lecturas (
  lote_id text not null references public.lotes (id),
  leida timestamptz not null,
  con_sesion boolean not null default false,
  pujas text not null check (pujas in ('con_pujas', 'sin_pujas', 'secreta', 'no_abierta', 'no_consta')),
  importe numeric check (importe > 0),
  texto text,
  primary key (lote_id, leida, con_sesion),
  check (importe is null or pujas = 'con_pujas')
);

-- Resultado de cada lote, uno por fuente. Sin referencia a «lotes»: la app de cierres conoce muchas subastas anteriores al
-- panel, y de esas solo se tiene este resumen.
create table public.cierres (
  id text not null,                -- SUB_lote
  fuente text not null check (fuente in ('app_cierres', 'boe_sesion')),
  sub text not null,
  lote text not null,
  leida timestamptz not null,
  fecha_conclusion timestamptz not null,   -- la real, con las prórrogas por pujas de última hora
  resultado text not null check (resultado in ('sin_dato', 'con_pujas', 'adjudicada', 'desierta')),
  precio_cierre numeric check (precio_cierre > 0),
  estado_portal text, grupo text, provincia text, municipio text, municipio_ine text, tipos text, n_bienes integer,
  valor_subasta numeric, tasacion numeric check (tasacion > 0),
  lat double precision, lon double precision, ubicacion_precision text,
  url_ficha text,
  primary key (id, fuente),
  check (id = sub || '_' || lote),
  check (leida > fecha_conclusion),
  check ((precio_cierre is not null) = (resultado in ('con_pujas', 'adjudicada')))
);
create index cierres_sub on public.cierres (sub);

-- Solo la ficha de cada archivo: el archivo está en «ruta» (almacenamiento «panel») o, si no se ha copiado, en «url» (Portal)
create table public.archivos (
  id bigint generated always as identity primary key,
  sub text not null references public.subastas (sub),
  lote text,
  bien integer,
  tipo text not null check (tipo in ('documento', 'anuncio', 'foto', 'mapa', 'satelite')),
  nombre text not null,
  url text,
  ruta text,
  clave text not null generated always as (coalesce(url, ruta)) stored,
  sha256 text,
  tipo_mime text,
  bytes bigint,
  leido timestamptz,
  unique (sub, clave)
);

create table public.cargas (
  id bigint generated always as identity primary key,
  hecha timestamptz not null default now(),
  resumen jsonb not null
);

-- Quién puso cada marca (hasta ahora solo se guardaba cuándo). Lo pone la base de datos, no la página.
alter table public.docs add column autor uuid;
create function public.docs_autor() returns trigger language plpgsql set search_path = '' as $$
begin
  -- una subida con la clave secreta (sin usuario) no borra quién la puso
  new.autor := coalesce(auth.uid(), case when tg_op = 'UPDATE' then old.autor end);
  return new;
end $$;
create trigger docs_autor before insert or update on public.docs for each row execute function public.docs_autor();

-- ------------------------------------------------------------------ carga diaria (todo o nada)

create function public.cargar_subastas(datos jsonb) returns jsonb language plpgsql set search_path = '' as $$
declare
  r jsonb;
  n_lecturas integer;
begin
  if coalesce(jsonb_array_length(datos -> 'subastas'), 0) = 0 or coalesce(jsonb_array_length(datos -> 'lotes'), 0) = 0 then
    raise exception 'Carga vacía: no se cambia nada';
  end if;
  if not exists (select 1 from jsonb_array_elements(datos -> 'subastas') s where (s ->> 'activa')::boolean) then
    raise exception 'La carga no trae ninguna subasta activa: no se cambia nada';
  end if;
  perform pg_advisory_xact_lock(hashtext('cargar_subastas'));
  if exists (select 1 from jsonb_populate_recordset(null::public.subastas, datos -> 'subastas') n
             join public.subastas v using (sub) where n.ficha_leida < v.ficha_leida or n.vista_ultima < v.vista_ultima) then
    raise exception 'La carga es más antigua que lo guardado: no se cambia nada';
  end if;

  insert into public.subastas as t
    select * from jsonb_populate_recordset(null::public.subastas, datos -> 'subastas')
  on conflict (sub) do update set
    activa = excluded.activa, estado_portal = excluded.estado_portal, grupo = excluded.grupo,
    tipo_subasta = excluded.tipo_subasta, autoridad = excluded.autoridad, provincias_busqueda = excluded.provincias_busqueda,
    fecha_inicio = excluded.fecha_inicio, fecha_conclusion = excluded.fecha_conclusion, anuncio_boe = excluded.anuncio_boe,
    acceso_restringido = excluded.acceso_restringido, url_ficha = excluded.url_ficha, vista_ultima = excluded.vista_ultima,
    falta_desde = excluded.falta_desde, ficha_leida = excluded.ficha_leida, ficha = excluded.ficha;

  update public.lotes set vigente = false
    where vigente and sub in (select s ->> 'sub' from jsonb_array_elements(datos -> 'subastas') s)
      and id not in (select l ->> 'id' from jsonb_array_elements(datos -> 'lotes') l);
  insert into public.lotes (id, sub, lote, valor_subasta, valor_subasta_texto, tasacion, tasacion_texto, deposito, deposito_texto,
      puja_minima, puja_minima_texto, tramos, tramos_texto, cantidad_reclamada, cantidad_reclamada_texto)
    select id, sub, lote, valor_subasta, valor_subasta_texto, tasacion, tasacion_texto, deposito, deposito_texto,
      puja_minima, puja_minima_texto, tramos, tramos_texto, cantidad_reclamada, cantidad_reclamada_texto
    from jsonb_populate_recordset(null::public.lotes, datos -> 'lotes')
  on conflict (id) do update set
    valor_subasta = excluded.valor_subasta, valor_subasta_texto = excluded.valor_subasta_texto,
    tasacion = excluded.tasacion, tasacion_texto = excluded.tasacion_texto,
    deposito = excluded.deposito, deposito_texto = excluded.deposito_texto,
    puja_minima = excluded.puja_minima, puja_minima_texto = excluded.puja_minima_texto,
    tramos = excluded.tramos, tramos_texto = excluded.tramos_texto,
    cantidad_reclamada = excluded.cantidad_reclamada, cantidad_reclamada_texto = excluded.cantidad_reclamada_texto,
    vigente = true;

  update public.bienes set vigente = false
    where vigente and sub in (select s ->> 'sub' from jsonb_array_elements(datos -> 'subastas') s)
      and id not in (select b ->> 'id' from jsonb_array_elements(datos -> 'bienes') b);
  insert into public.bienes
    select * from jsonb_populate_recordset(null::public.bienes, datos -> 'bienes')
  on conflict (id) do update set
    clase = excluded.clase, subtipo = excluded.subtipo, descripcion = excluded.descripcion, direccion = excluded.direccion,
    codigo_postal = excluded.codigo_postal, localidad = excluded.localidad, municipio = excluded.municipio,
    municipio_ine = excluded.municipio_ine, provincia = excluded.provincia, ref_catastral = excluded.ref_catastral,
    ref_parcela = excluded.ref_parcela, ref_catastral_texto = excluded.ref_catastral_texto, idufir = excluded.idufir,
    ocupacion = excluded.ocupacion, ocupacion_texto = excluded.ocupacion_texto, vivienda_habitual = excluded.vivienda_habitual,
    visitable = excluded.visitable, cargas = excluded.cargas, cargas_texto = excluded.cargas_texto,
    inscripcion_registral = excluded.inscripcion_registral, lat = excluded.lat, lon = excluded.lon,
    ubicacion_precision = excluded.ubicacion_precision, direccion_oficial = excluded.direccion_oficial,
    direccion_comprobacion = excluded.direccion_comprobacion, url_mapa = excluded.url_mapa, url_catastro = excluded.url_catastro,
    vigente = true;

  insert into public.lecturas
    select * from jsonb_populate_recordset(null::public.lecturas, datos -> 'lecturas')
  on conflict do nothing;
  get diagnostics n_lecturas = row_count;

  -- Se queda la lectura más reciente de cada fuente; una sin dato no tapa un resultado
  insert into public.cierres as t
    select * from jsonb_populate_recordset(null::public.cierres, coalesce(datos -> 'cierres', '[]'::jsonb))
  on conflict (id, fuente) do update set
    leida = excluded.leida, fecha_conclusion = excluded.fecha_conclusion, resultado = excluded.resultado,
    precio_cierre = excluded.precio_cierre, estado_portal = excluded.estado_portal, grupo = excluded.grupo,
    provincia = excluded.provincia, municipio = excluded.municipio, municipio_ine = excluded.municipio_ine,
    tipos = excluded.tipos, n_bienes = excluded.n_bienes, valor_subasta = excluded.valor_subasta, tasacion = excluded.tasacion,
    lat = excluded.lat, lon = excluded.lon, ubicacion_precision = excluded.ubicacion_precision, url_ficha = excluded.url_ficha
  where excluded.leida >= t.leida and (excluded.resultado <> 'sin_dato' or t.resultado = 'sin_dato');

  insert into public.archivos (sub, lote, bien, tipo, nombre, url, ruta, sha256, tipo_mime, bytes, leido)
    select sub, lote, bien, tipo, nombre, url, ruta, sha256, tipo_mime, bytes, leido
    from jsonb_populate_recordset(null::public.archivos, datos -> 'archivos')
  on conflict (sub, clave) do update set
    lote = excluded.lote, bien = excluded.bien, tipo = excluded.tipo, nombre = excluded.nombre,
    ruta = coalesce(excluded.ruta, archivos.ruta), sha256 = coalesce(excluded.sha256, archivos.sha256),
    tipo_mime = coalesce(excluded.tipo_mime, archivos.tipo_mime), bytes = coalesce(excluded.bytes, archivos.bytes),
    leido = excluded.leido;
  -- Los mapas de las subastas que dejan de estar activas se borran del almacenamiento: también su ficha
  if exists (select 1 from jsonb_array_elements(datos -> 'archivos') a where a ->> 'tipo' in ('mapa', 'satelite')) then
    delete from public.archivos where tipo in ('mapa', 'satelite')
      and ruta not in (select a ->> 'ruta' from jsonb_array_elements(datos -> 'archivos') a where a ->> 'ruta' is not null);
  end if;

  r := jsonb_build_object('subastas', jsonb_array_length(datos -> 'subastas'), 'lotes', jsonb_array_length(datos -> 'lotes'),
    'bienes', jsonb_array_length(datos -> 'bienes'), 'archivos', jsonb_array_length(datos -> 'archivos'),
    'lecturas_nuevas', n_lecturas,
    'cierres', jsonb_array_length(coalesce(datos -> 'cierres', '[]'::jsonb)));
  insert into public.cargas (resumen) values (r);
  return r;
end $$;

-- ------------------------------------------------------------------ vistas

-- Marca de cada bien. Una marca antigua puesta a la subasta entera cuenta para sus bienes sin marca propia.
create view public.seguimiento with (security_invoker = true) as
  with m as (
    select substr(path, length('data/users/titular/sema/marcas/') + 1) as clave, data ->> 'estado' as estado, updated_at, autor
    from public.docs where path like 'data/users/titular/sema/marcas/%' and data ->> 'estado' in ('revision', 'descartada')
  )
  select b.id as bien_id, b.lote_id, b.sub, coalesce(p.estado, g.estado) as estado,
    case when p.clave is not null then p.updated_at else g.updated_at end as marcada,
    case when p.clave is not null then p.autor else g.autor end as autor
  from public.bienes b
  left join m p on p.clave = b.id
  left join m g on g.clave = b.sub
  where b.vigente and (p.clave is not null or g.clave is not null);

-- El resultado que vale de cada lote: el que tiene dato y, si hay varios, el leído más tarde.
create view public.resultados with (security_invoker = true) as
  select distinct on (id) *,
    (select count(distinct (x.resultado, x.precio_cierre)) > 1 from public.cierres x
     where x.id = c.id and x.resultado <> 'sin_dato') as fuentes_distintas
  from public.cierres c
  order by id, (resultado = 'sin_dato'), leida desc;

-- Una fila por lote con todo resumido. La usan las tres vistas.
create view public.vista_lotes with (security_invoker = true) as
  select l.id, l.sub, l.lote, s.activa and c.id is null as activa,
    case when c.id is not null then 'Terminada'
         when s.activa and s.fecha_conclusion < now() then 'Fecha de cierre pasada, por confirmar'
         when s.activa then coalesce(s.estado_portal, 'Activa')
         when s.falta_desde < s.fecha_conclusion then 'Dejó de salir antes de su fecha de cierre'
         else 'Terminada' end as situacion,
    s.grupo, s.tipo_subasta, s.autoridad, s.fecha_inicio, coalesce(c.fecha_conclusion, s.fecha_conclusion) as fecha_conclusion,
    l.valor_subasta, l.tasacion, l.deposito, l.puja_minima, l.cantidad_reclamada,
    b.n_bienes, b.tipos, b.direccion, b.municipio, b.provincia, b.ref_catastral, b.ocupacion, b.cargas, b.cargas_texto,
    b.lat, b.lon, b.direccion_dudosa,
    u.pujas, u.leida as pujas_leidas, i.importe as ultima_puja, i.leida as ultima_puja_leida,
    (select count(*) from public.lecturas x where x.lote_id = l.id) as n_lecturas,
    (select count(*) from public.archivos a where a.sub = l.sub and a.tipo not in ('mapa', 'satelite') and (a.lote is null or a.lote = l.lote)) as n_archivos,
    coalesce(g.n_revision, 0) as n_revision, coalesce(g.n_descartados, 0) as n_descartados,
    m.estado as mi_subasta,
    coalesce(c.resultado, 'sin_dato') as resultado, c.precio_cierre, c.fuente as resultado_fuente, c.leida as resultado_fecha,
    coalesce(c.fuentes_distintas, false) as fuentes_distintas,
    round(100 * c.precio_cierre / nullif(l.valor_subasta, 0), 1) as cierre_pct_valor,
    round(100 * c.precio_cierre / l.tasacion, 1) as cierre_pct_tasacion,
    s.url_ficha
  from public.lotes l
  join public.subastas s using (sub)
  -- solo si se leyó después de la fecha que tiene ahora: si la subasta se reabre, el resultado viejo no cuenta
  left join public.resultados c on c.id = l.id and c.leida > s.fecha_conclusion
  left join lateral (
    select count(*) as n_bienes, string_agg(distinct coalesce(x.subtipo, x.clase), ', ') as tipos,
      string_agg(distinct x.direccion, ' · ') as direccion,
      string_agg(distinct coalesce(x.municipio, x.localidad), ', ') as municipio, string_agg(distinct x.provincia, ', ') as provincia,
      string_agg(distinct x.ref_catastral, ', ') as ref_catastral,
      string_agg(distinct x.ocupacion, ', ') filter (where x.clase = 'Inmueble') as ocupacion,
      -- con varios bienes no se suman: la misma carga suele repetirse en cada uno
      case when count(distinct x.cargas) = 1 and count(x.cargas) = count(*) then min(x.cargas) end as cargas,
      string_agg(distinct x.cargas_texto, ' · ') as cargas_texto,
      min(x.lat) filter (where x.bien = 1) as lat, min(x.lon) filter (where x.bien = 1) as lon,
      coalesce(bool_or(x.direccion_comprobacion in ('numero_distinto', 'calle_distinta')), false) as direccion_dudosa
    from public.bienes x where x.lote_id = l.id and x.vigente) b on true
  left join lateral (select x.pujas, x.leida from public.lecturas x where x.lote_id = l.id order by x.leida desc limit 1) u on true
  left join lateral (select x.importe, x.leida from public.lecturas x where x.lote_id = l.id and x.importe is not null
                     order by x.leida desc limit 1) i on true
  left join (select x.lote_id, count(*) filter (where x.estado = 'revision') as n_revision,
               count(*) filter (where x.estado = 'descartada') as n_descartados
             from public.seguimiento x group by x.lote_id) g on g.lote_id = l.id
  left join public.mis_subastas m on m.id = l.id
  where l.vigente;

create view public.vista_activas with (security_invoker = true) as
  select id, sub, lote, situacion, fecha_inicio, fecha_conclusion,
    greatest(0, floor(extract(epoch from fecha_conclusion - now()) / 86400))::integer as dias_quedan,
    pujas, pujas_leidas, ultima_puja, ultima_puja_leida, valor_subasta, tasacion, deposito, puja_minima, cantidad_reclamada,
    n_bienes, tipos, direccion, direccion_dudosa, municipio, provincia, ref_catastral, ocupacion, cargas, cargas_texto, lat, lon,
    n_archivos, n_lecturas, n_revision, n_descartados, mi_subasta, grupo, tipo_subasta, autoridad, url_ficha
  from public.vista_lotes where activa;

-- Las del panel y, debajo, las que solo conoce la app de cierres (en_panel = false: sin ficha, pujas ni archivos)
create view public.vista_historico with (security_invoker = true) as
  select id, sub, lote, true as en_panel, situacion, fecha_inicio, fecha_conclusion,
    resultado, precio_cierre, cierre_pct_valor, cierre_pct_tasacion, resultado_fuente, resultado_fecha, fuentes_distintas,
    pujas, pujas_leidas, ultima_puja, ultima_puja_leida, valor_subasta, tasacion, deposito, puja_minima, cantidad_reclamada,
    n_bienes, tipos, direccion, direccion_dudosa, municipio, provincia, ref_catastral, ocupacion, cargas, cargas_texto, lat, lon,
    n_archivos, n_lecturas, n_revision, n_descartados, mi_subasta, grupo, tipo_subasta, autoridad, url_ficha
  from public.vista_lotes where not activa
  union all
  select c.id, c.sub, c.lote, false, 'Terminada', null, c.fecha_conclusion,
    c.resultado, c.precio_cierre, round(100 * c.precio_cierre / nullif(c.valor_subasta, 0), 1),
    round(100 * c.precio_cierre / c.tasacion, 1), c.fuente, c.leida, c.fuentes_distintas,
    null, null, null, null, c.valor_subasta, c.tasacion, null, null, null,
    c.n_bienes, c.tipos, null, false, c.municipio, c.provincia, null, null, null, null, c.lat, c.lon,
    0, 0, 0, 0, null, c.grupo, null, null, c.url_ficha
  from public.resultados c
  where not exists (select 1 from public.lotes l where l.id = c.id and l.vigente);

create view public.vista_en_revision with (security_invoker = true) as
  select * from public.vista_lotes where n_revision > 0;

-- ------------------------------------------------------------------ permisos

revoke all on public.subastas, public.lotes, public.bienes, public.lecturas, public.cierres, public.archivos, public.cargas,
  public.seguimiento, public.resultados,
  public.vista_lotes, public.vista_activas, public.vista_historico, public.vista_en_revision from anon, authenticated, service_role;
grant select on public.subastas, public.lotes, public.bienes, public.lecturas, public.cierres, public.archivos, public.cargas,
  public.seguimiento, public.resultados,
  public.vista_lotes, public.vista_activas, public.vista_historico, public.vista_en_revision to authenticated, service_role;
grant insert, update on public.subastas, public.lotes, public.bienes, public.cierres, public.archivos to service_role;
grant delete on public.archivos to service_role;
grant insert on public.lecturas, public.cargas to service_role;   -- sin update: el historial no se corrige
revoke all on function public.cargar_subastas(jsonb), public.docs_autor() from public, anon, authenticated;
grant execute on function public.cargar_subastas(jsonb) to service_role;

do $$ declare t text; begin
  foreach t in array array['subastas', 'lotes', 'bienes', 'lecturas', 'cierres', 'archivos', 'cargas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || ': leer con sesion', t);
  end loop;
end $$;
