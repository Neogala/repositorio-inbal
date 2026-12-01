# Respaldos y recuperación

## Qué se respalda

| Qué | Cómo | Dónde | Cuánto dura |
|---|---|---|---|
| Base de datos | Flujo `respaldo`, cada noche | Artefacto cifrado en GitHub Actions | 30 días |
| Imágenes, audios y documentos | Flujo `respaldo-archivos`, cada noche | Backblaze B2 (`coleccion-inbal-respaldo`, US West) | Versiones sin tope; cada archivo bloqueado 30 días (Object Lock, Governance) |

Cada noche el flujo restaura el respaldo en una base temporal y compara los conteos de obras,
imágenes, usuarios, acervos, curadurías y audios contra producción. Si falla, avisa en Slack.

Los archivos se copian a Backblaze B2, un proveedor distinto a Supabase y en otra región (Supabase
está en us-east-1). El flujo compara los listados de los dos lados y solo baja de Supabase lo que
falta, con un tope por noche (`RESPALDO_ARCHIVOS_TOPE`, 400 MB por omisión) para no gastar el
egress del plan: la primera copia completa se reparte en varias noches. Al quedar al día compara
tres archivos al azar byte por byte. Nunca borra nada en B2. Si falla, avisa en Slack.

## Activar el respaldo de la base

Hasta tener los dos secretos, el flujo termina sin respaldar.

```bash
# URL de sesión de producción (la misma de los scripts de migración), sin pegarla en el historial:
gh secret set RESPALDO_DATABASE_URL
# Generar la clave y guardarla también en el gestor de contraseñas: sin ella no se abre el respaldo.
openssl rand -hex 32 | tee /dev/stderr | gh secret set RESPALDO_CLAVE
gh workflow run respaldo.yml
```

Revisar que la primera corrida termine en verde: es la primera prueba contra la base real.

## Restaurar la base

1. Bajar el artefacto: `gh run download <id-de-la-corrida>`.
2. Descifrar:

   ```bash
   openssl enc -d -aes-256-cbc -pbkdf2 -pass env:CLAVE -in base.dump.enc -out base.dump
   ```

3. Probar primero en una base vacía:

   ```bash
   sh web/scripts/verificar-respaldo.sh base.dump <url-base-vacia>
   ```

4. Entrar al sitio apuntando a esa base y revisar obras, imágenes y panel.
5. Solo después, y con un respaldo de lo que haya en ese momento, aplicar en producción.

## Volver a la versión anterior del sitio

Si una actualización falla, en Vercel se regresa al despliegue anterior: Deployments, elegir el
último que funcionaba y **Instant Rollback**. Esto solo cambia el código.

Si la actualización traía una migración, el código anterior puede no funcionar con la base nueva.
Por eso las migraciones se aplican con un respaldo previo: en ese caso hay que restaurar la base
y regresar el despliegue juntos.

## Activar el respaldo de archivos (INBAL-286)

1. Llaves en `secretos-inbal.txt`: `B2_KEY_ID`, `B2_APP_KEY`, `B2_BUCKET`, `B2_ENDPOINT` (llave de
   Backblaze limitada al bucket, lectura y escritura) y `PROD_S3_*` (acceso S3 de Supabase).
2. Cargarlas como secretos del repositorio: `bash ~/Downloads/INE/cargar-secretos-respaldo.sh`.
3. Encenderlo: `gh variable set RESPALDO_ARCHIVOS --body activo`. Mientras no esté, el flujo
   termina sin copiar. Encenderlo cuando el egress del ciclo de Supabase lo permita.
4. Probarlo a mano: `gh workflow run respaldo-archivos`.

Para ver cuánto falta sin copiar nada (en una Mac con las llaves):
`SIMULAR=1 ORIGEN_...=... bash .github/scripts/respaldo-archivos.sh`.

## Restaurar imágenes y audios

En B2 están bajo `media/<clave>`, la misma clave que en Supabase. Para devolverlos (por ejemplo,
a un bucket nuevo de Supabase), con las llaves de los dos lados:

```bash
# bajar de B2
AWS_ACCESS_KEY_ID=$B2_KEY_ID AWS_SECRET_ACCESS_KEY=$B2_APP_KEY AWS_DEFAULT_REGION=us-west-004 \
  aws --endpoint-url https://$B2_ENDPOINT s3 sync s3://$B2_BUCKET/media ./media
# subir a Supabase
AWS_ACCESS_KEY_ID=$PROD_S3_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY=$PROD_S3_SECRET_ACCESS_KEY \
  AWS_DEFAULT_REGION=us-east-1 aws --endpoint-url $PROD_S3_ENDPOINT s3 sync ./media s3://media
```

Un archivo borrado o sobrescrito por error en Supabase se recupera de B2 aunque ya no esté en
el listado actual: B2 guarda todas las versiones. El 8 nov 2026 se probó la restauración completa
(base del respaldo nocturno más los 663 archivos): sitio y panel idénticos a producción (INBAL-277).
