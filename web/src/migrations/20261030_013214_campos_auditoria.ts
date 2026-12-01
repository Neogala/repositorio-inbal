import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "obras" ALTER COLUMN "publicada" SET DEFAULT false;
  ALTER TABLE "_obras_v" ALTER COLUMN "version_publicada" SET DEFAULT false;
  ALTER TABLE "obras" ADD COLUMN IF NOT EXISTS "descripcion" varchar;
  ALTER TABLE "_obras_v" ADD COLUMN IF NOT EXISTS "version_descripcion" varchar;
  ALTER TABLE "acervos" ADD COLUMN IF NOT EXISTS "horario" varchar;
  ALTER TABLE "acervos" ADD COLUMN IF NOT EXISTS "sitio_web" varchar;
  ALTER TABLE "audios" ADD COLUMN IF NOT EXISTS "transcripcion" varchar;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "obras" ALTER COLUMN "publicada" SET DEFAULT true;
  ALTER TABLE "_obras_v" ALTER COLUMN "version_publicada" SET DEFAULT true;
  ALTER TABLE "obras" DROP COLUMN IF EXISTS "descripcion";
  ALTER TABLE "_obras_v" DROP COLUMN IF EXISTS "version_descripcion";
  ALTER TABLE "acervos" DROP COLUMN IF EXISTS "horario";
  ALTER TABLE "acervos" DROP COLUMN IF EXISTS "sitio_web";
  ALTER TABLE "audios" DROP COLUMN IF EXISTS "transcripcion";`)
}
