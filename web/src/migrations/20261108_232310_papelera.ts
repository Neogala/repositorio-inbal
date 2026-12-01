import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_bitacora_accion" ADD VALUE 'papelera' BEFORE 'envio';
  ALTER TYPE "public"."enum_bitacora_accion" ADD VALUE 'restauro' BEFORE 'envio';
  ALTER TABLE "obras" ADD COLUMN "deleted_at" timestamp(3) with time zone;
  ALTER TABLE "_obras_v" ADD COLUMN "version_deleted_at" timestamp(3) with time zone;
  ALTER TABLE "media" ADD COLUMN "deleted_at" timestamp(3) with time zone;
  ALTER TABLE "audios" ADD COLUMN "deleted_at" timestamp(3) with time zone;
  CREATE INDEX "obras_deleted_at_idx" ON "obras" USING btree ("deleted_at");
  CREATE INDEX "_obras_v_version_version_deleted_at_idx" ON "_obras_v" USING btree ("version_deleted_at");
  CREATE INDEX "media_deleted_at_idx" ON "media" USING btree ("deleted_at");
  CREATE INDEX "audios_deleted_at_idx" ON "audios" USING btree ("deleted_at");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   -- Las acciones nuevas no existen en el tipo anterior: quedan como lo más cercano.
  UPDATE "bitacora" SET "accion" = 'oculto' WHERE "accion" IN ('papelera', 'restauro');
  ALTER TABLE "bitacora" ALTER COLUMN "accion" SET DATA TYPE text;
  DROP TYPE "public"."enum_bitacora_accion";
  CREATE TYPE "public"."enum_bitacora_accion" AS ENUM('creo', 'edito', 'publico', 'oculto', 'borro', 'envio', 'permisos', 'importo');
  ALTER TABLE "bitacora" ALTER COLUMN "accion" SET DATA TYPE "public"."enum_bitacora_accion" USING "accion"::"public"."enum_bitacora_accion";
  DROP INDEX "obras_deleted_at_idx";
  DROP INDEX "_obras_v_version_version_deleted_at_idx";
  DROP INDEX "media_deleted_at_idx";
  DROP INDEX "audios_deleted_at_idx";
  ALTER TABLE "obras" DROP COLUMN "deleted_at";
  ALTER TABLE "_obras_v" DROP COLUMN "version_deleted_at";
  ALTER TABLE "media" DROP COLUMN "deleted_at";
  ALTER TABLE "audios" DROP COLUMN "deleted_at";`)
}
