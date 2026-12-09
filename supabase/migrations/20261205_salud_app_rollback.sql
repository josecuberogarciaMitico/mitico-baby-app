-- Deshace 20261205_salud_app.sql. Borra el registro de copias y de eventos del
-- panel «Salud de la app» (no toca ningún dato de alumnos, grupos ni avisos).
drop function if exists public.obtener_salud_app();
drop table if exists public.salud_eventos_app;
drop table if exists public.salud_copias_app;
