import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// INBAL-293: Dimensiones en texto libre. Se llena con las medidas en cm que ya había
// ("39.5 × 48 cm", como textoMedidas) y esas columnas se conservan sin tocar.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "obras" ADD COLUMN "dimensiones" varchar;
  ALTER TABLE "_obras_v" ADD COLUMN "version_dimensiones" varchar;
  UPDATE "obras" SET "dimensiones" = concat_ws(' × ',
      trim_scale(round("alto_cm"::numeric, 1))::text,
      trim_scale(round("ancho_cm"::numeric, 1))::text,
      trim_scale(round("profundidad_cm"::numeric, 1))::text) || ' cm'
    WHERE coalesce("alto_cm", "ancho_cm", "profundidad_cm") IS NOT NULL;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "obras" DROP COLUMN "dimensiones";
  ALTER TABLE "_obras_v" DROP COLUMN "version_dimensiones";`)
}
