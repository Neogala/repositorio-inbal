import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "obras" ADD COLUMN "tiene_imagen" boolean;
  ALTER TABLE "_obras_v" ADD COLUMN "version_tiene_imagen" boolean;
  CREATE INDEX "obras_tiene_imagen_idx" ON "obras" USING btree ("tiene_imagen");
  CREATE INDEX "_obras_v_version_version_tiene_imagen_idx" ON "_obras_v" USING btree ("version_tiene_imagen");`)

  // Lo calcula Postgres en cada alta o cambio de una obra, venga de Payload, de un script o
  // del ON DELETE SET NULL cuando se borra su imagen: tiene imagen y no está restringida
  // (el mismo criterio que el filtro "con imagen" del sitio).
  await db.execute(sql`
  CREATE OR REPLACE FUNCTION obras_calcular_tiene_imagen() RETURNS trigger AS $$
  BEGIN
    NEW.tiene_imagen := NEW.imagen_id IS NOT NULL AND NEW.derechos IS DISTINCT FROM 'restringida';
    RETURN NEW;
  END;
  $$ LANGUAGE plpgsql;
  CREATE TRIGGER obras_tiene_imagen BEFORE INSERT OR UPDATE ON "obras"
    FOR EACH ROW EXECUTE FUNCTION obras_calcular_tiene_imagen();
  UPDATE "obras" SET tiene_imagen = (imagen_id IS NOT NULL AND derechos IS DISTINCT FROM 'restringida');`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TRIGGER IF EXISTS obras_tiene_imagen ON "obras";
  DROP FUNCTION IF EXISTS obras_calcular_tiene_imagen();
  DROP INDEX "obras_tiene_imagen_idx";
  DROP INDEX "_obras_v_version_version_tiene_imagen_idx";
  ALTER TABLE "obras" DROP COLUMN "tiene_imagen";
  ALTER TABLE "_obras_v" DROP COLUMN "version_tiene_imagen";`)
}
