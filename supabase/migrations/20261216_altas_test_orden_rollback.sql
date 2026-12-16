-- Rollback de 20261216_altas_test_orden.sql
-- Deja todo como estaba el 16/12/2026 antes del cambio. Las columnas nuevas del
-- alta se borran (solo guardaban la confirmación de WhatsApp y el recordatorio).

drop trigger if exists trg_altas_confirmar_por_whatsapp on public.whatsapp_mensajes;
drop function if exists public.altas_confirmar_por_whatsapp_trg();
drop function if exists public.obtener_altas_envio_app();
drop function if exists public.asignar_intensivo_alta_app(uuid, uuid);
drop function if exists public.preparar_altas_test_app(uuid, text[]);
alter table public.altas_nivel_inicial_app drop column if exists whatsapp_confirmado_at;
alter table public.altas_nivel_inicial_app drop column if exists recordatorio_whatsapp_at;
alter table public.altas_nivel_inicial_app drop column if exists intensivo_id;

-- Versión anterior (copiada de producción el 16/12/2026).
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
