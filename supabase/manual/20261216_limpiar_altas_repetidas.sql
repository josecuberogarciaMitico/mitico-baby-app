-- 16/12/2026 · Limpieza de altas repetidas (ejecutar SOLO con el OK de Jose).
-- Pasa a DESCARTADO (se borran solas a los 7 días) las 3 altas sobrantes:
--   · JULIETA DEL REAL VAZQUEZ, creada 09/12: marcada «Enviado» pero el
--     mensaje nunca salió; la buena es la del 08/12 (sí salió).
--   · GUILLERMO CALERO MOTA, creada 15/12: segundo enlace; la familia ya
--     contestó el primero (ANADIDO).
--   · FELIPE MARTINEZ CONTRERAS, creada 13/09: la antigua sin respuesta; la
--     del 09/12 ya está ANADIDO.
-- Solo toca esas 3 filas por id y solo si siguen en el estado comprobado.
update public.altas_nivel_inicial_app
set estado = 'DESCARTADO', validado_at = now(), eliminar_despues_de = now() + interval '7 days'
where (id = '1ee314ae-61d1-49ae-a5de-288a014934aa' and estado = 'ENVIADO')
   or (id = 'd42c5f56-9766-4314-814c-130e246c07d0' and estado = 'ENVIADO')
   or (id = 'bed9a557-2a79-470f-80ae-7c36b7f17816' and estado = 'ENVIADO');
