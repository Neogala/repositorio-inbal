#!/usr/bin/env bash
# Respaldo de imágenes, audios y documentos (INBAL-286): copia a Backblaze B2 lo que hay en el
# bucket de Supabase Storage y todavía no está en B2 (o cambió de tamaño). Compara los listados
# de los dos lados (listar casi no consume transferencia) y baja de Supabase solo lo que falta,
# hasta TOPE_BYTES por corrida: la primera copia completa se reparte en varias noches y nunca
# se come el egress del plan. Nunca borra nada en B2; además el bucket tiene versiones y
# retención por omisión (Object Lock, modo Governance).
#
# Variables: ORIGEN_ENDPOINT ORIGEN_REGION ORIGEN_BUCKET ORIGEN_KEY ORIGEN_SECRET
#            DESTINO_ENDPOINT DESTINO_BUCKET DESTINO_KEY DESTINO_SECRET
#            TOPE_BYTES (por omisión 400 MB)  MUESTRA (archivos a comparar byte por byte, 3)
#            SIMULAR=1 solo compara listados y dice cuánto falta, sin bajar ni subir nada.
# Salida: 0 al día (y la muestra coincide), 3 si quedó pendiente por el tope, 1 en error.
set -euo pipefail

TOPE_BYTES=${TOPE_BYTES:-400000000}
MUESTRA=${MUESTRA:-3}
PREFIJO="${ORIGEN_BUCKET}/"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

origen() {
  AWS_ACCESS_KEY_ID=$ORIGEN_KEY AWS_SECRET_ACCESS_KEY=$ORIGEN_SECRET AWS_DEFAULT_REGION=$ORIGEN_REGION \
    aws --endpoint-url "$ORIGEN_ENDPOINT" "$@"
}
destino() {
  AWS_ACCESS_KEY_ID=$DESTINO_KEY AWS_SECRET_ACCESS_KEY=$DESTINO_SECRET AWS_DEFAULT_REGION=us-west-004 \
    aws --endpoint-url "https://${DESTINO_ENDPOINT#https://}" "$@"
}

# Listados como "clave<TAB>tamaño", ordenados.
origen s3api list-objects-v2 --bucket "$ORIGEN_BUCKET" --output json \
  | jq -r '.Contents // [] | .[] | "\(.Key)\t\(.Size)"' | sort >"$TMP/origen.tsv"
destino s3api list-objects-v2 --bucket "$DESTINO_BUCKET" --prefix "$PREFIJO" --output json \
  | jq -r --arg p "$PREFIJO" '.Contents // [] | .[] | "\(.Key | ltrimstr($p))\t\(.Size)"' | sort >"$TMP/destino.tsv"

# Lo que falta en B2 o cambió de tamaño.
comm -23 "$TMP/origen.tsv" "$TMP/destino.tsv" >"$TMP/faltan.tsv"
total=$(wc -l <"$TMP/origen.tsv" | tr -d ' ')
faltan=$(wc -l <"$TMP/faltan.tsv" | tr -d ' ')
echo "En Supabase: $total archivos. Por copiar: $faltan."
if [ "${SIMULAR:-0}" = 1 ]; then
  echo "Por copiar: $(awk -F'\t' '{s+=$2} END {printf "%.1f", s/1e6}' "$TMP/faltan.tsv") MB (simulación, no se copió nada)."
  exit 0
fi

copiados=0
bytes=0
pendientes=0
while IFS=$'\t' read -r clave tam; do
  [ -z "$clave" ] && continue
  if [ $((bytes + tam)) -gt "$TOPE_BYTES" ] && [ "$copiados" -gt 0 ]; then
    pendientes=$((pendientes + 1))
    continue
  fi
  origen s3 cp --only-show-errors "s3://$ORIGEN_BUCKET/$clave" "$TMP/archivo"
  destino s3 cp --only-show-errors "$TMP/archivo" "s3://$DESTINO_BUCKET/$PREFIJO$clave"
  rm -f "$TMP/archivo"
  copiados=$((copiados + 1))
  bytes=$((bytes + tam))
done <"$TMP/faltan.tsv"

echo "Copiados: $copiados ($((bytes / 1000000)) MB). Pendientes por el tope: $pendientes."
if [ "$pendientes" -gt 0 ]; then
  echo "::notice::Quedan $pendientes archivos; se copian en las siguientes corridas."
  exit 3
fi

# Muestra: unos archivos al azar se bajan de los dos lados y se comparan byte por byte.
if [ "$total" -gt 0 ] && [ "$MUESTRA" -gt 0 ]; then
  # Sin tubería hacia head: con pipefail, sort recibe SIGPIPE al cerrarse head y el paso falla.
  cut -f1 "$TMP/origen.tsv" | sort -R >"$TMP/barajados.txt"
  head -n "$MUESTRA" "$TMP/barajados.txt" >"$TMP/muestra.txt"
  while read -r clave; do
    origen s3 cp --only-show-errors "s3://$ORIGEN_BUCKET/$clave" "$TMP/a"
    destino s3 cp --only-show-errors "s3://$DESTINO_BUCKET/$PREFIJO$clave" "$TMP/b"
    if ! cmp -s "$TMP/a" "$TMP/b"; then
      echo "::error::La copia de $clave no coincide con el original."
      exit 1
    fi
    echo "Muestra idéntica: $clave"
    rm -f "$TMP/a" "$TMP/b"
  done <"$TMP/muestra.txt"
fi
echo "Respaldo de archivos al día."
