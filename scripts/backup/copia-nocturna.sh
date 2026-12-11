#!/usr/bin/env bash
# =============================================================================
# Copia de seguridad nocturna de Supabase (MITICO_OPERATIVA_V2)
#
# Lo lanza .github/workflows/copia-seguridad-nocturna.yml. Solo LEE la base de
# datos: no escribe nada en Supabase.
#
#   1. Recuenta las filas de cada tabla (antes).
#   2. Saca la copia con la herramienta oficial (supabase db dump):
#        roles.sql   -> roles propios de la base
#        schema.sql  -> estructura (tablas, funciones, RLS, políticas...)
#        data.sql    -> datos (sin el historial de tareas automáticas)
#   3. Recuenta otra vez (después).
#   4. Empaqueta y cifra con contraseña (7-Zip, AES-256, nombres ocultos).
#      Deja también la lista de archivos de Storage para subir-drive.py.
#   5. Prueba de restauración: carga la copia en una base vacía temporal
#      (en la máquina de GitHub, nunca en Supabase) y comprueba que cada tabla
#      tiene las filas esperadas.
#
# Variables obligatorias:
#   SUPABASE_DB_PASSWORD  contraseña de la base (secreto de GitHub)
#   BACKUP_PASSPHRASE     contraseña para cifrar la copia (secreto de GitHub)
# Opcionales:
#   SUPABASE_PROJECT_REF  (por defecto natxwawulodkoauqkwqz)
#   SUPABASE_REGION       (por defecto eu-west-1)
#   PGHOST/PGPORT/PGUSER  para forzar otra conexión (solo pruebas)
#   OUT_DIR               carpeta de salida (por defecto ./copia)
#   SKIP_RESTORE_TEST=1   saltar la prueba de restauración
# =============================================================================
set -euo pipefail

: "${SUPABASE_DB_PASSWORD:?Falta el secreto SUPABASE_DB_PASSWORD}"
: "${BACKUP_PASSPHRASE:?Falta el secreto BACKUP_PASSPHRASE}"

REF="${SUPABASE_PROJECT_REF:-natxwawulodkoauqkwqz}"
REGION="${SUPABASE_REGION:-eu-west-1}"
# Misma versión de Postgres que el proyecto (17.6.1.127).
PG_IMAGE="${PG_IMAGE:-supabase/postgres:17.6.1.127}"
OUT_DIR="${OUT_DIR:-copia}"
STAMP="$(TZ=Europe/Madrid date +%Y-%m-%d_%H%M)"
NAME="mitico-copia-${STAMP}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"; docker rm -f mitico-prueba-restauracion >/dev/null 2>&1 || true' EXIT

# Tablas cuyo contenido NO se copia: solo son historial técnico que se regenera.
EXCLUDE_DATA=(cron.job_run_details net._http_response)

# Esquemas que la herramienta oficial no copia en datos (los gestiona Supabase).
INTERNAL_SCHEMAS='information_schema|pg_.*|graphql|graphql_public|pgsodium|pgsodium_masks|pgtle|repack|tiger|tiger_data|timescaledb_.*|_timescaledb_.*|topology|vault|etl|extensions|pgbouncer|realtime|supabase_migrations|_analytics|_realtime|_supavisor'
EXCLUDED_TABLES="'auth.schema_migrations','storage.migrations','supabase_functions.migrations'"
for t in "${EXCLUDE_DATA[@]}"; do EXCLUDED_TABLES+=",'$t'"; done

log() { echo "[$(date -u +%H:%M:%S)] $*"; }

# psql/pg_dump de la misma versión que la base, sin instalar nada en la máquina.
pgtool() {
  local tool="$1"; shift
  docker run --rm -i --network host \
    -e PGHOST -e PGPORT -e PGUSER -e PGDATABASE -e PGPASSWORD -e PGSSLMODE -e PGCONNECT_TIMEOUT -e PGOPTIONS \
    --entrypoint "$tool" "$PG_IMAGE" "$@"
}

