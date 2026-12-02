-- 02/12/2026 (Jose): enlaces cortos para los informes PDF de las familias.
-- https://mitico-baby-app.pages.dev/?informe=<codigo> → la app pide a la función
-- mitico-evaluacion-familia (acción «abrir») un enlace firmado al PDF y lo abre.
-- Solo la función (service_role) lee y escribe esta tabla: RLS activo sin políticas.
create table if not exists public.informes_familia_enlaces (
  codigo text primary key check (codigo ~ '^[a-z0-9]{6,12}$'),
  ruta text not null,
  intensivo_alumno_id uuid references public.intensivo_alumnos(id) on delete cascade,
  created_at timestamptz not null default now(),
  expira_at timestamptz not null
);

alter table public.informes_familia_enlaces enable row level security;
revoke all on table public.informes_familia_enlaces from anon, authenticated;

comment on table public.informes_familia_enlaces is
  'Enlaces cortos ?informe=<codigo> a los PDF del almacén evaluaciones-familia. Solo service_role (función mitico-evaluacion-familia).';
