-- ---------------------------------------------------------------------------
-- 16/12/2026 (Jose) · Altas / Test: sin repetidos y «Enviado» de verdad.
-- (El envío sigue siendo a mano: Jose pulsa Enviar en WhatsApp. Sin envío
--  automático, a petición suya.)
--
-- 1. crear_alta_nivel_inicial_app ya no crea un alta repetida: si el mismo
--    niño (mismo nombre + misma fecha de nacimiento o mismo teléfono) tiene un
--    alta abierta de los últimos 60 días, devuelve esa en vez de crear otra.
--    (Casos reales: Guillermo Calero y Julieta del Real, dos altas cada uno.)
-- 2. «Enviado» confirmado por WhatsApp: cuando sale de nuestro número un
--    mensaje con el enlace ?test_nivel=<token> (desde el móvil o la app), la
--    copia de WhatsApp lo guarda en whatsapp_mensajes y un trigger rellena
--    whatsapp_confirmado_at del alta (y la pasa a ENVIADO si seguía pendiente).
--    Si WhatsApp avisa de que ese mensaje falló, se quita la confirmación.
--    Si sale otro mensaje con el mismo enlace más de 1 hora después, es un
--    recordatorio: se apunta en recordatorio_whatsapp_at (el último).
-- 3. obtener_altas_envio_app(): para que la app enseñe el estado real y la
--    lista de «recordar el test» (enviados hace más de 2 días sin respuesta).
--
-- 4. Intensivo de origen: si el alta se crea desde el listado de un intensivo,
--    se guarda en intensivo_id (asignar_intensivo_alta_app) y al «Añadir» la
--    app ya lo lleva a ese intensivo sin preguntar.
-- 5. preparar_altas_test_app(): crea sola el Alta/Test de cualquier niño nuevo
--    de Baby, Ocio o Intensivos (con los datos de AimHarder) y devuelve qué
--    falta. No envía nada.
--
-- No crea tablas. Rollback: 20261216_altas_test_orden_rollback.sql
-- ---------------------------------------------------------------------------

-- 0 · columnas nuevas del alta -----------------------------------------------
alter table public.altas_nivel_inicial_app add column if not exists whatsapp_confirmado_at timestamptz;
alter table public.altas_nivel_inicial_app add column if not exists recordatorio_whatsapp_at timestamptz;
alter table public.altas_nivel_inicial_app add column if not exists intensivo_id uuid references public.intensivos(id) on delete set null;

