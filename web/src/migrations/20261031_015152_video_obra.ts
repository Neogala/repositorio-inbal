import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "obras" ADD COLUMN IF NOT EXISTS "video" varchar;
  ALTER TABLE "_obras_v" ADD COLUMN IF NOT EXISTS "version_video" varchar;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "obras" DROP COLUMN IF EXISTS "video";
  ALTER TABLE "_obras_v" DROP COLUMN IF EXISTS "version_video";`)
}
