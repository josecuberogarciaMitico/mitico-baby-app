-- Deshace 20261211_copias_drive_app.sql. Borra la función de la lista de copias
-- y los dos enlaces del registro (no borra ninguna fila ni ninguna copia de Drive).
drop function if exists public.obtener_copias_app();
alter table public.salud_copias_app
  drop column if exists enlace_carpeta,
  drop column if exists enlace;
