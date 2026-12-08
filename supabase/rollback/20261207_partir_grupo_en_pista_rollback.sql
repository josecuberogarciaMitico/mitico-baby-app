-- Vuelta atrás de 20261207_partir_grupo_en_pista.sql (solo quita las funciones nuevas).
drop function if exists public.partir_grupo_en_pista_app(uuid, uuid[], uuid, text, boolean);
drop function if exists public.partir_grupo_un_dia_app(uuid, uuid[], uuid, text);
