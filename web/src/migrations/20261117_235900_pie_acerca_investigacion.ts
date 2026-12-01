import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

// INBAL-331: el pie que ya está guardado en el panel (Configuración del sitio) se acomoda a lo que
// pidió la coordinación: Acerca del proyecto apunta a /acerca-del-proyecto, Accesibilidad sale del
// pie e Investigación pasa a la columna Explorar. Solo toca esas ligas; lo demás queda igual.
// Si una base no tiene pie guardado, el sitio usa el de fábrica (navigation.ts), que ya viene así.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  UPDATE "sitio_pie_columnas_enlaces"
     SET "enlace" = '/acerca-del-proyecto'
   WHERE "etiqueta" = 'Acerca del proyecto' AND coalesce(trim("enlace"), '') = '';

  DELETE FROM "sitio_pie_columnas_enlaces"
   WHERE "enlace" = '/accesibilidad' OR "etiqueta" = 'Accesibilidad';

  WITH explorar AS (
    SELECT "id" FROM "sitio_pie_columnas" WHERE "titulo" = 'Explorar' ORDER BY "_order" LIMIT 1
  ), liga AS (
    SELECT e."id" FROM "sitio_pie_columnas_enlaces" e, explorar
     WHERE e."enlace" = '/investigacion' AND e."_parent_id" <> explorar."id"
       AND NOT EXISTS (SELECT 1 FROM "sitio_pie_columnas_enlaces" x
                        WHERE x."_parent_id" = explorar."id" AND x."enlace" = '/investigacion')
     ORDER BY e."_order" LIMIT 1
  )
  UPDATE "sitio_pie_columnas_enlaces" e
     SET "_parent_id" = explorar."id",
         "_order" = (SELECT coalesce(max(x."_order"), 0) + 1 FROM "sitio_pie_columnas_enlaces" x
                      WHERE x."_parent_id" = explorar."id")
    FROM explorar, liga
   WHERE e."id" = liga."id";`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // Regresa Investigación a Instituto (al principio) y la liga de Accesibilidad al final de esa
  // columna. Acerca del proyecto conserva su dirección: sin página publicada dice "Próximamente".
  await db.execute(sql`
  WITH instituto AS (
    SELECT "id" FROM "sitio_pie_columnas" WHERE "titulo" = 'Instituto' ORDER BY "_order" LIMIT 1
  ), liga AS (
    SELECT e."id" FROM "sitio_pie_columnas_enlaces" e
      JOIN "sitio_pie_columnas" c ON c."id" = e."_parent_id"
     WHERE c."titulo" = 'Explorar' AND e."enlace" = '/investigacion'
     LIMIT 1
  )
  UPDATE "sitio_pie_columnas_enlaces" e
     SET "_parent_id" = instituto."id",
         "_order" = (SELECT coalesce(min(x."_order"), 1) - 1 FROM "sitio_pie_columnas_enlaces" x
                      WHERE x."_parent_id" = instituto."id")
    FROM instituto, liga
   WHERE e."id" = liga."id";

  INSERT INTO "sitio_pie_columnas_enlaces" ("_order", "_parent_id", "id", "etiqueta", "enlace")
  SELECT (SELECT coalesce(max(x."_order"), 0) + 1 FROM "sitio_pie_columnas_enlaces" x
           WHERE x."_parent_id" = c."id"),
         c."id", substr(md5(random()::text), 1, 24), 'Accesibilidad', '/accesibilidad'
    FROM "sitio_pie_columnas" c
   WHERE c."titulo" = 'Instituto'
     AND NOT EXISTS (SELECT 1 FROM "sitio_pie_columnas_enlaces" x WHERE x."enlace" = '/accesibilidad')
   ORDER BY c."_order" LIMIT 1;`)
}
