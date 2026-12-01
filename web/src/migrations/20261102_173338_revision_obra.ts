import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   DO $$ BEGIN
    CREATE TYPE "public"."enum_obras_revision" AS ENUM('enviada', 'aprobada', 'rechazada');
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN
    CREATE TYPE "public"."enum__obras_v_version_revision" AS ENUM('enviada', 'aprobada', 'rechazada');
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  ALTER TABLE "obras" ADD COLUMN IF NOT EXISTS "revision" "enum_obras_revision";
  ALTER TABLE "obras" ADD COLUMN IF NOT EXISTS "revision_motivo" varchar;
  ALTER TABLE "_obras_v" ADD COLUMN IF NOT EXISTS "version_revision" "enum__obras_v_version_revision";
  ALTER TABLE "_obras_v" ADD COLUMN IF NOT EXISTS "version_revision_motivo" varchar;
  CREATE INDEX IF NOT EXISTS "obras_revision_idx" ON "obras" USING btree ("revision");
  CREATE INDEX IF NOT EXISTS "_obras_v_version_version_revision_idx" ON "_obras_v" USING btree ("version_revision");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "obras_revision_idx";
  DROP INDEX "_obras_v_version_version_revision_idx";
  ALTER TABLE "obras" DROP COLUMN "revision";
  ALTER TABLE "obras" DROP COLUMN "revision_motivo";
  ALTER TABLE "_obras_v" DROP COLUMN "version_revision";
  ALTER TABLE "_obras_v" DROP COLUMN "version_revision_motivo";
  DROP TYPE "public"."enum_obras_revision";
  DROP TYPE "public"."enum__obras_v_version_revision";`)
}
