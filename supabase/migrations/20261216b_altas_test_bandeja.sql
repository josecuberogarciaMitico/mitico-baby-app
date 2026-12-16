-- ---------------------------------------------------------------------------
-- 16/12/2026 (Jose) · Altas / Test: bandeja nueva («así sí»).
-- Sobre 20261216_altas_test_orden.sql (ya aplicada). No crea tablas ni columnas.
--
-- 1. alta_tiene_ficha_activa_app(nombre): ¿hay ya una ficha ACTIVA con ese
--    nombre? (las fichas provisionales de los listados están inactivas).
--    Las altas de esos niños no se enseñan como «por hacer» (caso Elisa Gerez).
-- 2. obtener_altas_envio_app(): además devuelve tiene_ficha_activa.
-- 3. quitar_alta_test_app(id): botón «Borrar» de la bandeja (p. ej. familias
--    que nunca contestaron). No borra la fila: la pasa a DESCARTADO, para que
--    preparar_altas_test_app no la vuelva a crear sola mientras el niño siga
--    en un listado. Mismos permisos que eliminar_alta_nivel_inicial_app para
--    altas sin procesar (jefe, sub-coordinador, administración).
-- 4. preparar_altas_test_app(): no recrea un alta quitada (120 días); el
--    resumen no cuenta altas de niños con ficha activa y añade «validadas».
--
-- Rollback: 20261216b_altas_test_bandeja_rollback.sql
-- ---------------------------------------------------------------------------

-- 1 · ¿ficha activa con ese nombre? ------------------------------------------
create or replace function public.alta_tiene_ficha_activa_app(p_nombre text)
 returns boolean
 language sql
 stable
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
  select exists (
    select 1 from public.alumnos x
    where coalesce(x.activo, true) = true
      and public.normalizar_nombre_app(x.nombre_completo) = public.normalizar_nombre_app(replace(coalesce(p_nombre, ''), '-', ' '))
  );
$function$;
revoke all on function public.alta_tiene_ficha_activa_app(text) from public, anon;
grant execute on function public.alta_tiene_ficha_activa_app(text) to authenticated;

-- 2 · estado de envío + ficha activa -----------------------------------------
create or replace function public.obtener_altas_envio_app()
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
begin
  if not public.es_gestion_altas_app() then
    raise exception 'No tienes permiso para consultar las altas de nivel inicial.';
  end if;
  return jsonb_build_object(
    'altas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id,
        'whatsapp_confirmado_at', a.whatsapp_confirmado_at,
        'recordatorio_whatsapp_at', a.recordatorio_whatsapp_at,
        'intensivo_id', a.intensivo_id,
        'tiene_ficha_activa', a.estado <> 'ANADIDO' and public.alta_tiene_ficha_activa_app(a.nombre_completo)
      ))
      from public.altas_nivel_inicial_app a
      where a.estado <> 'DESCARTADO'
    ), '[]'::jsonb)
  );
end;
$function$;
revoke all on function public.obtener_altas_envio_app() from public, anon;
grant execute on function public.obtener_altas_envio_app() to authenticated;

