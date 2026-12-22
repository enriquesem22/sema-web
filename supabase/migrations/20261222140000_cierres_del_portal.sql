-- Resultados leídos en el Portal, sin sesión, después del cierre (tools/leer_cierres.py): nueva fuente «portal» y dos
-- finales nuevos, «cancelada» y «suspendida», que no tienen fecha de conclusión. Una suspendida puede reanudarse.

alter table public.cierres
  drop constraint cierres_fuente_check,
  drop constraint cierres_resultado_check,
  alter column fecha_conclusion drop not null,
  add constraint cierres_fuente_check check (fuente in ('app_cierres', 'boe_sesion', 'portal')),
  add constraint cierres_resultado_check
    check (resultado in ('sin_dato', 'con_pujas', 'adjudicada', 'desierta', 'cancelada', 'suspendida')),
  add constraint cierres_fecha_check check (fecha_conclusion is not null or resultado in ('cancelada', 'suspendida'));

create or replace view public.resultados with (security_invoker = true) as
  select distinct on (id) *,
    (select count(distinct (x.resultado, x.precio_cierre)) > 1 from public.cierres x
     where x.id = c.id and x.resultado not in ('sin_dato', 'suspendida')) as fuentes_distintas
  from public.cierres c
  order by id, (resultado = 'sin_dato'), leida desc;

create or replace view public.vista_lotes with (security_invoker = true) as
  select l.id, l.sub, l.lote, s.activa and c.id is null as activa,
    case when c.resultado = 'cancelada' then 'Cancelada'
         when c.resultado = 'suspendida' then 'Suspendida'
         when c.id is not null then 'Terminada'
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
  -- Solo si se leyó después de la fecha que tiene ahora: si la subasta se reabre, el resultado viejo no cuenta. Una
  -- cancelada o suspendida se acepta antes de esa fecha, pero deja de contar si vuelve a salir como activa.
  left join public.resultados c on c.id = l.id
    and (c.leida > s.fecha_conclusion or (c.resultado in ('cancelada', 'suspendida') and not s.activa))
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
