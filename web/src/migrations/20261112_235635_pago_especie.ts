import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "obras" ADD COLUMN "pago_especie" varchar;
  ALTER TABLE "_obras_v" ADD COLUMN "version_pago_especie" varchar;
  CREATE UNIQUE INDEX "obras_pago_especie_idx" ON "obras" USING btree ("pago_especie");
  CREATE INDEX "_obras_v_version_version_pago_especie_idx" ON "_obras_v" USING btree ("version_pago_especie");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "obras_pago_especie_idx";
  DROP INDEX "_obras_v_version_version_pago_especie_idx";
  ALTER TABLE "obras" DROP COLUMN "pago_especie";
  ALTER TABLE "_obras_v" DROP COLUMN "version_pago_especie";`)
}