-- 3 · «Borrar» desde la bandeja ----------------------------------------------
create or replace function public.quitar_alta_test_app(p_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_rol text;
begin
  select u.rol into v_rol
  from public.usuarios_app u
  where u.auth_user_id = auth.uid() and u.activo = true
  limit 1;
  if v_rol is null or v_rol not in ('coordinador_jefe', 'sub_coordinador', 'administracion') then
    raise exception 'No tienes permiso para borrar esta alta.';
  end if;

  update public.altas_nivel_inicial_app
  set estado = 'DESCARTADO',
      validado_por_auth = auth.uid(),
      validado_at = now()
  where id = p_id
    and (estado in ('PENDIENTE_ENVIO', 'ENVIADO', 'RESPONDIDO')
         -- Ya revisada: solo el Coordinador jefe (como «Descartar»).
         or (estado = 'VALIDADO' and v_rol = 'coordinador_jefe'));

  if not found then
    raise exception 'El alta no existe o ya está procesada.';
  end if;
end;
$function$;
revoke all on function public.quitar_alta_test_app(uuid) from public, anon;
grant execute on function public.quitar_alta_test_app(uuid) to authenticated;

-- 4 · preparar_altas_test_app -------------------------------------------------
create or replace function public.preparar_altas_test_app(p_intensivo_id uuid default null, p_nombres text[] default null)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  r record;
  c record;
  v_n int;
  v_dia text;
  v_id uuid;
  v_creadas jsonb := '[]'::jsonb;
  v_falta jsonb := '[]'::jsonb;
  v_revisar jsonb := '[]'::jsonb;
  v_ya int := 0;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  if not public.es_gestion_altas_app() then
    raise exception 'No tienes permiso para crear altas de nivel inicial.';
  end if;
  if p_intensivo_id is not null and not exists (select 1 from public.intensivos i where i.id = p_intensivo_id) then
    raise exception 'El intensivo no existe.';
  end if;

  for r in
    with cand as (
      -- Baby y Ocio: listados de sesiones de hoy en adelante.
      select al.nombre_completo nombre, upper(m.codigo) modalidad, s.fecha, null::uuid intensivo_id
      from public.sesion_alumnos_operativa sao
      join public.alumnos al on al.id = sao.alumno_id
      join public.sesiones s on s.id = sao.sesion_id
      left join public.modalidades m on m.id = s.modalidad_id
      where sao.estado_en_listado = 'PENDIENTE_TEST'
        and s.fecha >= v_hoy
        and upper(coalesce(m.codigo, '')) in ('BABY', 'OCIO')
      union all
      -- Intensivos: los del listado pegado.
      select x, 'INTENSIVOS', null::date, p_intensivo_id
      from unnest(coalesce(p_nombres, '{}'::text[])) x
      where p_intensivo_id is not null and trim(coalesce(x, '')) <> ''
    )
    select distinct on (public.normalizar_nombre_app(replace(nombre, '-', ' ')))
      public.normalizar_nombre_app(replace(nombre, '-', ' ')) clave, upper(trim(nombre)) nombre,
      modalidad, fecha, intensivo_id
    from cand
    order by public.normalizar_nombre_app(replace(nombre, '-', ' ')), intensivo_id nulls last, fecha
  loop
    if length(r.clave) < 5 or position(' ' in r.clave) = 0 then
      v_falta := v_falta || jsonb_build_object('nombre', r.nombre, 'modalidad', r.modalidad, 'fecha', r.fecha,
        'motivo', 'falta el apellido en el listado');
      continue;
    end if;

    -- ¿Ya tiene alta?
    select a.id into v_id
    from public.altas_nivel_inicial_app a
    where public.normalizar_nombre_app(a.nombre_completo) = r.clave
      and ((a.estado in ('PENDIENTE_ENVIO', 'ENVIADO', 'RESPONDIDO', 'VALIDADO') and a.creado_at > now() - interval '60 days')
           or (a.estado = 'ANADIDO' and a.creado_at > now() - interval '120 days')
           -- 16/12 (bandeja): si Jose la quitó («Borrar»), no se vuelve a crear sola.
           or (a.estado = 'DESCARTADO' and coalesce(a.validado_at, a.creado_at) > now() - interval '120 days'))
    order by a.creado_at desc
    limit 1;
    if v_id is not null then
      v_ya := v_ya + 1;
      if r.intensivo_id is not null then
        update public.altas_nivel_inicial_app
        set intensivo_id = r.intensivo_id
        where id = v_id and modalidad = 'INTENSIVOS' and intensivo_id is null
          and estado not in ('ANADIDO', 'DESCARTADO');
      end if;
      continue;
    end if;

    -- ¿Hay ya una ficha activa con ese nombre? Mejor que lo mire Jose.
    if exists (
      select 1 from public.alumnos x
      where coalesce(x.activo, true) = true
        and public.normalizar_nombre_app(x.nombre_completo) = r.clave
    ) then
      v_revisar := v_revisar || jsonb_build_object('nombre', r.nombre, 'modalidad', r.modalidad, 'fecha', r.fecha,
        'motivo', 'ya hay una ficha con ese nombre');
      continue;
    end if;

    -- Datos de AimHarder (una sola ficha clara).
    select count(*) into v_n
    from aimharder_sync.clientes cl
    where public.normalizar_nombre_app(replace(cl.nombre_norm, '-', ' ')) = r.clave
      and cl.fecha_baja is null;
    if v_n <> 1 then
      v_falta := v_falta || jsonb_build_object('nombre', r.nombre, 'modalidad', r.modalidad, 'fecha', r.fecha,
        'motivo', case when v_n = 0 then 'no está en AimHarder con ese nombre' else 'hay varios con ese nombre en AimHarder' end);
      continue;
    end if;
    select cl.cid, cl.fecha_nacimiento, coalesce(cl.telefono, cl.telefono_emergencia) telefono into c
    from aimharder_sync.clientes cl
    where public.normalizar_nombre_app(replace(cl.nombre_norm, '-', ' ')) = r.clave
      and cl.fecha_baja is null;
    if c.fecha_nacimiento is null or length(regexp_replace(coalesce(c.telefono, ''), '\D', '', 'g')) < 9 then
      v_falta := v_falta || jsonb_build_object('nombre', r.nombre, 'modalidad', r.modalidad, 'fecha', r.fecha,
        'motivo', case
          when c.fecha_nacimiento is null and length(regexp_replace(coalesce(c.telefono, ''), '\D', '', 'g')) < 9 then 'faltan teléfono y fecha en AimHarder'
          when c.fecha_nacimiento is null then 'falta la fecha de nacimiento en AimHarder'
          else 'falta el teléfono en AimHarder' end);
      -- Pide a la copia que vuelva a leer esa ficha (por si la acaban de completar).
      begin perform aimharder_sync.encolar(c.cid, 10, 'app_contacto_alta'); exception when others then null; end;
      continue;
    end if;

    v_dia := null;
    if r.modalidad = 'OCIO' then
      v_dia := case extract(isodow from r.fecha)::int when 4 then 'Jueves' when 6 then 'Sábado' when 7 then 'Domingo' end;
      if v_dia is null then
        v_falta := v_falta || jsonb_build_object('nombre', r.nombre, 'modalidad', r.modalidad, 'fecha', r.fecha,
          'motivo', 'no sé su día fijo de Ocio');
        continue;
      end if;
    end if;

    insert into public.altas_nivel_inicial_app (nombre_completo, fecha_nacimiento, modalidad, telefono, ocio_dia_fijo, creado_por_auth, intensivo_id)
    values (r.nombre, c.fecha_nacimiento, r.modalidad, trim(c.telefono), v_dia, auth.uid(), r.intensivo_id);
    v_creadas := v_creadas || jsonb_build_object('nombre', r.nombre, 'modalidad', r.modalidad, 'fecha', r.fecha);
  end loop;

  return jsonb_build_object(
    'creadas', v_creadas,
    'ya_tenian', v_ya,
    'falta_dato', v_falta,
    'revisar', v_revisar,
    'para_enviar', coalesce((
      select jsonb_agg(jsonb_build_object('nombre', a.nombre_completo, 'modalidad', a.modalidad) order by a.creado_at)
      from public.altas_nivel_inicial_app a
      where a.estado = 'PENDIENTE_ENVIO'
        and not public.alta_tiene_ficha_activa_app(a.nombre_completo)
    ), '[]'::jsonb),
    -- Enviados hace 2 días o más sin contestar (como la lista «Recordar» de la app).
    'para_recordar', coalesce((
      select jsonb_agg(jsonb_build_object('nombre', a.nombre_completo, 'modalidad', a.modalidad) order by a.enviado_at)
      from public.altas_nivel_inicial_app a
      where a.estado = 'ENVIADO'
        and coalesce(a.recordatorio_whatsapp_at, a.whatsapp_confirmado_at, a.enviado_at) < now() - interval '2 days'
        and coalesce(a.whatsapp_confirmado_at, a.enviado_at) > now() - interval '30 days'
        and not public.alta_tiene_ficha_activa_app(a.nombre_completo)
    ), '[]'::jsonb),
    'respondidas', (select count(*) from public.altas_nivel_inicial_app a where a.estado = 'RESPONDIDO'
                      and not public.alta_tiene_ficha_activa_app(a.nombre_completo)),
    -- Revisadas y listas para «Añadir» (también son «por hacer»).
    'validadas', (select count(*) from public.altas_nivel_inicial_app a where a.estado = 'VALIDADO'
                    and not public.alta_tiene_ficha_activa_app(a.nombre_completo))
  );
end;
$function$;
revoke all on function public.preparar_altas_test_app(uuid, text[]) from public, anon;
grant execute on function public.preparar_altas_test_app(uuid, text[]) to authenticated;
