# Copia de seguridad nocturna

`.github/workflows/copia-seguridad-nocturna.yml` lanza cada noche `copia-nocturna.sh`.

## Qué guarda

Un archivo `mitico-copia-AAAA-MM-DD_HHMM.7z` cifrado (AES-256, también los nombres de los archivos) con:

| Archivo | Contenido |
|---|---|
| `roles.sql` | roles propios de la base |
| `schema.sql` | estructura: tablas, funciones, RLS, políticas, extensiones |
| `data.sql` | todos los datos, incluidos `auth` (usuarios) y `storage` (lista de archivos) |
| `tareas_cron.sql` | las tareas automáticas de pg_cron (la herramienta oficial no las copia) |
| `recuento_filas.txt` | filas de cada tabla al hacer la copia |
| `prueba_auth_storage.sql` | solo para la prueba automática de restauración |

No guarda: el historial de ejecuciones de pg_cron (`cron.job_run_details`), las respuestas HTTP temporales de pg_net (`net._http_response`) ni los secretos de las Edge Functions. Los PDF de Storage van aparte a Drive (`3 · PDFs informes`) y el código en `4 · Código`.

## Dónde está

- **Google Drive** de jose.cubero@miticoclub.com, carpeta «Mítico · Copias de seguridad» (lo hace `subir-drive.py`):
  `1 · Diarias` (30 últimas), `2 · Mensuales` (la primera de cada mes, no se borran),
  `3 · PDFs informes` (los PDF de Supabase Storage), `4 · Código` (un ZIP al mes) y `LÉEME.txt`.
  El permiso de Google es «drive.file»: solo ve lo que crea él mismo.
- **En la app**: Salud de la app > Copias de seguridad (lista con enlaces, botón «Hacer copia ahora»
  vía la Edge Function `mitico-copia-ahora`).
- **GitHub** > Actions > "Copia de seguridad nocturna" > Artifacts: respaldo de 7 días por si Drive falla.
Se abre con 7-Zip (Windows), Keka (Mac) o `7z x archivo.7z` con la contraseña `BACKUP_PASSPHRASE`.

## Cómo se comprueba

Cada noche, en la propia máquina de GitHub (nunca en Supabase), se descomprime la copia ya cifrada, se carga en un Postgres vacío de la misma versión que el proyecto y se compara el número de filas de cada tabla con el original. Si algo no cuadra o la copia falla, se abre una Issue en GitHub y se anota en el panel «Salud de la app» (tabla `salud_copias_app`, si existe).

## Restaurar (solo con ayuda)

Restaurar sobrescribe datos. Procedimiento oficial: https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore

Resumen, contra un proyecto **nuevo** de Supabase:

```bash
psql --single-transaction -v ON_ERROR_STOP=1 \
  --file roles.sql --file schema.sql \
  --command 'SET session_replication_role = replica' \
  --file data.sql \
  --dbname "<cadena de conexión del proyecto nuevo>"
psql -v ON_ERROR_STOP=1 --file tareas_cron.sql --dbname "<la misma>"
```

Después: volver a desplegar las Edge Functions desde `supabase/functions` y volver a poner sus secretos.
