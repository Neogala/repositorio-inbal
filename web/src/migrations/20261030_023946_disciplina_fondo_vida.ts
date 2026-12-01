import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "obras" ADD COLUMN IF NOT EXISTS "autor_vida" varchar;
  ALTER TABLE "obras" ADD COLUMN IF NOT EXISTS "disciplina" varchar;
  ALTER TABLE "obras" ADD COLUMN IF NOT EXISTS "fondo" varchar;
  ALTER TABLE "_obras_v" ADD COLUMN IF NOT EXISTS "version_autor_vida" varchar;
  ALTER TABLE "_obras_v" ADD COLUMN IF NOT EXISTS "version_disciplina" varchar;
  ALTER TABLE "_obras_v" ADD COLUMN IF NOT EXISTS "version_fondo" varchar;
  CREATE INDEX IF NOT EXISTS "obras_disciplina_idx" ON "obras" USING btree ("disciplina");
  CREATE INDEX IF NOT EXISTS "obras_fondo_idx" ON "obras" USING btree ("fondo");
  CREATE INDEX IF NOT EXISTS "_obras_v_version_version_disciplina_idx" ON "_obras_v" USING btree ("version_disciplina");
  CREATE INDEX IF NOT EXISTS "_obras_v_version_version_fondo_idx" ON "_obras_v" USING btree ("version_fondo");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX IF EXISTS "obras_disciplina_idx";
  DROP INDEX IF EXISTS "obras_fondo_idx";
  DROP INDEX IF EXISTS "_obras_v_version_version_disciplina_idx";
  DROP INDEX IF EXISTS "_obras_v_version_version_fondo_idx";
  ALTER TABLE "obras" DROP COLUMN IF EXISTS "autor_vida";
  ALTER TABLE "obras" DROP COLUMN IF EXISTS "disciplina";
  ALTER TABLE "obras" DROP COLUMN IF EXISTS "fondo";
  ALTER TABLE "_obras_v" DROP COLUMN IF EXISTS "version_autor_vida";
  ALTER TABLE "_obras_v" DROP COLUMN IF EXISTS "version_disciplina";
  ALTER TABLE "_obras_v" DROP COLUMN IF EXISTS "version_fondo";`)
}
