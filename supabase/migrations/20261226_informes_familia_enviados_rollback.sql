-- Deshace 20261226_informes_familia_enviados.sql. OJO: tras esto la limpieza diaria vuelve a
-- borrar los PDF enviados que ya no tengan enlace.
drop function if exists public.obtener_biblioteca_informes_alumno_app(uuid);
create or replace function public.informes_familia_pdf_huerfanos(p_limite int default 100)
returns table (ruta text)
language sql
security definer
set search_path = public, storage, pg_temp
as $$
  select o.name
    from storage.objects o
   where o.bucket_id = 'evaluaciones-familia'
     and o.created_at < now() - interval '30 days'
     and not exists (select 1 from public.informes_familia_enlaces e where e.ruta = o.name)
   order by o.created_at
   limit greatest(1, least(coalesce(p_limite, 100), 500));
$$;
revoke all on function public.informes_familia_pdf_huerfanos(int) from public, anon, authenticated;
drop table if exists public.informes_familia_enviados;
