import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

// INBAL-336: "con imagen" (tiene_imagen, que ordena las búsquedas) cuenta solo las obras con
// derechos validados, libre o autorizada, igual que la ficha y el filtro del sitio. Antes
// solo dejaba fuera a las restringidas. Recalcula las obras que ya existen.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  CREATE OR REPLACE FUNCTION obras_calcular_tiene_imagen() RETURNS trigger AS $$
  BEGIN
    NEW.tiene_imagen := NEW.imagen_id IS NOT NULL AND NEW.derechos IN ('libre', 'autorizada');
    RETURN NEW;
  END;
  $$ LANGUAGE plpgsql;
  UPDATE "obras" SET tiene_imagen = (imagen_id IS NOT NULL AND derechos IN ('libre', 'autorizada'))
    WHERE tiene_imagen IS DISTINCT FROM (imagen_id IS NOT NULL AND derechos IN ('libre', 'autorizada'));`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  CREATE OR REPLACE FUNCTION obras_calcular_tiene_imagen() RETURNS trigger AS $$
  BEGIN
    NEW.tiene_imagen := NEW.imagen_id IS NOT NULL AND NEW.derechos IS DISTINCT FROM 'restringida';
    RETURN NEW;
  END;
  $$ LANGUAGE plpgsql;
  UPDATE "obras" SET tiene_imagen = (imagen_id IS NOT NULL AND derechos IS DISTINCT FROM 'restringida');`)
}
