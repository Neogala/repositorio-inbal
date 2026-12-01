#!/bin/sh
# Restaura un respaldo en una base vacía y comprueba que trae los datos. Corre con el pg_restore
# de postgres:17, en el flujo nocturno (.github/workflows/respaldo.yml) o a mano:
#   sh scripts/verificar-respaldo.sh <archivo.dump> <url-base-vacia> [url-base-original]
# Con la base original, además compara los conteos tabla por tabla.
set -eu

ARCHIVO=$1
PRUEBA=$2
ORIGINAL=${3:-}

psql -q "$PRUEBA" -c 'CREATE EXTENSION IF NOT EXISTS pg_trgm'
# El esquema public ya existe en una base nueva: sin esto, pg_restore se detiene al crearlo.
LISTA=$(mktemp)
pg_restore -l "$ARCHIVO" | grep -v ' SCHEMA - public ' >"$LISTA"
pg_restore --no-owner --no-privileges --exit-on-error -L "$LISTA" -d "$PRUEBA" "$ARCHIVO"
rm -f "$LISTA"

for tabla in obras media users acervos curadurias audios; do
  restaurados=$(psql -tA "$PRUEBA" -c "SELECT count(*) FROM public.$tabla")
  echo "$tabla: $restaurados"
  if [ -n "$ORIGINAL" ]; then
    originales=$(psql -tA "$ORIGINAL" -c "SELECT count(*) FROM public.$tabla")
    if [ "$restaurados" != "$originales" ]; then
      echo "ERROR: $tabla tiene $restaurados y la original $originales" >&2
      exit 1
    fi
  fi
done

obras=$(psql -tA "$PRUEBA" -c 'SELECT count(*) FROM public.obras')
if [ "$obras" -eq 0 ]; then
  echo 'ERROR: el respaldo no trae obras' >&2
  exit 1
fi
