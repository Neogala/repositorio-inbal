import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "obras" ADD COLUMN IF NOT EXISTS "propuesta" jsonb;
  ALTER TABLE "_obras_v" ADD COLUMN IF NOT EXISTS "version_propuesta" jsonb;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "obras" DROP COLUMN IF EXISTS "propuesta";
  ALTER TABLE "_obras_v" DROP COLUMN IF EXISTS "version_propuesta";`)
}
