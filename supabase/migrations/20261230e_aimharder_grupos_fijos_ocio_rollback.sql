-- Deshace 20261230e_aimharder_grupos_fijos_ocio.sql. Los grupos ya montados se quedan como grupos normales.
begin;
drop trigger if exists trg_tras_aplicar_turno on aimharder_sync.turno_lectura;
drop function if exists aimharder_sync.tras_aplicar_turno();
drop function if exists aimharder_sync.montar_grupos_ocio(uuid);
drop table if exists aimharder_sync.grupo_fijo;
alter table aimharder_sync.reserva_aplicada drop column if exists colocado_at;
commit;