COUNT_SQL="select n.nspname||'.'||c.relname || '|' ||
  (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where c.relkind = 'r'
  and n.nspname !~ '^(${INTERNAL_SCHEMAS})\$'
  and n.nspname||'.'||c.relname not in (${EXCLUDED_TABLES})
order by 1;"

docker pull -q "$PG_IMAGE" >/dev/null

# --- Conexión -----------------------------------------------------------------
# Las máquinas de GitHub no tienen IPv6, así que se usa el "pooler de sesión"
# de Supabase (IPv4, puerto 5432). Según el proyecto el host es aws-1 o aws-0.
export PGDATABASE="${PGDATABASE:-postgres}" PGPASSWORD="$SUPABASE_DB_PASSWORD" PGCONNECT_TIMEOUT=20
if [[ -z "${PGHOST:-}" ]]; then
  export PGPORT=5432 PGUSER="postgres.${REF}" PGSSLMODE=require
  for candidate in "aws-1-${REGION}.pooler.supabase.com" "aws-0-${REGION}.pooler.supabase.com"; do
    export PGHOST="$candidate"
    if err="$(pgtool psql -XAtc 'select 1' 2>&1)"; then log "Conectado a $candidate"; break; fi
    if grep -qi 'password authentication failed' <<<"$err"; then
      echo "::error::La contraseña de la base (SUPABASE_DB_PASSWORD) no es correcta."; exit 1
    fi
    log "No vale $candidate: $(head -1 <<<"$err" | sed 's/postgres\.[a-z]*/postgres.***/')"
    unset PGHOST
  done
  [[ -n "${PGHOST:-}" ]] || { echo "::error::No se pudo conectar con Supabase."; exit 1; }
else
  export PGPORT="${PGPORT:-5432}" PGUSER="${PGUSER:-postgres}" PGSSLMODE="${PGSSLMODE:-prefer}"
fi
# Para el paso final del workflow (registro en el panel «Salud de la app»).
printf 'PGHOST=%s\nPGPORT=%s\nPGUSER=%s\nPGSSLMODE=%s\n' "$PGHOST" "$PGPORT" "$PGUSER" "$PGSSLMODE" >> "${GITHUB_ENV:-/dev/null}"
ENC_PASS="$(python3 -c 'import os,urllib.parse;print(urllib.parse.quote(os.environ["PGPASSWORD"],safe=""))')"
DB_URL="postgresql://${PGUSER}:${ENC_PASS}@${PGHOST}:${PGPORT}/${PGDATABASE}"
[[ "$PGSSLMODE" == "require" ]] && DB_URL+="?sslmode=require"

# --- 1. Recuento antes ---------------------------------------------------------
pgtool psql -XAt -v ON_ERROR_STOP=1 -c "$COUNT_SQL" > "$WORK/recuento_antes.txt"
log "Tablas a copiar: $(wc -l < "$WORK/recuento_antes.txt")"

# --- 2. Copia oficial ----------------------------------------------------------
mkdir -p "$WORK/$NAME"
exclude_args=(); for t in "${EXCLUDE_DATA[@]}"; do exclude_args+=(-x "$t"); done
supabase db dump --db-url "$DB_URL" --role-only -f "$WORK/$NAME/roles.sql"
supabase db dump --db-url "$DB_URL" -f "$WORK/$NAME/schema.sql"
supabase db dump --db-url "$DB_URL" --data-only --use-copy "${exclude_args[@]}" -f "$WORK/$NAME/data.sql"
# Tareas automáticas (pg_cron): la herramienta oficial no copia su lista, así que
# se guarda aparte como instrucciones para volver a programarlas.
pgtool psql -XAt -v ON_ERROR_STOP=1 -c "select case when jobname is null
    then format('select cron.schedule(%L, %L);', schedule, command)
    else format('select cron.schedule(%L, %L, %L);', jobname, schedule, command) end
  || case when active then '' else format(' select cron.alter_job((select jobid from cron.job where jobname = %L), active := false);', jobname) end
  from cron.job order by jobid" > "$WORK/$NAME/tareas_cron.sql"
# Estructura de auth y storage: Supabase la crea sola en un proyecto nuevo, pero
# hace falta para la prueba de restauración en una base vacía.
pgtool pg_dump --schema-only -n auth -n storage > "$WORK/$NAME/prueba_auth_storage.sql"

# Lista de archivos de Supabase Storage (PDF de informes) para subirlos a Drive.
pgtool psql -XAt -F'|' -v ON_ERROR_STOP=1 -c "select bucket_id, name, coalesce(metadata->>'size', '')
  from storage.objects where name not like '%/.emptyFolderPlaceholder' order by 1, 2" > "$WORK/archivos_storage.txt"

# --- 3. Recuento después -------------------------------------------------------
pgtool psql -XAt -v ON_ERROR_STOP=1 -c "$COUNT_SQL" > "$WORK/recuento_despues.txt"
cp "$WORK/recuento_antes.txt" "$WORK/$NAME/recuento_filas.txt"
for f in roles schema data; do [[ -s "$WORK/$NAME/$f.sql" ]] || { echo "::error::$f.sql ha salido vacío"; exit 1; }; done

cat > "$WORK/$NAME/LEEME.txt" <<EOF
Copia de seguridad de Mítico Baby App (Supabase MITICO_OPERATIVA_V2)
Fecha: ${STAMP} (hora de Madrid)
Ejecución de GitHub: ${GITHUB_SERVER_URL:-}/${GITHUB_REPOSITORY:-}/actions/runs/${GITHUB_RUN_ID:-local}

roles.sql   roles propios de la base
schema.sql  estructura: tablas, funciones, permisos y políticas
data.sql    todos los datos (sin el historial de tareas automáticas: ${EXCLUDE_DATA[*]})
tareas_cron.sql  las tareas automáticas programadas (pg_cron)
recuento_filas.txt  número de filas de cada tabla al hacer la copia
prueba_auth_storage.sql  solo para la prueba automática de restauración

NO restaurar sin ayuda: restaurar sobrescribe datos.
Restauración oficial: https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
EOF

# --- 4. Empaquetar y cifrar ----------------------------------------------------
mkdir -p "$OUT_DIR"
cp "$WORK/archivos_storage.txt" "$OUT_DIR/archivos_storage.txt"
ARCHIVE="$OUT_DIR/$NAME.7z"
( cd "$WORK" && 7z a -t7z -mx=9 -mhe=on -p"$BACKUP_PASSPHRASE" "$OLDPWD/$ARCHIVE" "$NAME" >/dev/null )
7z t -p"$BACKUP_PASSPHRASE" "$ARCHIVE" >/dev/null
SIZE="$(stat -c %s "$ARCHIVE")"
log "Copia cifrada: $ARCHIVE ($((SIZE / 1024)) KB)"
{
  echo "archivo=$ARCHIVE"; echo "nombre=$NAME"; echo "tamano_bytes=$SIZE"
} >> "${GITHUB_OUTPUT:-/dev/null}"

# --- 5. Prueba de restauración (base temporal, nunca Supabase) ----------------
if [[ "${SKIP_RESTORE_TEST:-0}" == "1" ]]; then log "Prueba de restauración saltada"; exit 0; fi
log "Prueba de restauración en una base vacía temporal..."
TEST_DIR="$WORK/prueba"; mkdir -p "$TEST_DIR"
7z x -p"$BACKUP_PASSPHRASE" -o"$TEST_DIR" "$ARCHIVE" >/dev/null   # se prueba lo que de verdad se guarda
D="$TEST_DIR/$NAME"
docker run -d --name mitico-prueba-restauracion -e POSTGRES_PASSWORD=prueba -p 127.0.0.1:55432:5432 "$PG_IMAGE" >/dev/null
for _ in $(seq 1 60); do
  PGPASSWORD=prueba PGHOST=127.0.0.1 PGPORT=55432 PGUSER=supabase_admin PGSSLMODE=disable pgtool psql -XAtc 'select 1' >/dev/null 2>&1 && break
  sleep 2
done
sleep 5  # la imagen reinicia una vez al terminar su arranque
for _ in $(seq 1 30); do
  PGPASSWORD=prueba PGHOST=127.0.0.1 PGPORT=55432 PGUSER=supabase_admin PGSSLMODE=disable pgtool psql -XAtc 'select 1' >/dev/null 2>&1 && break
  sleep 2
done
# Se usa el superusuario de la imagen (supabase_admin) solo en esta base temporal.
restore() { PGOPTIONS="-c client_min_messages=warning" PGPASSWORD=prueba PGHOST=127.0.0.1 PGPORT=55432 PGUSER=supabase_admin PGSSLMODE=disable PGDATABASE=postgres pgtool psql -X "$@"; }
# La base vacía trae una versión básica de auth/storage: se sustituye por la real.
{
  echo "drop schema if exists auth cascade; drop schema if exists storage cascade;"
  cat "$D/prueba_auth_storage.sql"
} | restore -q -v ON_ERROR_STOP=1 >/dev/null
# Orden oficial de restauración de Supabase.
{ cat "$D/roles.sql" "$D/schema.sql"; echo "SET session_replication_role = replica;"; cat "$D/data.sql";
  echo "SET session_replication_role = origin;"; cat "$D/tareas_cron.sql"; } \
  | restore -q --single-transaction -v ON_ERROR_STOP=1 >/dev/null
restore -At -v ON_ERROR_STOP=1 -c "$COUNT_SQL" > "$WORK/recuento_restaurado.txt"

python3 - "$WORK/recuento_antes.txt" "$WORK/recuento_despues.txt" "$WORK/recuento_restaurado.txt" <<'PY'
import sys
def load(p):
    return {k: int(v) for k, v in (l.rsplit('|', 1) for l in open(p) if '|' in l)}
antes, despues, rest = (load(p) for p in sys.argv[1:4])
fallos, total = [], 0
for tabla in sorted(set(antes) | set(despues)):
    a, d = antes.get(tabla), despues.get(tabla)
    lo, hi = min(x for x in (a, d) if x is not None), max(x for x in (a, d) if x is not None)
    r = rest.get(tabla)
    total += r or 0
    if r is None or not (lo <= r <= hi):
        fallos.append(f"{tabla}: esperado {lo}..{hi}, restaurado {r}")
print(f"Prueba de restauración: {len(antes)} tablas, {total} filas restauradas.")
if fallos:
    print(f"::error::La copia restaurada no cuadra en {len(fallos)} tabla(s).")
    for f in fallos[:20]: print("  " + f.split(':')[0])   # solo nombres de tabla en el registro
    sys.exit(1)
print("Todas las tablas cuadran.")
PY
