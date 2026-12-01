import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

// INBAL-333: el menú principal guardado en el panel (Configuración del sitio) tapa el de fábrica,
// así que Conexiones no aparecía. Se agrega después de Acervos (o al final si no está Acervos),
// solo si aún no hay una liga a /conexiones. Si una base no tiene menú guardado, el sitio usa
// el de fábrica (navigation.ts), que ya la trae.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  DO $$
  DECLARE
    padre integer;
    pos integer;
  BEGIN
    FOR padre IN SELECT DISTINCT "_parent_id" FROM "sitio_menu" LOOP
      IF EXISTS (SELECT 1 FROM "sitio_menu" WHERE "_parent_id" = padre AND "enlace" = '/conexiones') THEN
        CONTINUE;
      END IF;
      SELECT "_order" + 1 INTO pos FROM "sitio_menu"
       WHERE "_parent_id" = padre AND "enlace" = '/acervos' ORDER BY "_order" LIMIT 1;
      IF pos IS NULL THEN
        SELECT coalesce(max("_order"), 0) + 1 INTO pos FROM "sitio_menu" WHERE "_parent_id" = padre;
      END IF;
      UPDATE "sitio_menu" SET "_order" = "_order" + 1 WHERE "_parent_id" = padre AND "_order" >= pos;
      INSERT INTO "sitio_menu" ("_order", "_parent_id", "id", "etiqueta", "enlace")
      VALUES (pos, padre, substr(md5(random()::text), 1, 24), 'Conexiones', '/conexiones');
    END LOOP;
  END $$;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DELETE FROM "sitio_menu" WHERE "enlace" = '/conexiones' AND "etiqueta" = 'Conexiones';`)
}