-- 1 · sin altas repetidas ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crear_alta_nivel_inicial_app(p_nombre_completo text, p_fecha_nacimiento date, p_modalidad text, p_telefono text, p_ocio_dia_fijo text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_id uuid;
  v_nombre text;
  v_modalidad text;
  v_dia_ocio text;
  v_tel9 text;
begin
  if not public.es_gestion_altas_app() then
    raise exception 'No tienes permiso para crear altas de nivel inicial.';
  end if;

  v_nombre := upper(trim(coalesce(p_nombre_completo, '')));
  v_modalidad := upper(trim(coalesce(p_modalidad, '')));
  v_dia_ocio := nullif(trim(coalesce(p_ocio_dia_fijo, '')), '');

  if v_nombre = '' then
    raise exception 'Falta nombre y apellidos.';
  end if;

  if p_fecha_nacimiento is null then
    raise exception 'Falta fecha de nacimiento.';
  end if;

  if v_modalidad not in ('BABY', 'INTENSIVOS', 'OCIO') then
    raise exception 'Modalidad no válida.';
  end if;

  if trim(coalesce(p_telefono, '')) = '' then
    raise exception 'Falta teléfono.';
  end if;

  if v_modalidad = 'OCIO' then
    if v_dia_ocio not in ('Jueves', 'Sábado', 'Domingo') then
      raise exception 'Selecciona el día fijo de Ocio: Jueves, Sábado o Domingo.';
    end if;
  else
    v_dia_ocio := null;
  end if;

  -- 16/12: si el mismo niño ya tiene un alta abierta reciente, se reutiliza.
  v_tel9 := right(regexp_replace(p_telefono, '\D', '', 'g'), 9);
  select a.id into v_id
  from public.altas_nivel_inicial_app a
  where a.estado in ('PENDIENTE_ENVIO', 'ENVIADO', 'RESPONDIDO', 'VALIDADO')
    and a.creado_at > now() - interval '60 days'
    and public.normalizar_nombre_app(a.nombre_completo) = public.normalizar_nombre_app(v_nombre)
    and (a.fecha_nacimiento = p_fecha_nacimiento
         or (length(v_tel9) = 9 and right(regexp_replace(coalesce(a.telefono, ''), '\D', '', 'g'), 9) = v_tel9))
  order by a.creado_at desc
  limit 1;
  if v_id is not null then
    return v_id;
  end if;

  insert into public.altas_nivel_inicial_app (
    nombre_completo,
    fecha_nacimiento,
    modalidad,
    telefono,
    ocio_dia_fijo,
    creado_por_auth
  )
  values (
    v_nombre,
    p_fecha_nacimiento,
    v_modalidad,
    trim(p_telefono),
    v_dia_ocio,
    auth.uid()
  )
  returning id into v_id;

  return v_id;
end;
$function$;

-- 2 · «Enviado» confirmado por WhatsApp ------------------------------------------
create or replace function public.altas_confirmar_por_whatsapp_trg()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_token text;
begin
  if new.direccion <> 'saliente' or coalesce(new.texto, '') not like '%test_nivel=%' then
    return new;
  end if;
  v_token := substring(new.texto from 'test_nivel=([0-9a-fA-F-]{36})');
  if v_token is null then
    return new;
  end if;

  if lower(coalesce(new.estado, '')) = 'failed' then
    update public.altas_nivel_inicial_app
    set whatsapp_confirmado_at = null
    where token_publico = v_token::uuid;
    return new;
  end if;

  update public.altas_nivel_inicial_app
  set recordatorio_whatsapp_at = case
        when whatsapp_confirmado_at is not null
         and coalesce(new.enviado_at, now()) > whatsapp_confirmado_at + interval '1 hour'
          then greatest(coalesce(recordatorio_whatsapp_at, coalesce(new.enviado_at, now())), coalesce(new.enviado_at, now()))
        else recordatorio_whatsapp_at
      end,
      whatsapp_confirmado_at = coalesce(whatsapp_confirmado_at, new.enviado_at, now()),
      estado = case when estado = 'PENDIENTE_ENVIO' then 'ENVIADO' else estado end,
      enviado_at = coalesce(enviado_at, new.enviado_at, now())
  where token_publico = v_token::uuid;
  return new;
exception when others then
  -- Nunca romper la copia de WhatsApp por esto.
  raise warning 'altas_confirmar_por_whatsapp_trg: %', sqlerrm;
  return new;
end;
$function$;
revoke all on function public.altas_confirmar_por_whatsapp_trg() from public, anon, authenticated;

drop trigger if exists trg_altas_confirmar_por_whatsapp on public.whatsapp_mensajes;
create trigger trg_altas_confirmar_por_whatsapp
  after insert or update of estado on public.whatsapp_mensajes
  for each row execute function public.altas_confirmar_por_whatsapp_trg();

-- Lo ya enviado antes de hoy también queda confirmado (solo rellena la fecha).
update public.altas_nivel_inicial_app a
set whatsapp_confirmado_at = m.primero
from (
  select substring(texto from 'test_nivel=([0-9a-fA-F-]{36})')::uuid token, min(enviado_at) primero
  from public.whatsapp_mensajes
  where direccion = 'saliente' and texto like '%test_nivel=%' and lower(coalesce(estado, '')) <> 'failed'
    and substring(texto from 'test_nivel=([0-9a-fA-F-]{36})') is not null
  group by 1
) m
where a.token_publico = m.token and a.whatsapp_confirmado_at is null;

-- Y los recordatorios ya enviados (mismo enlace, más de 1 h después del primero).
update public.altas_nivel_inicial_app a
set recordatorio_whatsapp_at = r.ultimo
from (
  select substring(m.texto from 'test_nivel=([0-9a-fA-F-]{36})')::uuid token, max(m.enviado_at) ultimo
  from public.whatsapp_mensajes m
  join public.altas_nivel_inicial_app x
    on x.token_publico = substring(m.texto from 'test_nivel=([0-9a-fA-F-]{36})')::uuid
  where m.direccion = 'saliente' and m.texto like '%test_nivel=%' and lower(coalesce(m.estado, '')) <> 'failed'
    and x.whatsapp_confirmado_at is not null
    and m.enviado_at > x.whatsapp_confirmado_at + interval '1 hour'
  group by 1
) r
where a.token_publico = r.token and a.recordatorio_whatsapp_at is null;

-- 3 · estado real para la app -----------------------------------------------------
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
        'intensivo_id', a.intensivo_id
      ))
      from public.altas_nivel_inicial_app a
      where a.estado <> 'DESCARTADO'
    ), '[]'::jsonb)
  );
