import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_inicio_cifras_fuente" AS ENUM('manual', 'obras', 'con-imagen', 'acervos', 'curadurias');
  ALTER TABLE "inicio_cifras" ALTER COLUMN "valor" DROP NOT NULL;
  ALTER TABLE "inicio_cifras" ADD COLUMN "fuente" "enum_inicio_cifras_fuente" DEFAULT 'manual';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "inicio_cifras" ALTER COLUMN "valor" SET NOT NULL;
  ALTER TABLE "inicio_cifras" DROP COLUMN "fuente";
  DROP TYPE "public"."enum_inicio_cifras_fuente";`)
}