end;
$function$;
revoke all on function public.obtener_altas_envio_app() from public, anon;
grant execute on function public.obtener_altas_envio_app() to authenticated;

-- 4 · intensivo de origen ------------------------------------------------------
-- La llama la app justo después de crear el Alta/Test desde el listado de un
-- intensivo. Solo en altas de INTENSIVOS que aún no se han añadido.
create or replace function public.asignar_intensivo_alta_app(p_id uuid, p_intensivo_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
begin
  if not public.es_gestion_altas_app() then
    raise exception 'No tienes permiso para gestionar altas de nivel inicial.';
  end if;
  if not exists (select 1 from public.intensivos i where i.id = p_intensivo_id) then
    raise exception 'El intensivo no existe.';
  end if;
  update public.altas_nivel_inicial_app
  set intensivo_id = p_intensivo_id
  where id = p_id
    and modalidad = 'INTENSIVOS'
    and estado not in ('ANADIDO', 'DESCARTADO');
end;
$function$;
revoke all on function public.asignar_intensivo_alta_app(uuid, uuid) from public, anon;
grant execute on function public.asignar_intensivo_alta_app(uuid, uuid) to authenticated;

-- 5 · Altas / Test automáticas para todo niño nuevo -------------------------------
-- (16/12, Jose: «un niño que la app no conoce, de Ocio, Intensivos o Baby, que
--  se cree solo el alta test y esté ya para enviar».)
-- La app la llama al cargar / refrescar / pegar un listado y al abrir Altas / Test.
--   · Baby y Ocio: niños «Pendiente de Test» en sesiones de hoy en adelante.
--   · Intensivos: los nombres pendientes del listado pegado (p_nombres) de ese
--     intensivo (p_intensivo_id); el alta queda con su intensivo.
-- Para cada niño: si ya tiene alta abierta (60 días) o añadida (120 días) no se
-- crea nada; si hay una ficha activa con su nombre, «revisar»; si AimHarder trae
-- UNA ficha con teléfono y fecha, se crea el alta (PENDIENTE_ENVIO); si no,
-- «falta un dato» con el motivo. No envía nada: el envío lo hace Jose.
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
           or (a.estado = 'ANADIDO' and a.creado_at > now() - interval '120 days'))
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
    ), '[]'::jsonb),
    -- Enviados hace 2 días o más sin contestar (como la lista «Recordar» de la app).
    'para_recordar', coalesce((
      select jsonb_agg(jsonb_build_object('nombre', a.nombre_completo, 'modalidad', a.modalidad) order by a.enviado_at)
      from public.altas_nivel_inicial_app a
      where a.estado = 'ENVIADO'
        and coalesce(a.recordatorio_whatsapp_at, a.whatsapp_confirmado_at, a.enviado_at) < now() - interval '2 days'
        and coalesce(a.whatsapp_confirmado_at, a.enviado_at) > now() - interval '30 days'
    ), '[]'::jsonb),
    'respondidas', (select count(*) from public.altas_nivel_inicial_app a where a.estado = 'RESPONDIDO')
  );
end;
$function$;
revoke all on function public.preparar_altas_test_app(uuid, text[]) from public, anon;
grant execute on function public.preparar_altas_test_app(uuid, text[]) to authenticated;
